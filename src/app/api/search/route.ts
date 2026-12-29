import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { POPULAR_SEARCHES, TRENDING_QUESTIONS } from "@/lib/categories";
import { prisma } from "@/lib/db";
import { checkRateLimit } from "@/lib/rateLimit";
import { executeKnoworaSearch } from "@/lib/research/engine";
import type { AnswerMode, CategoryId, ReadingLevel } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "local-client";
    const user = await getSessionUser();
    const limitKey = user ? `user:${user.id}` : `ip:${ip}`;
    const rate = checkRateLimit(limitKey, 25, 60_000);

    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: "Too many search requests. Please wait a moment and try again.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await req.json();
    const query = typeof body?.query === "string" ? body.query.trim() : "";
    if (query.length < 2) {
      return NextResponse.json(
        { error: "Please enter a question or topic (at least 2 characters)." },
        { status: 400 }
      );
    }

    const answerMode: AnswerMode =
      body?.answerMode === "short" ||
      body?.answerMode === "detailed" ||
      body?.answerMode === "expert"
        ? body.answerMode
        : (user?.preferences?.defaultMode as AnswerMode) || "detailed";

    const complexity: ReadingLevel =
      body?.complexity === "simple" || body?.complexity === "advanced"
        ? body.complexity
        : (user?.preferences?.readingLevel as ReadingLevel) || "simple";

    const hintCategory =
      typeof body?.category === "string"
        ? (body.category as CategoryId)
        : undefined;

    const followUpContext =
      typeof body?.followUpContext === "string"
        ? body.followUpContext
        : undefined;

    const bypassCache = Boolean(body?.bypassCache);

    const rawDocIds = Array.isArray(body?.selectedDocumentIds)
      ? body.selectedDocumentIds
          .filter((id: unknown): id is string => typeof id === "string" && id.trim().length > 0)
          .slice(0, 20)
      : undefined;

    let selectedDocumentIds: string[] | undefined;
    if (rawDocIds && rawDocIds.length > 0) {
      const accessible = await prisma.ragDocument.findMany({
        where: {
          id: { in: rawDocIds },
          OR: [
            { scope: { in: ["public", "web_cache"] } },
            ...(user ? [{ scope: "private", userId: user.id }] : []),
          ],
        },
        select: { id: true },
      });
      selectedDocumentIds = accessible.map((d) => d.id);
    }

    const searchScope =
      body?.searchScope === "documents" ||
      body?.searchScope === "web" ||
      body?.searchScope === "hybrid"
        ? body.searchScope
        : undefined;

    const result = await executeKnoworaSearch({
      rawQuery: query,
      answerMode,
      complexity,
      hintCategory,
      followUpContext,
      bypassCache,
      userId: user?.id ?? null,
      selectedDocumentIds,
      searchScope,
    });

    return NextResponse.json(result, {
      headers: {
        "X-RateLimit-Remaining": String(rate.remaining),
      },
    });
  } catch (err) {
    console.error("[Knowora /api/search error]", err);
    return NextResponse.json(
      {
        error:
          "Knowora encountered an error while researching your question. Please try again.",
      },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    const recent = await prisma.searchHistory.findMany({
      orderBy: { createdAt: "desc" },
      take: 12,
      select: {
        query: true,
        category: true,
        sourcesCount: true,
        createdAt: true,
      },
    });

    const uniqueRecent: typeof recent = [];
    const seen = new Set<string>();
    for (const item of recent) {
      const k = item.query.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        uniqueRecent.push(item);
      }
      if (uniqueRecent.length >= 6) break;
    }

    return NextResponse.json({
      popular: POPULAR_SEARCHES,
      trending: TRENDING_QUESTIONS,
      recent: uniqueRecent,
    });
  } catch {
    return NextResponse.json({
      popular: POPULAR_SEARCHES,
      trending: TRENDING_QUESTIONS,
      recent: [],
    });
  }
}
