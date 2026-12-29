import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { answerRagChatQuestion } from "@/lib/rag/pipeline";
import { checkRateLimit } from "@/lib/rateLimit";
import { sanitizeUserQuery } from "@/lib/research/sanitizer";

async function validateAccessibleDocIds(
  requestedIds: unknown,
  userId: string | null
): Promise<string[] | undefined> {
  if (!Array.isArray(requestedIds) || requestedIds.length === 0) {
    return undefined;
  }
  const cleanIds = requestedIds
    .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    .slice(0, 20);
  if (cleanIds.length === 0) return undefined;

  const accessible = await prisma.ragDocument.findMany({
    where: {
      id: { in: cleanIds },
      OR: [
        { scope: { in: ["public", "web_cache"] } },
        ...(userId ? [{ scope: "private", userId }] : []),
      ],
    },
    select: { id: true },
  });
  return accessible.map((d) => d.id);
}

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    const threadId = req.nextUrl.searchParams.get("threadId")?.trim();
    if (!threadId) {
      return NextResponse.json({ messages: [] });
    }

    const messages = await prisma.ragChatMessage.findMany({
      where: {
        threadId,
        userId: user?.id ?? null,
      },
      orderBy: { createdAt: "asc" },
      take: 40,
      select: {
        id: true,
        role: true,
        content: true,
        citationsJson: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        citations: (() => {
          try {
            return JSON.parse(m.citationsJson);
          } catch {
            return [];
          }
        })(),
        createdAt: m.createdAt,
      })),
    });
  } catch (err) {
    console.error("[Knowora /api/v1/rag/chat GET error]", err);
    return NextResponse.json(
      { error: "Unable to load chat history." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "local-client";
    const user = await getSessionUser();
    const limitKey = user ? `rag-chat:${user.id}` : `rag-chat-ip:${ip}`;
    const rate = checkRateLimit(limitKey, 30, 60_000);

    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many chat requests. Please wait a moment." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await req.json();
    const rawQuestion =
      typeof body?.question === "string"
        ? body.question
        : typeof body?.message === "string"
        ? body.message
        : "";
    const question = sanitizeUserQuery(rawQuestion);
    if (question.length < 2) {
      return NextResponse.json(
        { error: "Please enter a question (at least 2 characters)." },
        { status: 400 }
      );
    }

    const threadId =
      typeof body?.threadId === "string" && body.threadId.trim().length > 0
        ? body.threadId.trim().slice(0, 80)
        : "default-thread";

    const selectedDocumentIds = await validateAccessibleDocIds(
      body?.selectedDocumentIds,
      user?.id ?? null
    );

    const searchScope =
      body?.searchScope === "documents" ||
      body?.searchScope === "web" ||
      body?.searchScope === "hybrid"
        ? body.searchScope
        : "hybrid";

    const followUpContext =
      typeof body?.followUpContext === "string"
        ? sanitizeUserQuery(body.followUpContext)
        : undefined;

    const result = await answerRagChatQuestion({
      question,
      threadId,
      userId: user?.id ?? null,
      selectedDocumentIds,
      searchScope,
      followUpContext,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("[Knowora /api/v1/rag/chat POST error]", err);
    return NextResponse.json(
      { error: "Unable to process RAG chat request right now." },
      { status: 500 }
    );
  }
}
