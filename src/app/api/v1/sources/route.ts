import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { britannicaProvider } from "@/lib/research/providers/britannica";
import { reutersProvider } from "@/lib/research/providers/reuters";

export async function GET() {
  const webSearchConfigured = Boolean(
    process.env.TAVILY_API_KEY?.trim() ||
      (process.env.GOOGLE_CSE_API_KEY?.trim() &&
        process.env.GOOGLE_CSE_CX?.trim()) ||
      process.env.BING_SEARCH_API_KEY?.trim()
  );

  let indexedRecords = 0;
  try {
    indexedRecords = await prisma.sourceRecord.count();
  } catch {
    indexedRecords = 0;
  }

  return NextResponse.json({
    sources: [
      {
        id: "wikipedia",
        name: "Wikipedia",
        url: "https://en.wikipedia.org/",
        method: "MediaWiki Search & Extracts API + REST v1 Page Summary",
        configured: true,
        categories: ["general-knowledge", "science-tech", "history", "mythology", "geography"],
      },
      {
        id: "britannica",
        name: "Encyclopædia Britannica",
        url: "https://www.britannica.com/",
        method: "Authorized Domain Search API (Tavily / Google CSE / Bing site:britannica.com)",
        configured: britannicaProvider.isConfigured(),
        categories: ["general-knowledge", "science-tech", "history", "geography", "education"],
      },
      {
        id: "reuters",
        name: "Reuters",
        url: "https://www.reuters.com/world/",
        method: "Authorized Domain Search API (Tavily / Google CSE / Bing site:reuters.com)",
        configured: reutersProvider.isConfigured(),
        categories: ["current-affairs", "government-civics", "business-economics"],
      },
      {
        id: "the-hindu",
        name: "The Hindu",
        url: "https://www.thehindu.com/news/national/",
        method: "Official Public XML RSS Feeds (National, International, Economy)",
        configured: true,
        categories: ["current-affairs", "government-civics", "business-economics"],
      },
      {
        id: "mea-india",
        name: "Ministry of External Affairs (India)",
        url: "https://www.mea.gov.in/",
        method: "Official Public Press Releases & Speeches Listing Endpoint",
        configured: true,
        categories: ["government-civics", "current-affairs"],
      },
      {
        id: "gdelt",
        name: "GDELT Project",
        url: "https://www.gdeltproject.org/",
        method: "GDELT DOC 2.0 API (artlist with 5s rate-limit cooldown)",
        configured: true,
        categories: ["current-affairs", "sports"],
      },
      {
        id: "academic",
        name: "OpenAlex, Semantic Scholar, CrossRef, arXiv, PubMed, Open Library",
        url: "https://openalex.org/",
        method: "Official Scholarly & Biomedical REST/Atom APIs",
        configured: true,
        categories: ["science-tech", "health-wellness", "education", "history"],
      },
      {
        id: "reference",
        name: "DuckDuckGo Instant Answer, Wikidata, REST Countries",
        url: "https://www.wikidata.org/",
        method: "Public Knowledge Graph & Reference APIs",
        configured: true,
        categories: ["general-knowledge", "geography"],
      },
    ],
    authorizedWebSearchConfigured: webSearchConfigured,
    indexedSourceRecords: indexedRecords,
  });
}
