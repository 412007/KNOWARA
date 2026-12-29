import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: "Authentication required to access your Knowledge Library." },
        { status: 401 }
      );
    }

    const [history, saved, bookmarks, documents, graphNodes] = await Promise.all([
      prisma.searchHistory.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.savedAnswer.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.bookmarkedTopic.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.ragDocument.findMany({
        where: { userId: user.id, scope: "private", status: "ready" },
        orderBy: { createdAt: "desc" },
        take: 60,
        select: {
          id: true,
          title: true,
          filename: true,
          sourceType: true,
          scope: true,
          pageCount: true,
          chunkCount: true,
          fileSizeBytes: true,
          createdAt: true,
        },
      }),
      prisma.knowledgeGraphNode.findMany({
        where: { lastExploredByUserId: user.id },
        orderBy: { updatedAt: "desc" },
        take: 25,
        select: {
          id: true,
          slug: true,
          label: true,
          subtitle: true,
          updatedAt: true,
        },
      }),
    ]);

    return NextResponse.json({
      history,
      saved,
      bookmarks,
      documents,
      graphNodes,
    });
  } catch (err) {
    console.error("[Knowora /api/library GET error]", err);
    return NextResponse.json(
      { error: "Unable to load your Knowora library right now." },
      { status: 500 }
    );
  }
}
