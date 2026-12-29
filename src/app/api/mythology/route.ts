import { NextRequest, NextResponse } from "next/server";
import { aggregateAndCompareSources } from "@/lib/research/aggregator";
import { classifyQuery } from "@/lib/research/classifier";
import { CURATED_MYTHOLOGY_PROFILES } from "@/lib/research/mythology";
import { openAlexProvider } from "@/lib/research/providers/openalex";
import { openLibraryProvider } from "@/lib/research/providers/openlibrary";
import { wikipediaProvider } from "@/lib/research/providers/wikipedia";
import type { MythologyProfile } from "@/lib/types";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim() || "";

  if (!q) {
    return NextResponse.json({
      profiles: CURATED_MYTHOLOGY_PROFILES.map((p) => ({
        ...p,
        liveSources: [],
      })),
    });
  }

  const lower = q.toLowerCase();
  const matched = CURATED_MYTHOLOGY_PROFILES.filter(
    (p) =>
      p.name.toLowerCase().includes(lower) ||
      p.tradition.toLowerCase().includes(lower) ||
      p.category.toLowerCase().includes(lower) ||
      p.summary.toLowerCase().includes(lower) ||
      p.sacredTexts.some((t) => t.toLowerCase().includes(lower)) ||
      p.relationships.some((r) => r.name.toLowerCase().includes(lower))
  );

  // Also fetch live verified sources for the query
  const classification = classifyQuery(q, "mythology");
  const [wikiRes, openLibRes, openAlexRes] = await Promise.allSettled([
    wikipediaProvider.search(q, classification),
    openLibraryProvider.search(q, classification),
    openAlexProvider.search(q, classification),
  ]);

  const raw = [
    ...(wikiRes.status === "fulfilled" ? wikiRes.value : []),
    ...(openLibRes.status === "fulfilled" ? openLibRes.value : []),
    ...(openAlexRes.status === "fulfilled" ? openAlexRes.value : []),
  ];

  const { sources } = aggregateAndCompareSources(raw, classification, 6);

  if (matched.length > 0) {
    const enriched: MythologyProfile[] = matched.map((p, idx) => ({
      ...p,
      liveSources: idx === 0 ? sources : [],
    }));
    return NextResponse.json({ profiles: enriched, liveSources: sources });
  }

  // Dynamic live-source mythology profile if not in curated list
  const dynamicProfile: MythologyProfile = {
    id: `dynamic-${encodeURIComponent(lower)}`,
    name: q,
    tradition: "Cross-Tradition Live Research",
    category: "Mythology & Ancient Traditions",
    summary:
      sources[0]?.fullExtract ||
      sources[0]?.snippet ||
      `Live research results for "${q}" across encyclopedic and scholarly records.`,
    sacredTexts: [
      "Consult primary texts cited in the live references below for exact recensions.",
    ],
    versions: [
      {
        tradition: "Encyclopedic & Comparative Overview",
        textSource: sources[0]?.title || "Live Sources",
        summary:
          sources[0]?.snippet ||
          "Compare primary narrative accounts alongside historical commentary.",
        keyDifference:
          "Different regional or textual traditions may vary in character roles, chronology, and theological framing.",
      },
    ],
    relationships: [],
    historicalScholarship:
      "Knowora presents mythological accounts as cultural, literary, and religious traditions distinct from empirically verified history. Consult the scholarly and archival references below.",
    liveSources: sources,
  };

  return NextResponse.json({ profiles: [dynamicProfile], liveSources: sources });
}
