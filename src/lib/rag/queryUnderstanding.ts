import type { AnswerMode, CategoryId } from "../types";
import { classifyQuery, type ClassificationResult } from "../research/classifier";
import { sanitizeUserQuery } from "../research/sanitizer";
import { tokenizeForSearch } from "./chunker";

export interface QueryUnderstanding {
  originalQuery: string;
  normalizedQuery: string;
  expandedQueries: string[];
  coreTerms: string[];
  keyPhrases: string[];
  classification: ClassificationResult;
  preferUploadedDocs: boolean;
  isDeepResearch: boolean;
}

const QUESTION_LEADINS = [
  /^(what|who|where|when|why|how)\s+(is|are|was|were|did|do|does|can|could)\s+(the\s+|a\s+|an\s+|meant\s+by\s+)?/i,
  /^(explain|describe|define|summarize|compare|tell\s+me\s+about|give\s+me)\s+(the\s+|a\s+|an\s+)?/i,
];

const EXTRA_ACRONYMS: Record<string, string> = {
  rag: "retrieval augmented generation",
  llm: "large language model",
  ai: "artificial intelligence",
  ml: "machine learning",
  dl: "deep learning",
  nlp: "natural language processing",
  cnn: "convolutional neural network",
  rnn: "recurrent neural network",
  sql: "structured query language",
  oop: "object oriented programming",
  api: "application programming interface",
  dna: "deoxyribonucleic acid",
  gdp: "gross domestic product",
  un: "united nations",
  mea: "ministry of external affairs india",
};

export function understandQuery(params: {
  rawQuery: string;
  hintCategory?: CategoryId;
  answerMode?: AnswerMode;
  followUpContext?: string;
  selectedDocumentIds?: string[];
}): QueryUnderstanding {
  const originalQuery = sanitizeUserQuery(params.rawQuery);
  const classification = classifyQuery(originalQuery, params.hintCategory);

  let stripped = originalQuery;
  for (const rx of QUESTION_LEADINS) {
    stripped = stripped.replace(rx, "");
  }
  stripped = stripped.replace(/[?!.]+$/g, "").trim();

  const words = originalQuery
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const expandedParts: string[] = [];
  for (const w of words) {
    if (EXTRA_ACRONYMS[w]) {
      expandedParts.push(EXTRA_ACRONYMS[w]);
    }
  }

  const normalizedQuery =
    expandedParts.length > 0 && stripped.length <= 14
      ? `${classification.searchKeywords} ${expandedParts.join(" ")}`.trim()
      : classification.searchKeywords || stripped || originalQuery;

  const coreTerms = Array.from(
    new Set([
      ...tokenizeForSearch(originalQuery),
      ...tokenizeForSearch(normalizedQuery),
    ])
  );

  const keyPhrases: string[] = [];
  if (stripped.length >= 3) {
    keyPhrases.push(stripped.toLowerCase());
  }
  if (classification.searchKeywords.length >= 3) {
    keyPhrases.push(classification.searchKeywords.toLowerCase());
  }

  const isDeepResearch = params.answerMode === "expert";
  const expandedQueries: string[] = [normalizedQuery];

  if (params.followUpContext?.trim()) {
    const cleanCtx = sanitizeUserQuery(params.followUpContext);
    expandedQueries.push(`${cleanCtx} ${stripped || originalQuery}`.trim());
  }

  if (isDeepResearch) {
    const topic = stripped || classification.searchKeywords;
    expandedQueries.push(`${topic} mechanism principles architecture`);
    expandedQueries.push(`${topic} historical origin applications limitations`);
  }

  const preferUploadedDocs = Boolean(
    (params.selectedDocumentIds && params.selectedDocumentIds.length > 0) ||
      /\b(uploaded\s+doc|my\s+doc|my\s+pdf|my\s+file|in\s+the\s+document|this\s+document|uploaded\s+paper|uploaded\s+notes)\b/i.test(
        originalQuery
      )
  );

  return {
    originalQuery,
    normalizedQuery,
    expandedQueries: Array.from(new Set(expandedQueries)),
    coreTerms,
    keyPhrases: Array.from(new Set(keyPhrases)),
    classification,
    preferUploadedDocs,
    isDeepResearch,
  };
}
