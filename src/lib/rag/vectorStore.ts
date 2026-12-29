import { prisma } from "../db";
import { chunkPages, tokenizeForSearch, type PreparedChunk } from "./chunker";
import {
  cosineSimilarity,
  embedLocalSemantic,
  embedQuery,
  embedTexts,
} from "./embeddings";
import type { ParsedDocumentResult, RagSourceKind } from "./parser";
import type { QueryUnderstanding } from "./queryUnderstanding";

export interface RetrievedRagChunk {
  chunkId: string;
  documentId: string;
  title: string;
  filename?: string | null;
  sourceType: RagSourceKind | string;
  scope: string;
  sourceUrl?: string | null;
  domain?: string | null;
  provider?: string;
  pageNumber?: number | null;
  sectionTitle?: string | null;
  content: string;
  publishedAt?: string | null;
  credibilityScore?: number;
  vectorScore: number;
  bm25Score: number;
  phraseScore: number;
  hybridScore: number;
  rerankScore: number;
}

export async function indexParsedDocument(params: {
  parsed: ParsedDocumentResult;
  userId?: string | null;
  scope: "private" | "public" | "web_cache";
}): Promise<{
  id: string;
  title: string;
  chunkCount: number;
  pageCount: number;
  deduplicated: boolean;
}> {
  const { parsed, userId = null, scope } = params;

  if (scope === "private" && !userId) {
    throw new Error("Authentication is required to store private documents.");
  }

  // Deduplicate by checksum within the same user + scope (or URL for web_cache)
  const existing = await prisma.ragDocument.findFirst({
    where:
      scope === "web_cache" && parsed.sourceUrl
        ? { scope: "web_cache", sourceUrl: parsed.sourceUrl }
        : {
            userId: scope === "private" ? userId : null,
            scope,
            checksumSha256: parsed.checksumSha256,
          },
    select: { id: true, title: true, chunkCount: true, pageCount: true },
  });

  if (existing && existing.chunkCount > 0) {
    return { ...existing, deduplicated: true };
  }

  const preparedChunks: PreparedChunk[] = chunkPages(parsed.pages);
  if (preparedChunks.length === 0) {
    throw new Error("No meaningful text chunks could be produced from document.");
  }

  const cappedChunks = preparedChunks.slice(0, 180);
  const embeddings = await embedTexts(
    cappedChunks.map(
      (c) => `${parsed.title} ${c.sectionTitle || ""}\n${c.content}`
    )
  );

  const created = await prisma.$transaction(async (tx) => {
    if (existing) {
      await tx.ragDocument.delete({ where: { id: existing.id } });
    }
    const doc = await tx.ragDocument.create({
      data: {
        userId: scope === "private" ? userId : null,
        scope,
        title: parsed.title,
        filename: parsed.filename,
        mimeType: parsed.mimeType,
        sourceType: parsed.sourceType,
        sourceUrl: parsed.sourceUrl ?? null,
        domain: parsed.domain ?? null,
        checksumSha256: parsed.checksumSha256,
        fileSizeBytes: parsed.fileSizeBytes,
        pageCount: parsed.pageCount,
        chunkCount: cappedChunks.length,
        status: "ready",
        isSanitized: true,
      },
    });

    for (let i = 0; i < cappedChunks.length; i++) {
      const ch = cappedChunks[i];
      const emb = embeddings[i];
      await tx.ragChunk.create({
        data: {
          documentId: doc.id,
          chunkIndex: ch.chunkIndex,
          pageNumber: ch.pageNumber ?? null,
          sectionTitle: ch.sectionTitle ?? null,
          content: ch.content,
          tokenCount: ch.tokenCount,
          embeddingModel: emb.model,
          embeddingDim: emb.dim,
          embeddingJson: JSON.stringify(emb.vector),
          keywordsJson: JSON.stringify(ch.keywords),
        },
      });
    }

    return doc;
  });

  return {
    id: created.id,
    title: created.title,
    chunkCount: created.chunkCount,
    pageCount: created.pageCount,
    deduplicated: false,
  };
}

export async function listAccessibleDocuments(params: {
  userId?: string | null;
  includeWebCache?: boolean;
}) {
  const scopes = params.includeWebCache ? ["public", "web_cache"] : ["public"];
  const orFilter: Array<Record<string, unknown>> = [
    { scope: { in: scopes } },
  ];
  if (params.userId) {
    orFilter.push({ scope: "private", userId: params.userId });
  }

  return prisma.ragDocument.findMany({
    where: {
      status: "ready",
      OR: orFilter,
    },
    orderBy: { createdAt: "desc" },
    take: 80,
    select: {
      id: true,
      userId: true,
      scope: true,
      title: true,
      filename: true,
      mimeType: true,
      sourceType: true,
      sourceUrl: true,
      domain: true,
      pageCount: true,
      chunkCount: true,
      fileSizeBytes: true,
      isSanitized: true,
      createdAt: true,
    },
  });
}

export async function deleteOwnedDocument(params: {
  documentId: string;
  userId: string;
}): Promise<boolean> {
  const doc = await prisma.ragDocument.findFirst({
    where: {
      id: params.documentId,
      userId: params.userId,
      scope: "private",
    },
    select: { id: true },
  });
  if (!doc) return false;
  await prisma.ragDocument.delete({ where: { id: doc.id } });
  return true;
}

/**
 * Executes hybrid retrieval (Dense Cosine Vector + BM25 Keyword + Phrase Boost)
 * across permission-scoped stored chunks in SQLite.
 */
export async function searchVectorStore(params: {
  understanding: QueryUnderstanding;
  userId?: string | null;
  selectedDocumentIds?: string[];
  includeWebCache?: boolean;
  topK?: number;
}): Promise<RetrievedRagChunk[]> {
  const { understanding, userId = null, selectedDocumentIds, topK = 12 } = params;
  const includeWebCache = params.includeWebCache ?? true;

  const accessOr: Array<Record<string, unknown>> = [
    { scope: "public" },
    ...(includeWebCache ? [{ scope: "web_cache" }] : []),
  ];
  if (userId) {
    accessOr.push({ scope: "private", userId });
  }

  const docWhere: Record<string, unknown> = {
    status: "ready",
    OR: accessOr,
  };
  if (selectedDocumentIds && selectedDocumentIds.length > 0) {
    docWhere.id = { in: selectedDocumentIds };
  }

  const docs = await prisma.ragDocument.findMany({
    where: docWhere,
    orderBy: { createdAt: "desc" },
    take: selectedDocumentIds?.length ? 30 : 120,
    select: {
      id: true,
      title: true,
      filename: true,
      sourceType: true,
      scope: true,
      sourceUrl: true,
      domain: true,
    },
  });

  if (docs.length === 0) return [];

  const docMap = new Map(docs.map((d) => [d.id, d]));
  const docIds = docs.map((d) => d.id);

  const chunks = await prisma.ragChunk.findMany({
    where: { documentId: { in: docIds } },
    take: 900,
    select: {
      id: true,
      documentId: true,
      chunkIndex: true,
      pageNumber: true,
      sectionTitle: true,
      content: true,
      tokenCount: true,
      embeddingModel: true,
      embeddingJson: true,
      keywordsJson: true,
    },
  });

  if (chunks.length === 0) return [];

  const queryText = `${understanding.originalQuery} ${understanding.normalizedQuery}`;
  const queryEmbedding = await embedQuery(queryText);
  const localQueryEmbedding =
    queryEmbedding.model === "knowora-local-v1"
      ? queryEmbedding
      : embedLocalSemantic(queryText);

  const queryTerms = Array.from(
    new Set([
      ...understanding.coreTerms,
      ...tokenizeForSearch(understanding.normalizedQuery),
    ])
  );

  // Compute document frequency (DF) across candidate corpus for real BM25 IDF
  const df = new Map<string, number>();
  const parsedKeywords: Array<Record<string, number>> = [];
  let totalTokens = 0;

  for (const ch of chunks) {
    let kwMap: Record<string, number> = {};
    try {
      kwMap = JSON.parse(ch.keywordsJson) as Record<string, number>;
    } catch {
      kwMap = {};
    }
    parsedKeywords.push(kwMap);
    totalTokens += Math.max(1, ch.tokenCount);
    for (const term of queryTerms) {
      if ((kwMap[term] || 0) > 0) {
        df.set(term, (df.get(term) || 0) + 1);
      }
    }
  }

  const N = chunks.length;
  const avgDocLen = totalTokens / Math.max(1, N);
  const k1 = 1.5;
  const b = 0.75;

  const scored: RetrievedRagChunk[] = [];
  let maxBm25 = 0.0001;

  const rawRows = chunks.map((ch, idx) => {
    const kwMap = parsedKeywords[idx];
    const docLen = Math.max(1, ch.tokenCount);
    let bm25 = 0;
    let termHits = 0;

    for (const term of queryTerms) {
      const freq = kwMap[term] || 0;
      if (freq <= 0) continue;
      termHits++;
      const nqi = df.get(term) || 0;
      const idf = Math.log(1 + (N - nqi + 0.5) / (nqi + 0.5));
      const num = freq * (k1 + 1);
      const den = freq + k1 * (1 - b + (b * docLen) / avgDocLen);
      bm25 += idf * (num / den);
    }
    if (bm25 > maxBm25) maxBm25 = bm25;

    let chunkVec: number[] = [];
    try {
      chunkVec = JSON.parse(ch.embeddingJson) as number[];
    } catch {
      chunkVec = [];
    }

    const qVec =
      ch.embeddingModel === queryEmbedding.model
        ? queryEmbedding.vector
        : localQueryEmbedding.vector;
    const vecSim = Math.max(0, cosineSimilarity(qVec, chunkVec));

    const doc = docMap.get(ch.documentId)!;
    const titleLower = doc.title.toLowerCase();
    const contentLower = ch.content.toLowerCase();
    let phraseHits = 0;
    for (const phrase of understanding.keyPhrases) {
      if (phrase.length >= 3) {
        if (titleLower.includes(phrase)) phraseHits += 1.0;
        if (contentLower.includes(phrase)) phraseHits += 0.8;
      }
    }
    const phraseScore = Math.min(1, phraseHits / 1.5);

    return { ch, doc, bm25, termHits, vecSim, phraseScore };
  });

  const pinnedToUserSelection = Boolean(
    selectedDocumentIds && selectedDocumentIds.length > 0
  );

  for (const row of rawRows) {
    const bm25Norm = Math.min(1, row.bm25 / Math.max(1.2, maxBm25));
    const hybridScore =
      0.46 * row.vecSim + 0.38 * bm25Norm + 0.16 * row.phraseScore;

    // Relevance filter: prune unrelated noise unless user explicitly pinned a document
    if (
      !pinnedToUserSelection &&
      hybridScore < 0.17 &&
      row.termHits === 0 &&
      row.phraseScore === 0
    ) {
      continue;
    }

    if (
      !pinnedToUserSelection &&
      queryTerms.length > 0 &&
      row.termHits === 0 &&
      row.vecSim < 0.24
    ) {
      continue;
    }

    scored.push({
      chunkId: row.ch.id,
      documentId: row.ch.documentId,
      title: row.doc.title,
      filename: row.doc.filename,
      sourceType: row.doc.sourceType,
      scope: row.doc.scope,
      sourceUrl: row.doc.sourceUrl,
      domain: row.doc.domain,
      provider:
        row.doc.scope === "private"
          ? "Uploaded Document"
          : row.doc.domain || "Indexed Knowledge Store",
      pageNumber: row.ch.pageNumber,
      sectionTitle: row.ch.sectionTitle,
      content: row.ch.content,
      credibilityScore: row.doc.scope === "private" ? 94 : 88,
      vectorScore: Number(row.vecSim.toFixed(4)),
      bm25Score: Number(bm25Norm.toFixed(4)),
      phraseScore: Number(row.phraseScore.toFixed(4)),
      hybridScore: Number(hybridScore.toFixed(4)),
      rerankScore: Number(hybridScore.toFixed(4)),
    });
  }

  scored.sort((a, b) => b.hybridScore - a.hybridScore);
  return scored.slice(0, topK);
}
