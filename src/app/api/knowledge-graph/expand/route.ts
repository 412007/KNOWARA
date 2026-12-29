import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rateLimit";
import {
  authorizeGraphDocIds,
  expandKnowledgeGraphNode,
} from "@/lib/research/knowledgeGraph";
import { sanitizeUserQuery } from "@/lib/research/sanitizer";

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "local-client";
    const user = await getSessionUser();
    const rate = checkRateLimit(user ? `kg:${user.id}` : `kg:${ip}`, 40, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many Knowledge Graph requests. Please wait a moment." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await req.json().catch(() => ({}));
    const raw =
      typeof body?.topic === "string"
        ? body.topic
        : typeof body?.nodeLabel === "string"
        ? body.nodeLabel
        : typeof body?.q === "string"
        ? body.q
        : "";
    const topic = sanitizeUserQuery(raw);

    if (topic.length < 2) {
      return NextResponse.json(
        { error: "Please provide a node topic to expand." },
        { status: 400 }
      );
    }

    const selectedDocumentIds = await authorizeGraphDocIds(
      body?.selectedDocumentIds,
      user?.id ?? null
    );

    const result = await expandKnowledgeGraphNode(
      topic,
      user?.id ?? null,
      selectedDocumentIds
    );
    return NextResponse.json(result);
  } catch (err) {
    console.error("[Knowora /api/knowledge-graph/expand POST error]", err);
    return NextResponse.json(
      { error: "Unable to expand knowledge graph node right now." },
      { status: 500 }
    );
  }
}
