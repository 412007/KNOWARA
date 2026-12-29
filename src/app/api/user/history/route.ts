import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ items: [], authenticated: false });
  }
  const items = await prisma.searchHistory.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return NextResponse.json({ items, authenticated: true });
}

export async function DELETE(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const id = req.nextUrl.searchParams.get("id");
  if (id) {
    await prisma.searchHistory.deleteMany({
      where: { id, userId: user.id },
    });
  } else {
    await prisma.searchHistory.deleteMany({
      where: { userId: user.id },
    });
  }
  return NextResponse.json({ ok: true });
}
