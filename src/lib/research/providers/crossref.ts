import { fetchJsonWithTimeout, sanitizeExternalText } from "../sanitizer";
import type { RawSourceCandidate, SearchProvider } from "./types";

interface CrossRefItem {
  DOI?: string;
  URL?: string;
  title?: string[];
  "container-title"?: string[];
  publisher?: string;
  published?: { "date-parts"?: number[][] };
  abstract?: string;
}

interface CrossRefResponse {
  message?: {
    items?: CrossRefItem[];
  };
}

function formatDateParts(parts?: number[][]): string | null {
  const arr = parts?.[0];
  if (!arr || arr.length === 0) return null;
  const y = arr[0];
  const m = arr[1] ? String(arr[1]).padStart(2, "0") : null;
  const d = arr[2] ? String(arr[2]).padStart(2, "0") : null;
  if (y && m && d) return `${y}-${m}-${d}`;
  if (y && m) return `${y}-${m}`;
  return String(y);
}

export const crossRefProvider: SearchProvider = {
  name: "CrossRef Academic Registry",
  isConfigured: () => true,
  async search(query, classification): Promise<RawSourceCandidate[]> {
    const term = classification.searchKeywords || query;
    const url = `https://api.crossref.org/works?query=${encodeURIComponent(
      term
    )}&rows=3&mailto=research@knowora.org&select=DOI,URL,title,container-title,publisher,published,abstract`;

    const data = await fetchJsonWithTimeout<CrossRefResponse>(url, {
      timeoutMs: 12000,
      retries: 2,
    });
    const items = data.message?.items ?? [];
    const nowIso = new Date().toISOString();

    return items
      .filter((item) => item.title?.[0] && (item.URL || item.DOI))
      .map((item): RawSourceCandidate => {
        const title = sanitizeExternalText(item.title![0], 170);
        const link =
          item.URL || `https://doi.org/${encodeURIComponent(item.DOI!)}`;
        const venue =
          item["container-title"]?.[0] || item.publisher || "CrossRef Registry";
        const pubDate = formatDateParts(item.published?.["date-parts"]);
        const cleanAbs = sanitizeExternalText(item.abstract ?? "", 1200);
        const snippet =
          cleanAbs ||
          `Published work in ${venue}${pubDate ? ` (${pubDate})` : ""}. DOI: ${
            item.DOI ?? "N/A"
          }.`;

        return {
          title,
          url: link,
          domain: "doi.org",
          provider: "CrossRef",
          snippet: sanitizeExternalText(snippet, 320),
          fullExtract: sanitizeExternalText(
            `${title}. Published by ${venue}${
              pubDate ? ` (${pubDate})` : ""
            }. ${cleanAbs}`,
            1300
          ),
          publishedAt: pubDate,
          sourceType: "academic",
          retrievedAt: nowIso,
          baseAuthority: 84,
        };
      });
  },
};
