import { fetchJsonWithTimeout, sanitizeExternalText } from "../sanitizer";
import type { RawSourceCandidate, SearchProvider } from "./types";

interface DuckDuckGoResponse {
  Heading?: string;
  AbstractText?: string;
  AbstractURL?: string;
  AbstractSource?: string;
  RelatedTopics?: Array<{
    Text?: string;
    FirstURL?: string;
  }>;
}

export const duckDuckGoProvider: SearchProvider = {
  name: "DuckDuckGo Knowledge Reference",
  isConfigured: () => true,
  async search(query, classification): Promise<RawSourceCandidate[]> {
    const term = classification.searchKeywords || query;
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(
      term
    )}&format=json&no_html=1&skip_disambig=1`;

    const data = await fetchJsonWithTimeout<DuckDuckGoResponse>(url, {
      timeoutMs: 8500,
      retries: 1,
    });
    const nowIso = new Date().toISOString();
    const out: RawSourceCandidate[] = [];

    if (data.AbstractText && data.AbstractURL) {
      let domain = "duckduckgo.com";
      try {
        domain = new URL(data.AbstractURL).hostname;
      } catch {
        domain = "duckduckgo.com";
      }
      const clean = sanitizeExternalText(data.AbstractText, 1500);
      out.push({
        title: `${data.Heading || term} — ${data.AbstractSource || "Reference"}`,
        url: data.AbstractURL,
        domain,
        provider: "DuckDuckGo Instant Answer",
        snippet: sanitizeExternalText(clean, 340),
        fullExtract: clean,
        publishedAt: null,
        sourceType: "encyclopedia",
        retrievedAt: nowIso,
        baseAuthority: 91,
      });
    }

    for (const rel of (data.RelatedTopics ?? []).slice(0, 2)) {
      if (!rel.Text || !rel.FirstURL) continue;
      let domain = "duckduckgo.com";
      try {
        domain = new URL(rel.FirstURL).hostname;
      } catch {
        domain = "duckduckgo.com";
      }
      const clean = sanitizeExternalText(rel.Text, 500);
      out.push({
        title: sanitizeExternalText(clean.split(" - ")[0] || term, 140),
        url: rel.FirstURL,
        domain,
        provider: "DuckDuckGo Instant Answer",
        snippet: sanitizeExternalText(clean, 320),
        fullExtract: clean,
        publishedAt: null,
        sourceType: "reference",
        retrievedAt: nowIso,
        baseAuthority: 80,
      });
    }

    return out;
  },
};
