import { fetchJsonWithTimeout, sanitizeExternalText } from "../sanitizer";
import type { RawSourceCandidate, SearchProvider } from "./types";

interface WikidataSearchResponse {
  search?: Array<{
    id: string;
    label?: string;
    description?: string;
    concepturi?: string;
  }>;
}

export const wikidataProvider: SearchProvider = {
  name: "Wikidata",
  isConfigured: () => true,
  async search(query, classification): Promise<RawSourceCandidate[]> {
    const term = classification.searchKeywords || query;
    const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
      term
    )}&language=en&limit=3&format=json&origin=*`;

    const data = await fetchJsonWithTimeout<WikidataSearchResponse>(url, {
      timeoutMs: 6500,
    });

    const items = data.search ?? [];
    const nowIso = new Date().toISOString();

    return items
      .filter((item) => item.label && item.description)
      .slice(0, 2)
      .map((item) => ({
        title: `${item.label} (${item.id}) — Wikidata Knowledge Graph`,
        url: `https://www.wikidata.org/wiki/${item.id}`,
        domain: "www.wikidata.org",
        provider: "Wikidata",
        snippet: sanitizeExternalText(
          `${item.label}: ${item.description}`,
          320
        ),
        fullExtract: sanitizeExternalText(
          `Structured knowledge graph entity ${item.id} (${item.label}): ${item.description}.`,
          600
        ),
        publishedAt: null,
        sourceType: "reference",
        retrievedAt: nowIso,
        baseAuthority: 82,
      }));
  },
};
