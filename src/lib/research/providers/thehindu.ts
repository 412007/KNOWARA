import { fetchWithTimeout, sanitizeExternalText } from "../sanitizer";
import type { RawSourceCandidate, SearchProvider } from "./types";

interface RssItem {
  title: string;
  link: string;
  description: string;
  pubDate: string | null;
  category: string;
}

function unwrapCdata(val: string): string {
  return val.replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, "$1").trim();
}

function extractXmlTag(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? unwrapCdata(m[1]) : "";
}

function parsePubDate(raw: string): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function parseRssFeed(xml: string): RssItem[] {
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
  return blocks
    .map((block): RssItem | null => {
      const title = sanitizeExternalText(extractXmlTag(block, "title"), 200);
      const link = extractXmlTag(block, "link");
      const description = sanitizeExternalText(
        extractXmlTag(block, "description"),
        500
      );
      const pubDate = parsePubDate(extractXmlTag(block, "pubDate"));
      const category = sanitizeExternalText(
        extractXmlTag(block, "category"),
        60
      );
      if (!title || !link) return null;
      return { title, link, description, pubDate, category };
    })
    .filter((x): x is RssItem => x !== null);
}

function scoreRssMatch(item: RssItem, keywords: string[]): number {
  const haystack = `${item.title} ${item.description} ${item.category}`.toLowerCase();
  let score = 0;
  for (const kw of keywords) {
    if (haystack.includes(kw)) score += 3;
  }
  return score;
}

/**
 * The Hindu official RSS feeds connector (National, International, Economy).
 * Respects The Hindu's public RSS feeds without bypassing any paywalls.
 */
export const theHinduProvider: SearchProvider = {
  name: "The Hindu",
  isConfigured: () => true,
  shouldRun: (c) =>
    c.isIndianAffairs ||
    c.isInternationalAffairs ||
    c.isCurrentAffairs ||
    c.primary === "government-civics",
  async search(query, classification): Promise<RawSourceCandidate[]> {
    const feeds = [
      "https://www.thehindu.com/news/national/feeder/default.rss",
      "https://www.thehindu.com/news/international/feeder/default.rss",
    ];
    if (classification.primary === "business-economics") {
      feeds.push("https://www.thehindu.com/business/Economy/feeder/default.rss");
    }

    const responses = await Promise.allSettled(
      feeds.map(async (url) => {
        const res = await fetchWithTimeout(url, {
          timeoutMs: 9000,
          retries: 1,
          headers: { Accept: "application/rss+xml, application/xml, text/xml" },
        });
        return await res.text();
      })
    );

    const allItems: RssItem[] = [];
    for (const r of responses) {
      if (r.status === "fulfilled") {
        allItems.push(...parseRssFeed(r.value));
      }
    }

    if (allItems.length === 0) return [];

    const stopWords = new Set([
      "what",
      "which",
      "where",
      "when",
      "about",
      "latest",
      "explain",
      "role",
      "news",
      "affairs",
      "current",
      "indian",
      "india",
    ]);
    const keywords = `${classification.searchKeywords} ${query}`
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !stopWords.has(w));

    const ranked = allItems
      .map((item) => ({
        item,
        relevance: scoreRssMatch(item, keywords),
      }))
      .sort((a, b) => b.relevance - a.relevance);

    // Pick top relevant matches (or top recent items if query is broad current affairs)
    const matched = ranked.filter((r) => r.relevance > 0);
    const chosen = (
      matched.length > 0
        ? matched.slice(0, 4)
        : classification.isCurrentAffairs || classification.isIndianAffairs
        ? ranked.slice(0, 3)
        : []
    ).map((r) => r.item);

    const nowIso = new Date().toISOString();
    return chosen.map((item) => ({
      title: `${item.title} — The Hindu`,
      url: item.link,
      domain: "www.thehindu.com",
      provider: "The Hindu",
      snippet: item.description || item.title,
      fullExtract: sanitizeExternalText(
        `${item.title}. ${item.description}${
          item.category ? ` [Section: ${item.category}]` : ""
        }${item.pubDate ? ` (Published: ${item.pubDate})` : ""}`,
        900
      ),
      publishedAt: item.pubDate,
      sourceType: "news",
      retrievedAt: nowIso,
      baseAuthority: 88,
    }));
  },
};
