import { fetchWithTimeout, sanitizeExternalText } from "../sanitizer";
import type { RawSourceCandidate, SearchProvider } from "./types";

function extractTag(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match ? match[1].trim() : "";
}

export const arxivProvider: SearchProvider = {
  name: "arXiv",
  isConfigured: () => true,
  shouldRun: (c) =>
    c.primary === "science-tech" ||
    c.primary === "education" ||
    c.secondary.includes("science-tech"),
  async search(query, classification): Promise<RawSourceCandidate[]> {
    const term = classification.searchKeywords || query;
    const cleanExpr = term.replace(/["()]/g, "").trim();
    const searchQuery = `ti:"${cleanExpr}" OR abs:"${cleanExpr}"`;
    const url = `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(
      searchQuery
    )}&start=0&max_results=3`;

    const res = await fetchWithTimeout(url, {
      timeoutMs: 12000,
      retries: 1,
    });
    const xml = await res.text();
    const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) ?? [];
    const nowIso = new Date().toISOString();

    return entries
      .map((entry): RawSourceCandidate | null => {
        const title = sanitizeExternalText(extractTag(entry, "title"), 180);
        const idUrl = extractTag(entry, "id");
        const summary = sanitizeExternalText(
          extractTag(entry, "summary"),
          1400
        );
        const published = extractTag(entry, "published").slice(0, 10) || null;
        if (!title || !idUrl) return null;

        return {
          title: `${title} — arXiv`,
          url: idUrl,
          domain: "arxiv.org",
          provider: "arXiv",
          snippet: sanitizeExternalText(summary, 320),
          fullExtract: summary,
          publishedAt: published,
          sourceType: "academic",
          retrievedAt: nowIso,
          baseAuthority: 85,
        };
      })
      .filter((x): x is RawSourceCandidate => x !== null);
  },
};
