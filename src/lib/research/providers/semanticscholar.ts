import { fetchJsonWithTimeout, sanitizeExternalText } from "../sanitizer";
import type { RawSourceCandidate, SearchProvider } from "./types";

interface SemanticScholarPaper {
  paperId?: string;
  title?: string;
  abstract?: string;
  url?: string;
  year?: number;
  citationCount?: number;
  venue?: string;
}

interface SemanticScholarResponse {
  data?: SemanticScholarPaper[];
}

export const semanticScholarProvider: SearchProvider = {
  name: "Semantic Scholar",
  isConfigured: () => true,
  shouldRun: (c) => c.isScienceOrAcademic || c.primary === "history",
  async search(query, classification): Promise<RawSourceCandidate[]> {
    const term = classification.searchKeywords || query;
    const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(
      term
    )}&limit=3&fields=title,abstract,url,year,citationCount,venue`;

    const headers: Record<string, string> = {};
    if (process.env.SEMANTIC_SCHOLAR_API_KEY?.trim()) {
      headers["x-api-key"] = process.env.SEMANTIC_SCHOLAR_API_KEY.trim();
    }

    const data = await fetchJsonWithTimeout<SemanticScholarResponse>(url, {
      timeoutMs: 10000,
      retries: 1,
      headers,
    });
    const nowIso = new Date().toISOString();

    return (data.data ?? [])
      .filter((p) => p.title && p.url)
      .map((p): RawSourceCandidate => {
        const cleanAbs = sanitizeExternalText(p.abstract ?? "", 1400);
        const venue = p.venue ? `Published in ${p.venue}` : "Academic Paper";
        const snippet =
          cleanAbs ||
          `${venue}${p.year ? ` (${p.year})` : ""}${
            typeof p.citationCount === "number"
              ? ` — Cited by ${p.citationCount}`
              : ""
          }.`;

        return {
          title: `${sanitizeExternalText(p.title!, 160)} — Semantic Scholar`,
          url: p.url!,
          domain: "www.semanticscholar.org",
          provider: "Semantic Scholar",
          snippet: sanitizeExternalText(snippet, 340),
          fullExtract: cleanAbs || snippet,
          publishedAt: p.year ? String(p.year) : null,
          sourceType: "academic",
          retrievedAt: nowIso,
          baseAuthority: cleanAbs ? 86 : 75,
        };
      });
  },
};
