import type { ClassificationResult } from "./classifier";
import type { ConflictNote, SourceItem } from "../types";
import type { RawSourceCandidate } from "./providers/types";

function canonicalizeUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.hash = "";
    const dropParams = ["utm_source", "utm_medium", "utm_campaign", "ref"];
    if (dropParams.some((p) => parsed.searchParams.has(p))) {
      for (const p of dropParams) parsed.searchParams.delete(p);
    }
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return rawUrl.trim();
  }
}

function textTokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 3)
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function scoreCandidate(
  c: RawSourceCandidate,
  classification: ClassificationResult
): number {
  let score = c.baseAuthority;

  // Relevance boost if query keywords appear in title or snippet
  const keywords = classification.searchKeywords
    .toLowerCase()
    .split(/\s+/)
    .filter((k) => k.length >= 3);
  const titleLower = c.title.toLowerCase();
  const snippetLower = (c.fullExtract || c.snippet).toLowerCase();

  let titleHits = 0;
  let bodyHits = 0;
  for (const kw of keywords) {
    if (titleLower.includes(kw)) titleHits++;
    if (snippetLower.includes(kw)) bodyHits++;
  }
  score += Math.min(10, titleHits * 4);
  score += Math.min(6, bodyHits * 2);

  // Recency & news boost for current affairs & sports
  if (classification.isCurrentAffairs && (c.sourceType === "news" || c.sourceType === "government")) {
    score += 10;
  }
  if ((classification.isCurrentAffairs || classification.isSports) && c.publishedAt) {
    const year = parseInt(c.publishedAt.slice(0, 4), 10);
    if (!Number.isNaN(year)) {
      if (year >= 2025) score += 10;
      else if (year >= 2023) score += 4;
      else if (year < 2018) score -= 8;
    }
  }

  // Health queries prioritize medical/NIH sources
  if (classification.isHealth && c.sourceType === "medical") {
    score += 8;
  }

  // Indian foreign policy & official government queries prioritize official government statements (MEA)
  if (classification.isIndianAffairs && c.sourceType === "government") {
    score += 8;
  }

  // Penalize metadata-only academic/book stubs lacking substantive abstracts
  if (
    /^(Peer-reviewed\/academic work|Published work in|Indexed medical literature)/i.test(
      c.snippet
    ) &&
    (!c.fullExtract || c.fullExtract.length < 260)
  ) {
    score -= 14;
  }

  return Math.max(10, Math.min(99, Math.round(score)));
}

export function aggregateAndCompareSources(
  rawCandidates: RawSourceCandidate[],
  classification: ClassificationResult,
  maxSources = 10
): { sources: SourceItem[]; conflicts: ConflictNote[] } {
  const seenUrls = new Set<string>();
  const scored: Array<RawSourceCandidate & { score: number }> = [];

  for (const candidate of rawCandidates) {
    const canon = canonicalizeUrl(candidate.url);
    if (!canon || seenUrls.has(canon)) continue;
    seenUrls.add(canon);
    scored.push({
      ...candidate,
      url: canon,
      score: scoreCandidate(candidate, classification),
    });
  }

  // Sort by credibility & relevance descending
  scored.sort((a, b) => b.score - a.score);

  // Deduplicate near-identical content snippets while preserving provider diversity
  const selected: Array<RawSourceCandidate & { score: number }> = [];
  const tokenSets: Set<string>[] = [];

  for (const item of scored) {
    const itemTokens = textTokens(`${item.title} ${item.snippet}`);
    const isDuplicate = tokenSets.some(
      (existing) => jaccardSimilarity(existing, itemTokens) > 0.78
    );
    if (isDuplicate) continue;
    selected.push(item);
    tokenSets.push(itemTokens);
    if (selected.length >= maxSources) break;
  }

  const sources: SourceItem[] = selected.map((item, idx) => ({
    id: idx + 1,
    title: item.title,
    url: item.url,
    domain: item.domain,
    provider: item.provider,
    snippet: item.snippet,
    fullExtract: item.fullExtract,
    publishedAt: item.publishedAt,
    credibilityScore: item.score,
    sourceType: item.sourceType,
    retrievedAt: item.retrievedAt,
  }));

  const conflicts = detectConflicts(sources, classification);
  return { sources, conflicts };
}

function detectConflicts(
  sources: SourceItem[],
  classification: ClassificationResult
): ConflictNote[] {
  const conflicts: ConflictNote[] = [];
  if (sources.length < 2) return conflicts;

  // Check for differing historical years / dates mentioned in extracts for the same topic
  const yearMap = new Map<string, number[]>();
  for (const src of sources) {
    const text = src.fullExtract || src.snippet;
    const years = text.match(/\b(1[0-9]{3}|20[0-2][0-9])\b/g) ?? [];
    for (const y of new Set(years)) {
      const list = yearMap.get(y) ?? [];
      list.push(src.id);
      yearMap.set(y, list);
    }
  }

  // Check for explicit scholarly debate / dispute markers in retrieved text
  const debateSources = sources
    .filter((s) =>
      /\b(disputed|debate|debated|controvers|various versions|differing|scholar|traditional|uncertain|approx|circa|or)\b/i.test(
        s.fullExtract || s.snippet
      )
    )
    .map((s) => s.id);

  if (debateSources.length > 0) {
    if (classification.isMythology) {
      conflicts.push({
        topic: "Traditional Narratives vs. Historical Dating",
        description:
          "Retrieved sources note variations across epic traditions (e.g., Valmiki, regional retellings, oral folklore) and distinct scholarly estimates regarding historical/literary dating.",
        sourcesInvolved: debateSources.slice(0, 4),
      });
    } else {
      conflicts.push({
        topic: "Differing Perspectives or Scope Across Sources",
        description:
          "Consulted references highlight nuances, ongoing scholarly debate, or differing time frames across disciplinary perspectives.",
        sourcesInvolved: debateSources.slice(0, 4),
      });
    }
  }

  // Check for outdated vs recent publication dates on time-sensitive queries
  const dated = sources.filter((s) => s.publishedAt && /^\d{4}/.test(s.publishedAt));
  if (classification.isCurrentAffairs && dated.length >= 2) {
    const years = dated.map((s) => parseInt(s.publishedAt!.slice(0, 4), 10));
    const minY = Math.min(...years);
    const maxY = Math.max(...years);
    if (maxY - minY >= 2) {
      conflicts.push({
        topic: "Publication Date Spread",
        description: `Retrieved sources span from ${minY} to ${maxY}. Newer sources (${maxY}) should be prioritized for current developments.`,
        sourcesInvolved: dated.map((s) => s.id).slice(0, 4),
      });
    }
  }

  return conflicts;
}
