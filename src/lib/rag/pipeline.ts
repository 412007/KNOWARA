import { createHash } from "crypto";
import type {
  AnswerMode,
  CategoryId,
  ConflictNote,
  ProviderStatus,
  RagCitationChunk,
  RagPipelineMetadata,
  ReadingLevel,
  SourceItem,
  StructuredAnswer,
} from "../types";
import { CATEGORY_MAP } from "../categories";
import { prisma } from "../db";
import { aggregateAndCompareSources } from "../research/aggregator";
import { runParallelSourceSearch } from "../research/providers/orchestrator";
import type { RawSourceCandidate } from "../research/providers/types";
import { sanitizeExternalText } from "../research/sanitizer";
import { synthesizeAnswer } from "../research/synthesizer";
import { chunkPages } from "./chunker";
import {
  cosineSimilarity,
  embedLocalSemantic,
  embedQuery,
  getActiveEmbeddingModelName,
} from "./embeddings";
import { understandQuery, type QueryUnderstanding } from "./queryUnderstanding";
import { rerankChunks } from "./reranker";
import {
  indexParsedDocument,
  searchVectorStore,
  type RetrievedRagChunk,
} from "./vectorStore";

export interface RagSearchExecutionResult {
  understanding: QueryUnderstanding;
  sources: SourceItem[];
  conflicts: ConflictNote[];
  providerStatuses: ProviderStatus[];
  limitations: string[];
  answer: StructuredAnswer;
  relatedQuestions: string[];
  synthesisEngine: string;
  ragMetadata: RagPipelineMetadata;
}

function mapSourceType(
  rawType: string
): SourceItem["sourceType"] {
  if (
    rawType === "encyclopedia" ||
    rawType === "academic" ||
    rawType === "medical" ||
    rawType === "government" ||
    rawType === "news" ||
    rawType === "reference" ||
    rawType === "web"
  ) {
    return rawType;
  }
  if (rawType === "research_paper") return "academic";
  if (rawType === "web_api") return "web";
  return "document";
}

async function liveSourcesToChunks(
  liveSources: SourceItem[],
  understanding: QueryUnderstanding
): Promise<RetrievedRagChunk[]> {
  if (liveSources.length === 0) return [];
  const qVec = (
    await embedQuery(`${understanding.originalQuery} ${understanding.normalizedQuery}`)
  ).vector;
  const queryTerms = new Set(understanding.coreTerms);

  const out: RetrievedRagChunk[] = [];
  for (const src of liveSources) {
    const body = sanitizeExternalText(src.fullExtract || src.snippet, 3500);
    if (!body || body.length < 25) continue;

    const prepared = chunkPages([{ text: body }], {
      maxChars: 880,
      overlapChars: 120,
    });

    for (const ch of prepared) {
      const chVec = embedLocalSemantic(`${src.title} ${ch.content}`).vector;
      const vecSim = Math.max(0, cosineSimilarity(qVec, chVec));

      let overlapCount = 0;
      for (const term of queryTerms) {
        if ((ch.keywords[term] || 0) > 0) overlapCount++;
      }
      const kwScore =
        queryTerms.size > 0
          ? Math.min(1, overlapCount / Math.min(3, queryTerms.size))
          : 0.4;

      const hybridScore = Number(
        (0.45 * vecSim + 0.4 * kwScore + 0.15 * (src.credibilityScore / 100)).toFixed(4)
      );

      out.push({
        chunkId: `live:${src.id}:${ch.chunkIndex}`,
        documentId: `live:${src.id}`,
        title: src.title,
        filename: null,
        sourceType: src.sourceType,
        scope: "live_web",
        sourceUrl: src.url,
        domain: src.domain,
        provider: src.provider,
        pageNumber: ch.pageNumber ?? null,
        sectionTitle: ch.sectionTitle ?? null,
        content: ch.content,
        publishedAt: src.publishedAt,
        credibilityScore: src.credibilityScore,
        vectorScore: Number(vecSim.toFixed(4)),
        bm25Score: Number(kwScore.toFixed(4)),
        phraseScore: 0,
        hybridScore,
        rerankScore: hybridScore,
      });
    }
  }
  return out;
}

/**
 * Indexes top verifiable live extracts into SQLite RagDocument/RagChunk
 * so hybrid semantic search grows richer across research sessions.
 */
async function persistLiveExtractsToVectorStore(sources: SourceItem[]): Promise<void> {
  const candidates = sources
    .filter(
      (s) =>
        s.url.startsWith("http") &&
        (s.fullExtract || s.snippet).length >= 220 &&
        s.sourceType !== "news"
    )
    .slice(0, 3);

  for (const src of candidates) {
    try {
      const text = sanitizeExternalText(src.fullExtract || src.snippet, 6000);
      await indexParsedDocument({
        scope: "web_cache",
        userId: null,
        parsed: {
          title: src.title,
          filename: src.domain,
          mimeType: "text/plain",
          sourceType: src.sourceType === "academic" ? "research_paper" : "web_api",
          sourceUrl: src.url,
          domain: src.domain,
          pageCount: 1,
          pages: [{ text }],
          injectionsNeutralized: 0,
          checksumSha256: createHash("sha256").update(text).digest("hex"),
          fileSizeBytes: Buffer.byteLength(text, "utf8"),
        },
      });
    } catch {
      // Non-fatal background cache indexing
    }
  }
}

function buildInsufficientEvidenceAnswer(
  query: string,
  understanding: QueryUnderstanding
): { answer: StructuredAnswer; relatedQuestions: string[] } {
  const categoryName = CATEGORY_MAP[understanding.classification.primary].name;
  return {
    answer: {
      directAnswer:
        "Sufficient reliable evidence could not be found in your uploaded documents or connected verified sources to answer this exact question confidently.",
      detailedExplanation: `Knowora evaluated indexed document chunks and live ${categoryName} providers for "${query}", and rejected weak or unrelated matches to prevent inaccurate citations or fabricated claims.`,
      importantPoints: [
        "No unrelated research papers or unverified claims were included.",
        "Try refining your question with specific entity names or keywords, or upload a relevant PDF, DOCX, or TXT document.",
      ],
      examples: [],
      interestingFacts: [],
      conclusion:
        "Provide more specific context or attach a verified reference document to retrieve grounded passages with citations.",
      uncertaintyNote:
        "Insufficient evidence: retrieved chunks did not meet Knowora's minimum relevance threshold.",
    },
    relatedQuestions: [
      `Overview of ${understanding.normalizedQuery}`,
      ...CATEGORY_MAP[understanding.classification.primary].sampleQuestions.slice(0, 3),
    ],
  };
}

/**
 * Full Knowora RAG Pipeline:
 * Query Understanding -> Parallel Retrieval (Stored Vectors + Live Knowledge APIs)
 * -> Chunking & Vector/BM25 Hybrid Scoring -> Reranking & Noise Removal
 * -> Grounded Synthesis -> Page-Numbered & URL Citations.
 */
export async function runRagPipeline(params: {
  rawQuery: string;
  answerMode: AnswerMode;
  complexity: ReadingLevel;
  hintCategory?: CategoryId;
  followUpContext?: string;
  userId?: string | null;
  selectedDocumentIds?: string[];
  searchScope?: "hybrid" | "documents" | "web";
}): Promise<RagSearchExecutionResult> {
  const understanding = understandQuery({
    rawQuery: params.rawQuery,
    hintCategory: params.hintCategory,
    answerMode: params.answerMode,
    followUpContext: params.followUpContext,
    selectedDocumentIds: params.selectedDocumentIds,
  });

  const scope =
    params.searchScope ??
    (params.selectedDocumentIds && params.selectedDocumentIds.length > 0 && understanding.preferUploadedDocs
      ? "documents"
      : "hybrid");

  const useVectorStore = scope === "hybrid" || scope === "documents";
  const useLiveWeb = scope === "hybrid" || scope === "web";

  // 1. Parallel Retrieval: Vector Store (uploaded + cached docs) & Live Knowledge APIs
  const [storedChunks, livePrimary, liveSecondary] = await Promise.all([
    useVectorStore
      ? searchVectorStore({
          understanding,
          userId: params.userId,
          selectedDocumentIds: params.selectedDocumentIds,
          includeWebCache: scope === "hybrid",
          topK: understanding.isDeepResearch ? 18 : 12,
        })
      : Promise.resolve([]),
    useLiveWeb
      ? runParallelSourceSearch(
          params.followUpContext
            ? `${understanding.originalQuery} ${understanding.normalizedQuery}`
            : understanding.originalQuery,
          understanding.classification
        )
      : Promise.resolve({
          candidates: [] as RawSourceCandidate[],
          statuses: [] as ProviderStatus[],
          limitations: [] as string[],
        }),
    useLiveWeb &&
    understanding.isDeepResearch &&
    understanding.expandedQueries.length > 1
      ? runParallelSourceSearch(
          understanding.expandedQueries[1],
          understanding.classification
        ).catch(() => ({
          candidates: [] as RawSourceCandidate[],
          statuses: [] as ProviderStatus[],
          limitations: [] as string[],
        }))
      : Promise.resolve({
          candidates: [] as RawSourceCandidate[],
          statuses: [] as ProviderStatus[],
          limitations: [] as string[],
        }),
  ]);

  const combinedCandidates = [
    ...livePrimary.candidates,
    ...liveSecondary.candidates,
  ];
  const maxLiveAggregate = understanding.isDeepResearch ? 14 : 10;
  const { sources: aggregatedLiveSources, conflicts } =
    aggregateAndCompareSources(
      combinedCandidates,
      understanding.classification,
      maxLiveAggregate
    );

  // 2. Convert live sources into normalized chunks alongside stored vector chunks
  const liveChunks = await liveSourcesToChunks(aggregatedLiveSources, understanding);
  const allCandidateChunks = [...storedChunks, ...liveChunks];

  // 3. Rerank & Prune Irrelevant / Duplicate Chunks (MMR)
  const targetChunks = understanding.isDeepResearch ? 12 : 9;
  const rerankedChunks = rerankChunks({
    candidates: allCandidateChunks,
    understanding,
    topK: targetChunks,
    selectedDocumentIds: params.selectedDocumentIds,
  });

  // Persist verified live extracts asynchronously in safe sequence (no contention)
  if (useLiveWeb && aggregatedLiveSources.length > 0) {
    await persistLiveExtractsToVectorStore(aggregatedLiveSources);
  }

  // 4. Promote top reranked chunks into numbered citation sources [1]..[N]
  const promotedSources: SourceItem[] = [];
  const topChunkCitations: RagCitationChunk[] = [];
  const seenSourceKeys = new Set<string>();
  const nowIso = new Date().toISOString();

  // Map live URL -> original SourceItem metadata for rich citation badges
  const liveByUrl = new Map(aggregatedLiveSources.map((s) => [s.url, s]));

  for (const chunk of rerankedChunks) {
    const sourceKey =
      chunk.scope === "private"
        ? `doc:${chunk.documentId}:p${chunk.pageNumber ?? 0}`
        : `url:${chunk.sourceUrl || chunk.documentId}`;

    // Keep multiple distinct pages from uploaded documents, deduplicate identical URLs
    if (seenSourceKeys.has(sourceKey) && promotedSources.length >= 4) continue;
    if (seenSourceKeys.has(sourceKey)) continue;
    seenSourceKeys.add(sourceKey);

    const citationId = promotedSources.length + 1;
    const liveOrigin = chunk.sourceUrl ? liveByUrl.get(chunk.sourceUrl) : undefined;

    const matchingChunks = rerankedChunks.filter((c) =>
      chunk.scope === "private"
        ? c.documentId === chunk.documentId && c.pageNumber === chunk.pageNumber
        : (c.sourceUrl || c.documentId) === (chunk.sourceUrl || chunk.documentId)
    );
    const mergedEvidence = matchingChunks
      .map((c) => c.content)
      .join(" ")
      .slice(0, 2200);

    const pageLabel = chunk.pageNumber ? ` (Page ${chunk.pageNumber})` : "";

    promotedSources.push({
      id: citationId,
      title: `${chunk.title}${chunk.scope === "private" ? pageLabel : ""}`,
      url:
        chunk.sourceUrl && /^https?:\/\//i.test(chunk.sourceUrl)
          ? chunk.sourceUrl
          : `/profile?doc=${encodeURIComponent(chunk.documentId)}`,
      domain: chunk.domain || (chunk.scope === "private" ? "Uploaded Library" : "knowora.kb"),
      provider:
        chunk.scope === "private"
          ? `Uploaded ${String(chunk.sourceType).toUpperCase()}`
          : liveOrigin?.provider || chunk.provider || "Knowora Vector KB",
      snippet: chunk.content.slice(0, 280) + (chunk.content.length > 280 ? "..." : ""),
      fullExtract: mergedEvidence,
      publishedAt: liveOrigin?.publishedAt ?? chunk.publishedAt ?? null,
      credibilityScore:
        liveOrigin?.credibilityScore ??
        Math.min(98, Math.max(65, Math.round(65 + chunk.rerankScore * 30))),
      sourceType: liveOrigin?.sourceType ?? mapSourceType(String(chunk.sourceType)),
      retrievedAt: liveOrigin?.retrievedAt ?? nowIso,
      pageNumber: chunk.pageNumber ?? null,
      sectionTitle: chunk.sectionTitle ?? null,
      documentId: chunk.scope === "private" ? chunk.documentId : undefined,
      relevanceScore: chunk.rerankScore,
    });

    topChunkCitations.push({
      citationId,
      chunkId: chunk.chunkId,
      documentId: chunk.documentId,
      title: chunk.title,
      pageNumber: chunk.pageNumber ?? null,
      sectionTitle: chunk.sectionTitle ?? null,
      sourceUrl: chunk.sourceUrl ?? null,
      domain: chunk.domain ?? null,
      sourceType: String(chunk.sourceType),
      excerpt: chunk.content.slice(0, 320),
      rerankScore: chunk.rerankScore,
      vectorScore: chunk.vectorScore,
      bm25Score: chunk.bm25Score,
    });

    if (promotedSources.length >= (understanding.isDeepResearch ? 12 : 9)) {
      break;
    }
  }

  const uploadedDocsUsed = new Set(
    topChunkCitations
      .filter((c) => c.sourceType === "pdf" || c.sourceType === "docx" || c.sourceType === "txt")
      .map((c) => c.documentId)
  ).size;

  const insufficientEvidence = promotedSources.length === 0;

  // 5. Generate Grounded Answer (Insufficient Evidence check OR LLM/Extractive Synthesis)
  let answer: StructuredAnswer;
  let relatedQuestions: string[];
  let synthesisEngine = "Knowora RAG Synthesizer";

  if (insufficientEvidence) {
    const emptyRes = buildInsufficientEvidenceAnswer(
      understanding.originalQuery,
      understanding
    );
    answer = emptyRes.answer;
    relatedQuestions = emptyRes.relatedQuestions;
  } else {
    const synth = await synthesizeAnswer({
      query: understanding.originalQuery,
      classification: understanding.classification,
      sources: promotedSources,
      conflicts,
      mode: params.answerMode,
      complexity: params.complexity,
      followUpContext: params.followUpContext,
    });
    answer = synth.answer;
    relatedQuestions = synth.relatedQuestions;
    synthesisEngine = `${synth.synthesisEngine} + Hybrid RAG`;
  }

  const statuses: ProviderStatus[] = [
    {
      provider: "Knowora Hybrid RAG Store",
      status: "ok",
      count: storedChunks.length,
      latencyMs: 0,
      note: `Evaluated ${allCandidateChunks.length} chunks, selected ${topChunkCitations.length}`,
    },
    ...livePrimary.statuses,
  ];

  return {
    understanding,
    sources: promotedSources,
    conflicts,
    providerStatuses: statuses,
    limitations: livePrimary.limitations,
    answer,
    relatedQuestions,
    synthesisEngine,
    ragMetadata: {
      embeddingModel: getActiveEmbeddingModelName(),
      hybridSearchEnabled: true,
      chunksEvaluated: allCandidateChunks.length,
      chunksSelected: topChunkCitations.length,
      uploadedDocsUsed,
      insufficientEvidence,
      topChunks: topChunkCitations,
    },
  };
}

/**
 * Multi-turn Grounded RAG Chatbot engine used by /api/v1/rag/chat
 * and the interactive Research Assistant in /search.
 */
export async function answerRagChatQuestion(params: {
  question: string;
  threadId: string;
  userId?: string | null;
  selectedDocumentIds?: string[];
  searchScope?: "hybrid" | "documents" | "web";
  followUpContext?: string;
}): Promise<{
  reply: string;
  citations: RagCitationChunk[];
  insufficientEvidence: boolean;
  embeddingModel: string;
  chunksEvaluated: number;
}> {
  const historyRows = await prisma.ragChatMessage.findMany({
    where: {
      threadId: params.threadId,
      ...(params.userId ? { userId: params.userId } : { userId: null }),
    },
    orderBy: { createdAt: "desc" },
    take: 4,
    select: { role: true, content: true },
  });

  const combinedCtx = [
    params.followUpContext,
    ...historyRows
      .reverse()
      .map((m) => `${m.role === "user" ? "Q" : "A"}: ${m.content.slice(0, 180)}`),
  ]
    .filter(Boolean)
    .join(" | ");

  const ragRes = await runRagPipeline({
    rawQuery: params.question,
    answerMode: "short",
    complexity: "simple",
    followUpContext: combinedCtx || undefined,
    userId: params.userId,
    selectedDocumentIds: params.selectedDocumentIds,
    searchScope: params.searchScope ?? "hybrid",
  });

  const citations = ragRes.ragMetadata.topChunks;
  let reply: string;

  if (ragRes.ragMetadata.insufficientEvidence) {
    reply =
      "I could not find sufficient verified evidence in your uploaded documents or connected knowledge sources to answer that question reliably. Please upload a relevant PDF/DOCX/TXT document or rephrase your query.";
  } else {
    const parts = [ragRes.answer.directAnswer];
    if (
      ragRes.answer.detailedExplanation &&
      ragRes.answer.detailedExplanation !== ragRes.answer.directAnswer
    ) {
      parts.push(ragRes.answer.detailedExplanation);
    }
    if (ragRes.answer.importantPoints.length > 0) {
      parts.push(
        "Key Evidence:\n" +
          ragRes.answer.importantPoints
            .slice(0, 3)
            .map((p) => `• ${p}`)
            .join("\n")
      );
    }
    reply = parts.join("\n\n");
  }

  try {
    await prisma.$transaction([
      prisma.ragChatMessage.create({
        data: {
          userId: params.userId ?? null,
          threadId: params.threadId,
          role: "user",
          content: ragRes.understanding.originalQuery,
          citationsJson: "[]",
        },
      }),
      prisma.ragChatMessage.create({
        data: {
          userId: params.userId ?? null,
          threadId: params.threadId,
          role: "assistant",
          content: reply,
          citationsJson: JSON.stringify(citations),
        },
      }),
    ]);
  } catch {
    // Chat persistence errors never block returning grounded answer
  }

  return {
    reply,
    citations,
    insufficientEvidence: ragRes.ragMetadata.insufficientEvidence,
    embeddingModel: ragRes.ragMetadata.embeddingModel,
    chunksEvaluated: ragRes.ragMetadata.chunksEvaluated,
  };
}
