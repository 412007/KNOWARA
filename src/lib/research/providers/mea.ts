import { fetchWithTimeout, sanitizeExternalText } from "../sanitizer";
import type { RawSourceCandidate, SearchProvider } from "./types";

interface MeaListingItem {
  title: string;
  url: string;
  date: string | null;
  tags: string[];
  kind: string;
}

function parseMeaDate(raw: string): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, "").trim();
  const d = new Date(cleaned);
  if (Number.isNaN(d.getTime())) return raw.trim() || null;
  return d.toISOString().slice(0, 10);
}

function parseMeaListingHtml(html: string, kind: string): MeaListingItem[] {
  const boxes = html.split(/<div class="pressRelesastBox">/i).slice(1);
  const items: MeaListingItem[] = [];

  for (const box of boxes) {
    const dateMatch = box.match(/<span class="date">([\s\S]*?)<\/span>/i);
    const linkMatch = box.match(
      /<h3 class="pressTitle">[\s\S]*?<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i
    );
    if (!linkMatch) continue;

    const href = linkMatch[1].trim();
    const title = sanitizeExternalText(linkMatch[2], 220);
    if (!href || !title) continue;

    const fullUrl = href.startsWith("http")
      ? href
      : `https://www.mea.gov.in${href.startsWith("/") ? "" : "/"}${href}`;

    const tagMatches = [
      ...box.matchAll(/<a[^>]*class="btnHover"[^>]*>([\s\S]*?)<\/a>/gi),
    ];
    const tags = tagMatches
      .map((m) => sanitizeExternalText(m[1], 50))
      .filter(Boolean);

    items.push({
      title,
      url: fullUrl,
      date: parseMeaDate(dateMatch ? sanitizeExternalText(dateMatch[1], 40) : ""),
      tags,
      kind,
    });
  }

  return items;
}

/**
 * Ministry of External Affairs, Government of India (mea.gov.in).
 * robots.txt explicitly allows public access (`Disallow:`).
 * Queries MEA's official public Press Releases (publicationId=51) and
 * Speeches & Statements (publicationId=50) endpoints.
 */
export const meaIndiaProvider: SearchProvider = {
  name: "Ministry of External Affairs (India)",
  isConfigured: () => true,
  shouldRun: (c) => c.isIndianAffairs,
  async search(query, classification): Promise<RawSourceCandidate[]> {
    const rawTerm = classification.searchKeywords || query;
    // Pick focused keyword if query is a long sentence so MEA listing matches reliably
    const stripped = rawTerm
      .replace(/\b(ministry of external affairs|mea|foreign policy|foreign relations|india'?s|india|role of|latest|government|announcement)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    const keyword = stripped.length >= 3 ? stripped : "";

    const endpoints = [
      {
        kind: "Official MEA Press Release",
        url: `https://www.mea.gov.in/FrontEnd/FetchPublicationListingData?publicationId=51&KeywordName=${encodeURIComponent(
          keyword
        )}&page=1&PageSize=4&PLngId=1`,
      },
      {
        kind: "Official MEA Speech / Statement",
        url: `https://www.mea.gov.in/FrontEnd/FetchPublicationListingData?publicationId=50&KeywordName=${encodeURIComponent(
          keyword
        )}&page=1&PageSize=3&PLngId=1`,
      },
    ];

    const responses = await Promise.allSettled(
      endpoints.map(async (ep) => {
        const res = await fetchWithTimeout(ep.url, {
          timeoutMs: 10000,
          retries: 1,
          headers: { Accept: "text/html, */*" },
        });
        const html = await res.text();
        return parseMeaListingHtml(html, ep.kind);
      })
    );

    let items: MeaListingItem[] = [];
    for (const r of responses) {
      if (r.status === "fulfilled") {
        items.push(...r.value);
      }
    }

    // If specific keyword filter returned 0 hits, fetch latest official MEA releases
    if (items.length === 0 && keyword) {
      const fallbackRes = await fetchWithTimeout(
        "https://www.mea.gov.in/FrontEnd/FetchPublicationListingData?publicationId=51&KeywordName=&page=1&PageSize=4&PLngId=1",
        { timeoutMs: 10000, retries: 1 }
      );
      items = parseMeaListingHtml(
        await fallbackRes.text(),
        "Official MEA Press Release"
      );
    }

    const nowIso = new Date().toISOString();
    return items.slice(0, 5).map((item) => {
      const tagNote = item.tags.length > 0 ? ` Topics: ${item.tags.join(", ")}.` : "";
      const summary = `${item.kind} (Government of India, MEA)${
        item.date ? ` dated ${item.date}` : ""
      }: ${item.title}.${tagNote}`;
      return {
        title: `${item.title} — MEA India`,
        url: item.url,
        domain: "www.mea.gov.in",
        provider: "MEA India (Official)",
        snippet: sanitizeExternalText(summary, 340),
        fullExtract: sanitizeExternalText(summary, 800),
        publishedAt: item.date,
        sourceType: "government",
        retrievedAt: nowIso,
        baseAuthority: 96,
      };
    });
  },
};
