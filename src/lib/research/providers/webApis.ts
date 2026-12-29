import { fetchJsonWithTimeout, sanitizeExternalText } from "../sanitizer";
import type { RawSourceCandidate, SearchProvider } from "./types";

function classifyDomainAuthority(domain: string): {
  score: number;
  sourceType: RawSourceCandidate["sourceType"];
} {
  const d = domain.toLowerCase();
  if (d.endsWith(".gov") || d.includes(".gov.") || d.endsWith(".nic.in")) {
    return { score: 95, sourceType: "government" };
  }
  if (d.endsWith(".edu") || d.endsWith(".ac.uk") || d.endsWith(".ac.in")) {
    return { score: 92, sourceType: "academic" };
  }
  if (
    d.includes("who.int") ||
    d.includes("nih.gov") ||
    d.includes("cdc.gov") ||
    d.includes("mayoclinic.org") ||
    d.includes("medlineplus.gov")
  ) {
    return { score: 95, sourceType: "medical" };
  }
  if (
    d.includes("britannica.com") ||
    d.includes("wikipedia.org") ||
    d.includes("stanford.edu")
  ) {
    return { score: 90, sourceType: "encyclopedia" };
  }
  if (
    d.includes("reuters.com") ||
    d.includes("apnews.com") ||
    d.includes("bbc.") ||
    d.includes("thehindu.com") ||
    d.includes("espncricinfo.com") ||
    d.includes("icc-cricket.com") ||
    d.includes("olympics.com")
  ) {
    return { score: 86, sourceType: "news" };
  }
  return { score: 75, sourceType: "web" };
}

interface GoogleCseResponse {
  items?: Array<{
    title?: string;
    link?: string;
    displayLink?: string;
    snippet?: string;
    pagemap?: {
      metatags?: Array<Record<string, string>>;
    };
  }>;
}

export const googleCseProvider: SearchProvider = {
  name: "Google Custom Search",
  isConfigured: () =>
    Boolean(
      process.env.GOOGLE_CSE_API_KEY?.trim() && process.env.GOOGLE_CSE_CX?.trim()
    ),
  async search(query): Promise<RawSourceCandidate[]> {
    const apiKey = process.env.GOOGLE_CSE_API_KEY!.trim();
    const cx = process.env.GOOGLE_CSE_CX!.trim();
    const url = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(
      apiKey
    )}&cx=${encodeURIComponent(cx)}&q=${encodeURIComponent(query)}&num=5`;

    const data = await fetchJsonWithTimeout<GoogleCseResponse>(url, {
      timeoutMs: 8000,
    });
    const nowIso = new Date().toISOString();

    return (data.items ?? [])
      .filter((item) => item.link && item.title)
      .map((item) => {
        const domain =
          item.displayLink || new URL(item.link!).hostname;
        const auth = classifyDomainAuthority(domain);
        const meta = item.pagemap?.metatags?.[0];
        const pubDate =
          meta?.["article:published_time"]?.slice(0, 10) ||
          meta?.["og:updated_time"]?.slice(0, 10) ||
          null;
        const snippet = sanitizeExternalText(item.snippet ?? "", 360);

        return {
          title: sanitizeExternalText(item.title!, 170),
          url: item.link!,
          domain,
          provider: "Google Search API",
          snippet,
          fullExtract: snippet,
          publishedAt: pubDate,
          sourceType: auth.sourceType,
          retrievedAt: nowIso,
          baseAuthority: auth.score,
        };
      });
  },
};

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

export const bingSearchProvider: SearchProvider = {
  name: "Bing Web Search",
  isConfigured: () => Boolean(process.env.BING_SEARCH_API_KEY?.trim()),
  async search(query): Promise<RawSourceCandidate[]> {
    const key = process.env.BING_SEARCH_API_KEY!.trim();
    const url = `https://api.bing.microsoft.com/v7.0/search?q=${encodeURIComponent(
      query
    )}&count=5&textDecorations=false&textFormat=Raw`;

    const data = await fetchJsonWithTimeout<BingResponse>(url, {
      timeoutMs: 8000,
      headers: {
        "Ocp-Apim-Subscription-Key": key,
      },
    });
    const nowIso = new Date().toISOString();

    return (data.webPages?.value ?? [])
      .filter((item) => item.url && item.name)
      .map((item) => {
        const domain = new URL(item.url!).hostname;
        const auth = classifyDomainAuthority(domain);
        const snippet = sanitizeExternalText(item.snippet ?? "", 360);
        return {
          title: sanitizeExternalText(item.name!, 170),
          url: item.url!,
          domain,
          provider: "Bing Search API",
          snippet,
          fullExtract: snippet,
          publishedAt: item.dateLastCrawled
            ? item.dateLastCrawled.slice(0, 10)
            : null,
          sourceType: auth.sourceType,
          retrievedAt: nowIso,
          baseAuthority: auth.score,
        };
      });
  },
};

interface TavilyResponse {
  results?: Array<{
    title?: string;
    url?: string;
    content?: string;
    published_date?: string;
  }>;
}

export const tavilySearchProvider: SearchProvider = {
  name: "Tavily Research Search",
  isConfigured: () => Boolean(process.env.TAVILY_API_KEY?.trim()),
  async search(query): Promise<RawSourceCandidate[]> {
    const key = process.env.TAVILY_API_KEY!.trim();
    const data = await fetchJsonWithTimeout<TavilyResponse>(
      "https://api.tavily.com/search",
      {
        method: "POST",
        timeoutMs: 9000,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: key,
          query,
          search_depth: "advanced",
          max_results: 5,
          include_answer: false,
        }),
      }
    );
    const nowIso = new Date().toISOString();

    return (data.results ?? [])
      .filter((item) => item.url && item.title)
      .map((item) => {
        const domain = new URL(item.url!).hostname;
        const auth = classifyDomainAuthority(domain);
        const extract = sanitizeExternalText(item.content ?? "", 1800);
        return {
          title: sanitizeExternalText(item.title!, 170),
          url: item.url!,
          domain,
          provider: "Tavily API",
          snippet: sanitizeExternalText(extract, 340),
          fullExtract: extract,
          publishedAt: item.published_date
            ? item.published_date.slice(0, 10)
            : null,
          sourceType: auth.sourceType,
          retrievedAt: nowIso,
          baseAuthority: auth.score,
        };
      });
  },
};
