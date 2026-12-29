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
    pagemap?: {
      metatags?: Array<Record<string, string>>;
    };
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
 * Encyclopædia Britannica integration via authorized search APIs
 * (Tavily domain-filtered search, Google Custom Search `site:britannica.com`,
 * or Bing Web Search `site:britannica.com`).
 *
 * Respects Britannica's terms of service and Cloudflare protections—never scrapes
 * or fabricates URLs. Requires TAVILY_API_KEY, GOOGLE_CSE_API_KEY+GOOGLE_CSE_CX,
 * or BING_SEARCH_API_KEY in .env to execute live queries against britannica.com.
 */
export const britannicaProvider: SearchProvider = {
  name: "Encyclopædia Britannica",
  isConfigured: () =>
    Boolean(
      process.env.TAVILY_API_KEY?.trim() ||
        (process.env.GOOGLE_CSE_API_KEY?.trim() &&
          process.env.GOOGLE_CSE_CX?.trim()) ||
        process.env.BING_SEARCH_API_KEY?.trim()
    ),
  async search(query, classification): Promise<RawSourceCandidate[]> {
    const term = classification.searchKeywords || query;
    const nowIso = new Date().toISOString();

    // 1. Tavily domain-restricted search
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
            include_domains: ["britannica.com"],
            max_results: 3,
            include_answer: false,
          }),
        }
      );

      return (data.results ?? [])
        .filter((r) => r.url && r.title && r.url.includes("britannica.com"))
        .map((r) => {
          const extract = sanitizeExternalText(r.content ?? "", 1800);
          return {
            title: sanitizeExternalText(r.title!, 170),
            url: r.url!,
            domain: "www.britannica.com",
            provider: "Encyclopædia Britannica",
            snippet: sanitizeExternalText(extract, 340),
            fullExtract: extract,
            publishedAt: r.published_date
              ? r.published_date.slice(0, 10)
              : null,
            sourceType: "encyclopedia",
            retrievedAt: nowIso,
            baseAuthority: 95,
          };
        });
    }

    // 2. Google Custom Search site:britannica.com
    if (
      process.env.GOOGLE_CSE_API_KEY?.trim() &&
      process.env.GOOGLE_CSE_CX?.trim()
    ) {
      const url = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(
        process.env.GOOGLE_CSE_API_KEY.trim()
      )}&cx=${encodeURIComponent(
        process.env.GOOGLE_CSE_CX.trim()
      )}&q=${encodeURIComponent(`site:britannica.com ${term}`)}&num=3`;

      const data = await fetchJsonWithTimeout<GoogleCseResponse>(url, {
        timeoutMs: 8500,
        retries: 1,
      });

      return (data.items ?? [])
        .filter((i) => i.link && i.title && i.link.includes("britannica.com"))
        .map((i) => {
          const meta = i.pagemap?.metatags?.[0];
          const pubDate =
            meta?.["article:published_time"]?.slice(0, 10) ||
            meta?.["og:updated_time"]?.slice(0, 10) ||
            null;
          const snippet = sanitizeExternalText(i.snippet ?? "", 360);
          return {
            title: sanitizeExternalText(i.title!, 170),
            url: i.link!,
            domain: "www.britannica.com",
            provider: "Encyclopædia Britannica",
            snippet,
            fullExtract: snippet,
            publishedAt: pubDate,
            sourceType: "encyclopedia",
            retrievedAt: nowIso,
            baseAuthority: 95,
          };
        });
    }

    // 3. Bing Web Search site:britannica.com
    if (process.env.BING_SEARCH_API_KEY?.trim()) {
      const url = `https://api.bing.microsoft.com/v7.0/search?q=${encodeURIComponent(
        `site:britannica.com ${term}`
      )}&count=3&textDecorations=false&textFormat=Raw`;

      const data = await fetchJsonWithTimeout<BingResponse>(url, {
        timeoutMs: 8500,
        retries: 1,
        headers: {
          "Ocp-Apim-Subscription-Key": process.env.BING_SEARCH_API_KEY.trim(),
        },
      });

      return (data.webPages?.value ?? [])
        .filter((v) => v.url && v.name && v.url.includes("britannica.com"))
        .map((v) => {
          const snippet = sanitizeExternalText(v.snippet ?? "", 360);
          return {
            title: sanitizeExternalText(v.name!, 170),
            url: v.url!,
            domain: "www.britannica.com",
            provider: "Encyclopædia Britannica",
            snippet,
            fullExtract: snippet,
            publishedAt: v.dateLastCrawled
              ? v.dateLastCrawled.slice(0, 10)
              : null,
            sourceType: "encyclopedia",
            retrievedAt: nowIso,
            baseAuthority: 95,
          };
        });
    }

    return [];
  },
};
