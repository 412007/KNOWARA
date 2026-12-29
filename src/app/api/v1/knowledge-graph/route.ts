import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { fetchConceptNodeDetail } from "@/lib/research/knowledgeGraph";
import { sanitizeUserQuery } from "@/lib/research/sanitizer";

export async function GET(req: NextRequest) {
  const q = sanitizeUserQuery(req.nextUrl.searchParams.get("q") || "");
  if (q.length < 2) {
    return NextResponse.json(
      { error: "Please provide a topic query (at least 2 characters)." },
      { status: 400 }
    );
  }

  try {
    const user = await getSessionUser();
    const detail = await fetchConceptNodeDetail(q, user?.id ?? null);
    return NextResponse.json(detail);
  } catch (err) {
    console.error("[Knowora /api/v1/knowledge-graph error]", err);
    return NextResponse.json(
      { error: "Unable to load knowledge graph node right now." },
      { status: 500 }
    );
  }
}
