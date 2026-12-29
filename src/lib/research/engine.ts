import { createHash } from "crypto";
import { CATEGORY_MAP } from "../categories";
import { prisma } from "../db";
import { runRagPipeline } from "../rag/pipeline";
import type {
  AnswerMode,
  CategoryId,
  ReadingLevel,
  SearchResponsePayload,
} from "../types";
import { classifyQuery } from "./classifier";
import { sanitizeUserQuery } from "./sanitizer";

function makeCacheKey(
  normalizedQuery: string,
  mode: AnswerMode,
  complexity: ReadingLevel,
  hintCategory?: CategoryId,
  followUpContext?: string,
  searchScope?: string,
  selectedDocumentIds?: string[]
): string {
  const raw = JSON.stringify({
    v: 4,
    q: normalizedQuery.toLowerCase(),
    mode,
    complexity,
    hint: hintCategory ?? "",
    followUp: followUpContext ?? "",
    scope: searchScope ?? "hybrid",
    docs: selectedDocumentIds ?? [],
  });
  return createHash("sha256").update(raw).digest("hex");
}

export async function executeKnoworaSearch(params: {
  rawQuery: string;
  answerMode?: AnswerMode;
  complexity?: ReadingLevel;
  hintCategory?: CategoryId;
  followUpContext?: string;
  bypassCache?: boolean;
  userId?: string | null;
  selectedDocumentIds?: string[];
  searchScope?: "hybrid" | "documents" | "web";
}): Promise<SearchResponsePayload> {
  const query = sanitizeUserQuery(params.rawQuery);
  const answerMode: AnswerMode = params.answerMode ?? "detailed";
  const complexity: ReadingLevel = params.complexity ?? "simple";
  const followUpContext = params.followUpContext
    ? sanitizeUserQuery(params.followUpContext)
    : undefined;

  const classification = classifyQuery(query, params.hintCategory);
  const hasDocSelection = Boolean(
    params.selectedDocumentIds && params.selectedDocumentIds.length > 0
  );
  const useSharedCache =
    !params.bypassCache &&
    !hasDocSelection &&
    params.searchScope !== "documents" &&
    !params.userId;

  const cacheKey = makeCacheKey(
    query,
    answerMode,
    complexity,
    params.hintCategory,
    followUpContext,
    params.searchScope,
    params.selectedDocumentIds
  );

  // 1. Check DB cache strictly for public/unscoped queries
  if (useSharedCache) {
    try {
      const cached = await prisma.cachedQuery.findUnique({
        where: { cacheKey },
      });
      if (cached && cached.expiresAt > new Date()) {
        const payload = JSON.parse(cached.responseJson) as SearchResponsePayload;
        payload.cached = true;
        await recordSearchHistory(payload, params.userId);
        return payload;
      }
    } catch {
      // Cache read failures never block live search
    }
  }

  // 2. Run End-to-End Hybrid RAG Pipeline (Query Understanding -> Retrieval -> Chunking -> Reranking -> Synthesis)
  const ragRes = await runRagPipeline({
    rawQuery: query,
    answerMode,
    complexity,
    hintCategory: params.hintCategory,
    followUpContext,
    userId: params.userId,
    selectedDocumentIds: params.selectedDocumentIds,
    searchScope: params.searchScope,
  });

  const payload: SearchResponsePayload = {
    query,
    normalizedQuery: ragRes.understanding.normalizedQuery,
    category: ragRes.understanding.classification.primary,
    categoryName:
      ragRes.understanding.classification.subjectLabel ||
      CATEGORY_MAP[ragRes.understanding.classification.primary].name,
    secondaryCategories: ragRes.understanding.classification.secondary,
    answerMode,
    complexity,
    answer: ragRes.answer,
    sources: ragRes.sources,
    sourcesConsulted: ragRes.sources.length,
    conflicts: ragRes.conflicts,
    relatedQuestions: ragRes.relatedQuestions,
    providerStatuses: ragRes.providerStatuses,
    synthesisEngine: ragRes.synthesisEngine,
    limitations: ragRes.limitations,
    cached: false,
    generatedAt: new Date().toISOString(),
    followUpContext,
    ragMetadata: ragRes.ragMetadata,
  };

  // 3. Persist public cache (when private documents weren't used), source metadata, and API usage metrics
  const ttlMs = classification.isCurrentAffairs
    ? 1000 * 60 * 30 // 30 minutes
    : 1000 * 60 * 60 * 12; // 12 hours

  const canCacheResult =
    !hasDocSelection &&
    params.searchScope !== "documents" &&
    ragRes.ragMetadata.uploadedDocsUsed === 0;

  try {
    const publicWebSources = ragRes.sources.filter((s) =>
      /^https?:\/\//i.test(s.url)
    );
    await prisma.$transaction([
      ...(canCacheResult
        ? [
            prisma.cachedQuery.upsert({
              where: { cacheKey },
              update: {
                responseJson: JSON.stringify(payload),
                expiresAt: new Date(Date.now() + ttlMs),
              },
              create: {
                cacheKey,
                query,
                category: payload.category,
                answerMode,
                complexity,
                responseJson: JSON.stringify(payload),
                expiresAt: new Date(Date.now() + ttlMs),
              },
            }),
          ]
        : []),
      ...publicWebSources.map((s) =>
        prisma.sourceRecord.upsert({
          where: { url: s.url },
          update: {
            title: s.title,
            credibilityScore: s.credibilityScore,
            publishedAt: s.publishedAt,
            lastFetchedAt: new Date(),
          },
          create: {
            url: s.url,
            domain: s.domain,
            title: s.title,
            provider: s.provider,
            credibilityScore: s.credibilityScore,
            publishedAt: s.publishedAt,
          },
        })
      ),
      ...ragRes.providerStatuses
        .filter((st) => st.status !== "skipped")
        .map((st) =>
          prisma.apiUsageMetric.create({
            data: {
              provider: st.provider,
              success: st.status === "ok",
              latencyMs: st.latencyMs,
              errorMessage: st.note ?? null,
            },
          })
        ),
    ]);
  } catch {
    // Non-fatal persistence failure
  }

  await recordSearchHistory(payload, params.userId);

  return payload;
}

async function recordSearchHistory(
  payload: SearchResponsePayload,
  userId?: string | null
) {
  try {
    const providersUsed = [
      ...new Set(payload.sources.map((s) => s.provider)),
    ];
    await prisma.searchHistory.create({
      data: {
        userId: userId ?? null,
        query: payload.query,
        category: payload.category,
        answerMode: payload.answerMode,
        complexity: payload.complexity,
        sourcesCount: payload.sourcesConsulted,
        providersUsed: JSON.stringify(providersUsed),
        summarySnippet: payload.answer.directAnswer.slice(0, 240),
      },
    });
  } catch {
    // Non-fatal
  }
}
