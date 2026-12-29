import { fetchJsonWithTimeout, sanitizeExternalText } from "../sanitizer";
import type { RawSourceCandidate, SearchProvider } from "./types";

interface OpenAlexWork {
  id: string;
  title?: string;
  publication_year?: number;
  publication_date?: string;
  doi?: string;
  cited_by_count?: number;
  primary_location?: {
    landing_page_url?: string;
    source?: {
      display_name?: string;
    };
  };
  abstract_inverted_index?: Record<string, number[]>;
}

interface OpenAlexResponse {
  results?: OpenAlexWork[];
}

function reconstructAbstract(
  inverted?: Record<string, number[]>
): string {
  if (!inverted) return "";
  const words: string[] = [];
  for (const [word, positions] of Object.entries(inverted)) {
    for (const pos of positions) {
      words[pos] = word;
    }
  }
  return words.filter(Boolean).join(" ");
}

export const openAlexProvider: SearchProvider = {
  name: "OpenAlex Scholarly Works",
  isConfigured: () => true,
  async search(query, classification): Promise<RawSourceCandidate[]> {
    const term = classification.searchKeywords || query;
    const apiKeyParam = process.env.OPENALEX_API_KEY?.trim()
      ? `&api_key=${encodeURIComponent(process.env.OPENALEX_API_KEY.trim())}`
      : "";
    const url = `https://api.openalex.org/works?search=${encodeURIComponent(
      term
    )}&per-page=3&sort=relevance_score:desc&mailto=research@knowora.org${apiKeyParam}&select=id,title,publication_year,publication_date,doi,cited_by_count,primary_location,abstract_inverted_index`;

    const data = await fetchJsonWithTimeout<OpenAlexResponse>(url, {
      timeoutMs: 10000,
      retries: 2,
    });
    const works = data.results ?? [];
    const nowIso = new Date().toISOString();

    return works
      .filter((w) => w.title)
      .map((w): RawSourceCandidate => {
        const abstract = sanitizeExternalText(
          reconstructAbstract(w.abstract_inverted_index),
          1400
        );
        const landingUrl =
          w.doi ||
          w.primary_location?.landing_page_url ||
          w.id;
        let domain = "openalex.org";
        try {
          domain = new URL(landingUrl).hostname;
        } catch {
          domain = "openalex.org";
        }
        const venue = w.primary_location?.source?.display_name;
        const citeText =
          typeof w.cited_by_count === "number"
            ? ` (Cited by ${w.cited_by_count})`
            : "";
        const snippet =
          abstract ||
          `Peer-reviewed/academic work${venue ? ` published in ${venue}` : ""}${
            w.publication_year ? ` (${w.publication_year})` : ""
          }${citeText}.`;

        return {
          title: sanitizeExternalText(w.title!, 160),
          url: landingUrl,
          domain,
          provider: "OpenAlex",
          snippet: sanitizeExternalText(snippet, 340),
          fullExtract: sanitizeExternalText(
            `${w.title}. ${venue ? `Source: ${venue}. ` : ""}${snippet}`,
            1500
          ),
          publishedAt:
            w.publication_date ||
            (w.publication_year ? `${w.publication_year}` : null),
          sourceType: "academic",
          retrievedAt: nowIso,
          baseAuthority: 85,
        };
      });
  },
};
