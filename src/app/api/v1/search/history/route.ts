import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export { DELETE } from "@/app/api/user/history/route";

export async function GET() {
  const user = await getSessionUser();
  if (user) {
    const items = await prisma.searchHistory.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return NextResponse.json({
      authenticated: true,
      scope: "user",
      items,
    });
  }

  // When unauthenticated, return only non-PII recent public search summaries
  const recentPublic = await prisma.searchHistory.findMany({
    orderBy: { createdAt: "desc" },
    take: 10,
    select: {
      id: true,
      query: true,
      category: true,
      answerMode: true,
      sourcesCount: true,
      createdAt: true,
    },
  });

  return NextResponse.json({
    authenticated: false,
    scope: "public-recent",
    items: recentPublic,
  });
}
