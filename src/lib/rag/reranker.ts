import { tokenizeForSearch } from "./chunker";
import { cosineSimilarity, embedLocalSemantic } from "./embeddings";
import type { QueryUnderstanding } from "./queryUnderstanding";
import type { RetrievedRagChunk } from "./vectorStore";

function jaccardTokens(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let hits = 0;
  for (const t of a) {
    if (b.has(t)) hits++;
  }
  const union = a.size + b.size - hits;
  return union === 0 ? 0 : hits / union;
}

/**
 * Multi-signal cross-encoder-style reranker + Maximal Marginal Relevance (MMR)
 * selector. Removes unrelated papers/chunks and prioritizes directly relevant,
 * high-authority, non-redundant evidence chunks.
 */
export function rerankChunks(params: {
  candidates: RetrievedRagChunk[];
  understanding: QueryUnderstanding;
  topK?: number;
  selectedDocumentIds?: string[];
}): RetrievedRagChunk[] {
  const { candidates, understanding, topK = 10, selectedDocumentIds } = params;
  if (candidates.length === 0) return [];

  const qVec = embedLocalSemantic(
    `${understanding.originalQuery} ${understanding.normalizedQuery}`
  ).vector;
  const coreTerms = understanding.coreTerms;
  const pinnedSet = new Set(selectedDocumentIds || []);

  const scored: Array<RetrievedRagChunk & { _toks: Set<string> }> = [];

  for (const chunk of candidates) {
    const titleLower = chunk.title.toLowerCase();
    const contentLower = chunk.content.toLowerCase();
    const fullLower = `${titleLower} ${chunk.sectionTitle || ""} ${contentLower}`;

    // Skip thin metadata stubs with no real evidence body
    if (
      /^(Peer-reviewed\/academic work|Published work in|Indexed medical literature)/i.test(
        chunk.content
      ) &&
      chunk.content.length < 240
    ) {
      continue;
    }

    const toks = new Set(tokenizeForSearch(fullLower));
    let matchedTerms = 0;
    let titleMatches = 0;
    for (const term of coreTerms) {
      if (toks.has(term) || contentLower.includes(term)) matchedTerms++;
      if (titleLower.includes(term)) titleMatches++;
    }

    const termCoverage =
      coreTerms.length > 0 ? matchedTerms / coreTerms.length : 0.5;
    const titleFocus =
      coreTerms.length > 0 ? titleMatches / Math.max(1, Math.min(3, coreTerms.length)) : 0;

    let phraseBoost = 0;
    for (const phrase of understanding.keyPhrases) {
      if (phrase.length >= 4) {
        if (titleLower.includes(phrase)) phraseBoost += 0.22;
        if (contentLower.includes(phrase)) phraseBoost += 0.16;
      }
    }

    const chunkLocalVec = embedLocalSemantic(
      `${chunk.title} ${chunk.content}`
    ).vector;
    const localCos = Math.max(0, cosineSimilarity(qVec, chunkLocalVec));

    // Reject completely off-topic chunks (even inside pinned docs unless asking for an overview/summary)
    const isPinned =
      pinnedSet.has(chunk.documentId) ||
      (understanding.preferUploadedDocs && chunk.scope === "private");
    const isDocSummaryIntent =
      /\b(summar[a-z]*|overview|main\s+points|what\s+is\s+this\s+(doc|document|file|pdf)\s+about)\b/i.test(
        understanding.originalQuery
      );

    if (
      isPinned &&
      !isDocSummaryIntent &&
      coreTerms.length > 0 &&
      matchedTerms === 0 &&
      phraseBoost === 0 &&
      localCos < 0.2
    ) {
      continue;
    }

    if (!isPinned && coreTerms.length > 0 && termCoverage === 0 && localCos < 0.22) {
      continue;
    }
    if (
      !isPinned &&
      coreTerms.length >= 2 &&
      termCoverage < 0.22 &&
      chunk.hybridScore < 0.26 &&
      titleMatches === 0
    ) {
      continue;
    }

    let authorityBonus = ((chunk.credibilityScore ?? 75) / 100) * 0.15;
    const isDefinitional = /^(what|who|how|explain|define)\b/i.test(
      understanding.originalQuery
    );
    if (chunk.sourceType === "encyclopedia" && chunk.content.length >= 200) {
      authorityBonus += isDefinitional ? 0.28 : 0.16;
    }
    if (chunk.chunkId.endsWith(":0")) {
      authorityBonus += 0.08;
    }
    if (chunk.scope === "private") {
      authorityBonus += understanding.preferUploadedDocs ? 0.28 : 0.14;
    }
    if (isPinned) authorityBonus += 0.22;

    // Penalize disambiguation stubs, raw Wikidata ID stubs, and narrow eBook/journal blurbs
    if (/\bmay refer to:/i.test(chunk.content) || /\(disambiguation\)/i.test(chunk.title)) {
      authorityBonus -= 0.45;
    }
    if (/^Structured knowledge graph entity Q\d+/i.test(chunk.content)) {
      authorityBonus -= 0.35;
    }
    if (/^(On Defining|Source:\s*(Routledge|Oxford|Cambridge|Electronic|Journal|USENIX)|The Oxford Handbook|.*Wins Nobel Prize)/i.test(chunk.content) && isDefinitional) {
      authorityBonus -= 0.18;
    }

    if (
      understanding.classification.isCurrentAffairs &&
      chunk.publishedAt
    ) {
      const year = parseInt(chunk.publishedAt.slice(0, 4), 10);
      if (!Number.isNaN(year) && year >= 2025) authorityBonus += 0.1;
    }

    const rerankScore =
      0.34 * chunk.hybridScore +
      0.24 * localCos +
      0.22 * termCoverage +
      0.12 * titleFocus +
      Math.min(0.25, phraseBoost) +
      authorityBonus;

    scored.push({
      ...chunk,
      rerankScore: Number(Math.min(0.999, rerankScore).toFixed(4)),
      _toks: toks,
    });
  }

  scored.sort((a, b) => b.rerankScore - a.rerankScore);

  // Maximal Marginal Relevance (MMR) pruning for diversity without near-duplicates
  const selected: RetrievedRagChunk[] = [];
  const selectedTokens: Set<string>[] = [];

  const pool = [...scored];
  while (selected.length < topK && pool.length > 0) {
    let bestIdx = 0;
    let bestMmr = -Infinity;

    for (let i = 0; i < pool.length; i++) {
      const cand = pool[i];
      let maxSim = 0;
      for (const sTok of selectedTokens) {
        const sim = jaccardTokens(cand._toks, sTok);
        if (sim > maxSim) maxSim = sim;
      }
      // Drop near-duplicate paragraphs from same or mirrored source
      if (maxSim > 0.78) continue;

      const mmr = 0.78 * cand.rerankScore - 0.22 * maxSim;
      if (mmr > bestMmr) {
        bestMmr = mmr;
        bestIdx = i;
      }
    }

    const chosen = pool.splice(bestIdx, 1)[0];
    if (!chosen) break;

    const tooSimilar = selectedTokens.some(
      (sTok) => jaccardTokens(chosen._toks, sTok) > 0.78
    );
    if (tooSimilar) continue;

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { _toks, ...cleanChunk } = chosen;
    selected.push(cleanChunk);
    selectedTokens.push(chosen._toks);
  }

  return selected;
}
