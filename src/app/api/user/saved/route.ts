import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ items: [], authenticated: false });
  }
  const items = await prisma.savedAnswer.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return NextResponse.json({ items, authenticated: true });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  const body = await req.json();

  if (!body?.query || !body?.answerJson) {
    return NextResponse.json(
      { error: "Missing query or answer payload" },
      { status: 400 }
    );
  }

  // Share-link creation works even if not signed in; personal saving requires auth
  const createShareLink = Boolean(body?.createShareLink);
  if (!user && !createShareLink) {
    return NextResponse.json(
      { error: "Sign in with Google to save answers to your library." },
      { status: 401 }
    );
  }

  const shareSlug = createShareLink
    ? randomBytes(6).toString("hex")
    : undefined;

  const saved = await prisma.savedAnswer.create({
    data: {
      userId: user?.id ?? null,
      shareSlug: shareSlug ?? null,
      query: String(body.query),
      category: String(body.category || "general-knowledge"),
      answerMode: String(body.answerMode || "detailed"),
      complexity: String(body.complexity || "simple"),
      answerJson:
        typeof body.answerJson === "string"
          ? body.answerJson
          : JSON.stringify(body.answerJson),
      sourcesCount: Number(body.sourcesCount || 0),
    },
  });

  return NextResponse.json({ item: saved, shareSlug: saved.shareSlug });
}

export async function DELETE(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }
  await prisma.savedAnswer.deleteMany({
    where: { id, userId: user.id },
  });
  return NextResponse.json({ ok: true });
}
