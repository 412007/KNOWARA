import { fetchWithTimeout, sanitizeExternalText } from "../sanitizer";
import type { RawSourceCandidate, SearchProvider } from "./types";

interface GdeltArticle {
  url?: string;
  title?: string;
  seendate?: string;
  domain?: string;
  language?: string;
  sourcecountry?: string;
}

interface GdeltResponse {
  articles?: GdeltArticle[];
}

function formatGdeltDate(seendate?: string): string | null {
  if (!seendate || seendate.length < 8) return null;
  return `${seendate.slice(0, 4)}-${seendate.slice(4, 6)}-${seendate.slice(
    6,
    8
  )}`;
}

// GDELT enforces a strict 1 request per 5 seconds rate limit per IP.
let lastGdeltCallAt = 0;

export const gdeltProvider: SearchProvider = {
  name: "GDELT Global News",
  isConfigured: () => true,
  shouldRun: (c) =>
    c.isCurrentAffairs ||
    c.isInternationalAffairs ||
    c.isIndianAffairs ||
    c.isSports,
  async search(query, classification): Promise<RawSourceCandidate[]> {
    const sinceLast = Date.now() - lastGdeltCallAt;
    if (sinceLast < 5200) {
      await new Promise((r) => setTimeout(r, 5200 - sinceLast));
    }
    lastGdeltCallAt = Date.now();

    const term = classification.searchKeywords || query;
    const words = term
      .replace(/[^\w\s-]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3);
    const cleanQuery = words.slice(0, 6).join(" ") || "international";
    const gdeltQuery = `${cleanQuery} sourcelang:eng`;
    const url = `http://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(
      gdeltQuery
    )}&mode=artlist&maxrecords=6&timespan=1m&sort=datedesc&format=json`;

    const res = await fetchWithTimeout(url, {
      timeoutMs: 10000,
      retries: 1,
      headers: { Accept: "application/json" },
    });

    const rawText = await res.text();
    if (!rawText.trim().startsWith("{")) {
      // GDELT occasionally returns plain-text 429 rate-limit messages with HTTP 200/429
      throw new Error(
        rawText.slice(0, 120) || "GDELT rate-limited request (1 req / 5s limit)"
      );
    }

    const data = JSON.parse(rawText) as GdeltResponse;
    const articles = data.articles ?? [];
    const nowIso = new Date().toISOString();

    return articles
      .filter((a) => a.url && a.title)
      .slice(0, 4)
      .map((a): RawSourceCandidate => {
        const pubDate = formatGdeltDate(a.seendate);
        const domain = a.domain || "news-source";
        const title = sanitizeExternalText(a.title!, 170);
        return {
          title,
          url: a.url!,
          domain,
          provider: "GDELT News",
          snippet: sanitizeExternalText(
            `GDELT-indexed news report from ${domain}${
              pubDate ? ` (${pubDate})` : ""
            }: ${title}`,
            300
          ),
          fullExtract: sanitizeExternalText(
            `Media coverage indexed by GDELT from ${domain}${
              pubDate ? ` on ${pubDate}` : ""
            }${a.sourcecountry ? ` (${a.sourcecountry})` : ""}: "${title}". Note: GDELT discovers media reporting and is not independent verification.`,
            600
          ),
          publishedAt: pubDate,
          sourceType: "news",
          retrievedAt: nowIso,
          baseAuthority: 74,
        };
      });
  },
};
