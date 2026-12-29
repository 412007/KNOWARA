import { fetchJsonWithTimeout, sanitizeExternalText } from "../sanitizer";
import type { RawSourceCandidate, SearchProvider } from "./types";

interface OpenLibraryDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  subject?: string[];
  first_sentence?: string[];
}

interface OpenLibraryResponse {
  docs?: OpenLibraryDoc[];
}

export const openLibraryProvider: SearchProvider = {
  name: "Open Library",
  isConfigured: () => true,
  shouldRun: (c) =>
    c.isMythology ||
    c.primary === "history" ||
    c.primary === "culture-society" ||
    c.primary === "government-civics" ||
    c.primary === "education",
  async search(query, classification): Promise<RawSourceCandidate[]> {
    const term = classification.searchKeywords || query;
    const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(
      term
    )}&limit=3&fields=key,title,author_name,first_publish_year,subject,first_sentence`;

    const data = await fetchJsonWithTimeout<OpenLibraryResponse>(url, {
      timeoutMs: 6500,
    });
    const docs = data.docs ?? [];
    const nowIso = new Date().toISOString();

    return docs
      .filter((d) => d.key && d.title)
      .slice(0, 2)
      .map((d): RawSourceCandidate => {
        const authors = d.author_name?.slice(0, 2).join(", ") || "Various authors";
        const subjects = d.subject?.slice(0, 4).join(", ");
        const firstSentence = d.first_sentence?.[0]
          ? sanitizeExternalText(d.first_sentence[0], 300)
          : "";
        const desc = `${d.title} by ${authors}${
          d.first_publish_year ? ` (first published ${d.first_publish_year})` : ""
        }.${subjects ? ` Subjects: ${subjects}.` : ""} ${firstSentence}`;

        return {
          title: `${sanitizeExternalText(d.title!, 140)} — Open Library`,
          url: `https://openlibrary.org${d.key}`,
          domain: "openlibrary.org",
          provider: "Open Library",
          snippet: sanitizeExternalText(desc, 320),
          fullExtract: sanitizeExternalText(desc, 700),
          publishedAt: d.first_publish_year ? String(d.first_publish_year) : null,
          sourceType: "reference",
          retrievedAt: nowIso,
          baseAuthority: 80,
        };
      });
  },
};
