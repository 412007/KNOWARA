import { detectQueryScriptLanguage } from "../../voiceLanguages";
import { fetchJsonWithTimeout, sanitizeExternalText } from "../sanitizer";
import type { RawSourceCandidate, SearchProvider } from "./types";

interface WikiSearchResponse {
  query?: {
    search?: Array<{
      pageid: number;
      title: string;
      snippet: string;
      timestamp: string;
    }>;
  };
}

interface WikiExtractResponse {
  query?: {
    pages?: Record<
      string,
      {
        pageid: number;
        title: string;
        fullurl?: string;
        extract?: string;
        touched?: string;
      }
    >;
  };
}

interface WikiRestSummary {
  title?: string;
  extract?: string;
  description?: string;
  timestamp?: string;
  content_urls?: {
    desktop?: { page?: string };
  };
  type?: string;
}

export const wikipediaProvider: SearchProvider = {
  name: "Wikipedia",
  isConfigured: () => true,
  async search(query, classification): Promise<RawSourceCandidate[]> {
    const searchTerm = classification.searchKeywords || query;
    const wikiLang = detectQueryScriptLanguage(query);
    const wikiHost = `${wikiLang}.wikipedia.org`;
    const nowIso = new Date().toISOString();
    const candidates: RawSourceCandidate[] = [];

    const slug = encodeURIComponent(searchTerm.replace(/\s+/g, "_"));
    const restUrl = `https://${wikiHost}/api/rest_v1/page/summary/${slug}`;
    const searchUrl = `https://${wikiHost}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      searchTerm
    )}&srlimit=4&format=json&origin=*`;

    const [restRes, searchRes] = await Promise.allSettled([
      fetchJsonWithTimeout<WikiRestSummary>(restUrl, {
        timeoutMs: 9000,
        retries: 1,
      }),
      fetchJsonWithTimeout<WikiSearchResponse>(searchUrl, {
        timeoutMs: 9000,
        retries: 2,
      }),
    ]);

    if (
      restRes.status === "fulfilled" &&
      restRes.value.extract &&
      restRes.value.type !== "disambiguation"
    ) {
      const r = restRes.value;
      const cleanExtract = sanitizeExternalText(r.extract!, 1800);
      const pageUrl =
        r.content_urls?.desktop?.page ||
        `https://${wikiHost}/wiki/${slug}`;
      candidates.push({
        title: `${r.title || searchTerm} — Wikipedia`,
        url: pageUrl,
        domain: wikiHost,
        provider: "Wikipedia",
        snippet: sanitizeExternalText(cleanExtract, 340),
        fullExtract: cleanExtract,
        publishedAt: r.timestamp ? r.timestamp.slice(0, 10) : null,
        sourceType: "encyclopedia",
        retrievedAt: nowIso,
        baseAuthority: 96,
      });
    }

    const hits =
      searchRes.status === "fulfilled"
        ? searchRes.value.query?.search ?? []
        : [];

    if (hits.length > 0) {
      const titles = hits.map((h) => h.title).join("|");
      const detailUrl = `https://${wikiHost}/w/api.php?action=query&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exchars=1600&titles=${encodeURIComponent(
        titles
      )}&format=json&origin=*`;

      const detailData = await fetchJsonWithTimeout<WikiExtractResponse>(
        detailUrl,
        { timeoutMs: 9000, retries: 1 }
      );
      const pages = Object.values(detailData.query?.pages ?? {});
      const pageByTitle = new Map(
        pages.map((p) => [p.title.toLowerCase(), p])
      );

      hits.forEach((hit, idx) => {
        const detail = pageByTitle.get(hit.title.toLowerCase());
        const extract = sanitizeExternalText(
          detail?.extract || hit.snippet || "",
          1800
        );
        if (!extract) return;
        const url =
          detail?.fullurl ||
          `https://${wikiHost}/wiki/${encodeURIComponent(
            hit.title.replace(/\s+/g, "_")
          )}`;
        const exactTitleMatch =
          hit.title.toLowerCase() === searchTerm.toLowerCase();
        candidates.push({
          title: `${hit.title} — Wikipedia`,
          url,
          domain: wikiHost,
          provider: "Wikipedia",
          snippet: sanitizeExternalText(
            hit.snippet || extract.slice(0, 320),
            340
          ),
          fullExtract: extract,
          publishedAt: hit.timestamp ? hit.timestamp.slice(0, 10) : null,
          sourceType: "encyclopedia",
          retrievedAt: nowIso,
          baseAuthority: exactTitleMatch
            ? 96
            : idx === 0
            ? 93
            : idx === 1
            ? 88
            : 83,
        });
      });
    }

    return candidates;
  },
};
