import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ items: [], authenticated: false });
  }
  const items = await prisma.bookmarkedTopic.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ items, authenticated: true });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in with Google to bookmark topics." },
      { status: 401 }
    );
  }
  const body = await req.json();
  const topic = typeof body?.topic === "string" ? body.topic.trim() : "";
  const category =
    typeof body?.category === "string" ? body.category : "general-knowledge";
  if (!topic) {
    return NextResponse.json({ error: "Topic is required" }, { status: 400 });
  }

  const bookmark = await prisma.bookmarkedTopic.upsert({
    where: {
      userId_topic: {
        userId: user.id,
        topic,
      },
    },
    update: {
      category,
      description:
        typeof body?.description === "string" ? body.description : null,
    },
    create: {
      userId: user.id,
      topic,
      category,
      description:
        typeof body?.description === "string" ? body.description : null,
    },
  });

  return NextResponse.json({ item: bookmark });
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
  await prisma.bookmarkedTopic.deleteMany({
    where: { id, userId: user.id },
  });
  return NextResponse.json({ ok: true });
}
