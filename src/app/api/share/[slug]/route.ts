import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const record = await prisma.savedAnswer.findUnique({
    where: { shareSlug: slug },
  });
  if (!record) {
    return NextResponse.json({ error: "Shared answer not found" }, { status: 404 });
  }
  return NextResponse.json({
    query: record.query,
    category: record.category,
    answerMode: record.answerMode,
    complexity: record.complexity,
    createdAt: record.createdAt,
    payload: JSON.parse(record.answerJson),
  });
}
