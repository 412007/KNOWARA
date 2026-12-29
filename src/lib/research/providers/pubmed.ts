import { fetchJsonWithTimeout, sanitizeExternalText } from "../sanitizer";
import type { RawSourceCandidate, SearchProvider } from "./types";

interface PubMedESearch {
  esearchresult?: {
    idlist?: string[];
  };
}

interface PubMedESummary {
  result?: Record<
    string,
    {
      uid: string;
      title?: string;
      pubdate?: string;
      fulljournalname?: string;
      source?: string;
    }
  >;
}

export const pubmedProvider: SearchProvider = {
  name: "PubMed (NIH / NLM)",
  isConfigured: () => true,
  shouldRun: (c) =>
    c.isHealth ||
    c.primary === "science-tech" && /\b(biology|cell|dna|human|digestive|nutrition|photosynthesis)\b/i.test(c.searchKeywords),
  async search(query, classification): Promise<RawSourceCandidate[]> {
    const term = classification.searchKeywords || query;
    const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(
      term
    )}&retmax=3&retmode=json&sort=relevance`;

    const searchRes = await fetchJsonWithTimeout<PubMedESearch>(searchUrl, {
      timeoutMs: 7000,
    });
    const ids = searchRes.esearchresult?.idlist ?? [];
    if (ids.length === 0) return [];

    const summaryUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids.join(
      ","
    )}&retmode=json`;

    const summaryRes = await fetchJsonWithTimeout<PubMedESummary>(summaryUrl, {
      timeoutMs: 7000,
    });

    const nowIso = new Date().toISOString();
    const out: RawSourceCandidate[] = [];

    for (const id of ids) {
      const item = summaryRes.result?.[id];
      if (!item?.title) continue;
      const journal = item.fulljournalname || item.source || "PubMed Indexed Journal";
      const title = sanitizeExternalText(item.title, 180);
      out.push({
        title: `${title} — PubMed`,
        url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
        domain: "pubmed.ncbi.nlm.nih.gov",
        provider: "PubMed (NIH)",
        snippet: sanitizeExternalText(
          `Indexed medical literature in ${journal}${
            item.pubdate ? ` (${item.pubdate})` : ""
          }.`,
          300
        ),
        fullExtract: sanitizeExternalText(
          `${title}. Published in ${journal} (${item.pubdate ?? "date N/A"}). Indexed by the U.S. National Library of Medicine (PubMed ID ${id}).`,
          600
        ),
        publishedAt: item.pubdate ?? null,
        sourceType: "medical",
        retrievedAt: nowIso,
        baseAuthority: 94,
      });
    }

    return out;
  },
};
