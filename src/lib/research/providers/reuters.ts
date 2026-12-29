import { fetchJsonWithTimeout, sanitizeExternalText } from "../sanitizer";
import type { RawSourceCandidate, SearchProvider } from "./types";

interface TavilyResponse {
  results?: Array<{
    title?: string;
    url?: string;
    content?: string;
    published_date?: string;
  }>;
}

interface GoogleCseResponse {
  items?: Array<{
    title?: string;
    link?: string;
    snippet?: string;
  }>;
}

interface BingResponse {
  webPages?: {
    value?: Array<{
      name?: string;
      url?: string;
      snippet?: string;
      dateLastCrawled?: string;
    }>;
  };
}

/**
 * Reuters World News connector.
 * Direct requests to reuters.com are protected by DataDome (HTTP 401), so Knowora
 * never scrapes or bypasses Reuters' access controls. Instead, it retrieves Reuters
 * reporting exclusively through authorized search APIs (Tavily, Google CSE, Bing)
 * when configured in .env.
 */
export const reutersProvider: SearchProvider = {
  name: "Reuters",
  isConfigured: () =>
    Boolean(
      process.env.TAVILY_API_KEY?.trim() ||
        (process.env.GOOGLE_CSE_API_KEY?.trim() &&
          process.env.GOOGLE_CSE_CX?.trim()) ||
        process.env.BING_SEARCH_API_KEY?.trim()
    ),
  shouldRun: (c) =>
    c.isInternationalAffairs ||
    c.isCurrentAffairs ||
    c.isIndianAffairs ||
    c.primary === "business-economics",
  async search(query, classification): Promise<RawSourceCandidate[]> {
    const term = classification.searchKeywords || query;
    const nowIso = new Date().toISOString();

    if (process.env.TAVILY_API_KEY?.trim()) {
      const data = await fetchJsonWithTimeout<TavilyResponse>(
        "https://api.tavily.com/search",
        {
          method: "POST",
          timeoutMs: 9000,
          retries: 1,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            api_key: process.env.TAVILY_API_KEY.trim(),
            query: term,
            search_depth: "advanced",
            include_domains: ["reuters.com"],
            max_results: 4,
            include_answer: false,
          }),
        }
      );

      return (data.results ?? [])
        .filter((r) => r.url && r.title && r.url.includes("reuters.com"))
        .map((r) => {
          const extract = sanitizeExternalText(r.content ?? "", 1600);
          return {
            title: sanitizeExternalText(r.title!, 170),
            url: r.url!,
            domain: "www.reuters.com",
            provider: "Reuters",
            snippet: sanitizeExternalText(extract, 340),
            fullExtract: extract,
            publishedAt: r.published_date
              ? r.published_date.slice(0, 10)
              : null,
            sourceType: "news",
            retrievedAt: nowIso,
            baseAuthority: 90,
          };
        });
    }

    if (
      process.env.GOOGLE_CSE_API_KEY?.trim() &&
      process.env.GOOGLE_CSE_CX?.trim()
    ) {
      const url = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(
        process.env.GOOGLE_CSE_API_KEY.trim()
      )}&cx=${encodeURIComponent(
        process.env.GOOGLE_CSE_CX.trim()
      )}&q=${encodeURIComponent(`site:reuters.com ${term}`)}&num=4`;

      const data = await fetchJsonWithTimeout<GoogleCseResponse>(url, {
        timeoutMs: 8500,
        retries: 1,
      });

      return (data.items ?? [])
        .filter((i) => i.link && i.title && i.link.includes("reuters.com"))
        .map((i) => {
          const snippet = sanitizeExternalText(i.snippet ?? "", 340);
          return {
            title: sanitizeExternalText(i.title!, 170),
            url: i.link!,
            domain: "www.reuters.com",
            provider: "Reuters",
            snippet,
            fullExtract: snippet,
            publishedAt: null,
            sourceType: "news",
            retrievedAt: nowIso,
            baseAuthority: 90,
          };
        });
    }

    if (process.env.BING_SEARCH_API_KEY?.trim()) {
      const url = `https://api.bing.microsoft.com/v7.0/search?q=${encodeURIComponent(
        `site:reuters.com ${term}`
      )}&count=4&textDecorations=false&textFormat=Raw`;

      const data = await fetchJsonWithTimeout<BingResponse>(url, {
        timeoutMs: 8500,
        retries: 1,
        headers: {
          "Ocp-Apim-Subscription-Key": process.env.BING_SEARCH_API_KEY.trim(),
        },
      });

      return (data.webPages?.value ?? [])
        .filter((v) => v.url && v.name && v.url.includes("reuters.com"))
        .map((v) => {
          const snippet = sanitizeExternalText(v.snippet ?? "", 340);
          return {
            title: sanitizeExternalText(v.name!, 170),
            url: v.url!,
            domain: "www.reuters.com",
            provider: "Reuters",
            snippet,
            fullExtract: snippet,
            publishedAt: v.dateLastCrawled
              ? v.dateLastCrawled.slice(0, 10)
              : null,
            sourceType: "news",
            retrievedAt: nowIso,
            baseAuthority: 90,
          };
        });
    }

    return [];
  },
};
