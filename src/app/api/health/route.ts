import { NextResponse } from "next/server";
import { isGoogleOAuthConfigured } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getActiveEmbeddingModelName } from "@/lib/rag/embeddings";
import { britannicaProvider } from "@/lib/research/providers/britannica";
import { reutersProvider } from "@/lib/research/providers/reuters";

export async function GET() {
  let dbOk = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  return NextResponse.json({
    status: dbOk ? "ok" : "degraded",
    database: dbOk ? "connected" : "error",
    googleOAuthConfigured: isGoogleOAuthConfigured(),
    providers: {
      wikipedia: true,
      britannica: britannicaProvider.isConfigured(),
      reuters: reutersProvider.isConfigured(),
      theHindu: true,
      meaIndia: true,
      gdelt: true,
      duckDuckGo: true,
      wikidata: true,
      openAlex: true,
      semanticScholar: true,
      crossRef: true,
      arxiv: true,
      pubMed: true,
      restCountries: true,
      openLibrary: true,
      googleCse: Boolean(
        process.env.GOOGLE_CSE_API_KEY && process.env.GOOGLE_CSE_CX
      ),
      bingSearch: Boolean(process.env.BING_SEARCH_API_KEY),
      tavily: Boolean(process.env.TAVILY_API_KEY),
    },
    llmConfigured: Boolean(
      process.env.GEMINI_API_KEY ||
        process.env.OPENAI_API_KEY ||
        process.env.ANTHROPIC_API_KEY
    ),
    rag: {
      enabled: true,
      embeddingModel: getActiveEmbeddingModelName(),
      parsers: ["pdf", "docx", "txt", "url", "research_paper"],
    },
  });
}
