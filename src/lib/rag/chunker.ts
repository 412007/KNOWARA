import type { ExtractedPage } from "./parser";

export interface PreparedChunk {
  chunkIndex: number;
  pageNumber?: number;
  sectionTitle?: string;
  content: string;
  tokenCount: number;
  keywords: Record<string, number>;
}

const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "been", "being", "by", "can",
  "could", "did", "do", "does", "for", "from", "had", "has", "have", "he",
  "her", "here", "him", "his", "how", "i", "if", "in", "into", "is", "it",
  "its", "may", "me", "more", "most", "my", "no", "not", "of", "on", "one",
  "or", "other", "our", "out", "over", "she", "should", "so", "some", "such",
  "than", "that", "the", "their", "them", "then", "there", "these", "they",
  "this", "those", "to", "too", "under", "up", "us", "use", "used", "using",
  "very", "was", "we", "were", "what", "when", "where", "which", "who",
  "why", "will", "with", "would", "you", "your",
]);

/**
 * Lightweight morphological normalization so singular/plural and basic verb
 * inflections align cleanly in both BM25 keyword lookup and local embeddings.
 */
export function normalizeToken(raw: string): string {
  let w = raw.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (w.length <= 2) return w;
  if (w.endsWith("ies") && w.length > 4) {
    w = w.slice(0, -3) + "y";
  } else if (w.endsWith("ing") && w.length > 5) {
    w = w.slice(0, -3);
  } else if (w.endsWith("ed") && w.length > 4) {
    w = w.slice(0, -2);
  } else if (w.endsWith("es") && w.length > 4 && !w.endsWith("ses")) {
    w = w.slice(0, -2);
  } else if (w.endsWith("s") && w.length > 3 && !w.endsWith("ss")) {
    w = w.slice(0, -1);
  }
  return w;
}

export function tokenizeForSearch(text: string): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w))
    .map(normalizeToken)
    .filter((w) => w.length >= 2);
}

export function extractTermFrequencies(text: string): Record<string, number> {
  const tf: Record<string, number> = {};
  for (const tok of tokenizeForSearch(text)) {
    tf[tok] = (tf[tok] || 0) + 1;
  }
  return tf;
}

export function estimateTokenCount(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words * 1.3));
}

function splitLongParagraph(para: string, maxChars: number, overlapChars: number): string[] {
  if (para.length <= maxChars) return [para];

  const sentences = para
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const slices: string[] = [];
  let current = "";

  for (const sent of sentences) {
    if (sent.length > maxChars) {
      if (current) {
        slices.push(current.trim());
        current = "";
      }
      for (let i = 0; i < sent.length; i += maxChars - overlapChars) {
        const piece = sent.slice(i, i + maxChars).trim();
        if (piece.length > 20) slices.push(piece);
      }
      continue;
    }

    if ((current + " " + sent).trim().length > maxChars && current.length > 0) {
      slices.push(current.trim());
      const rawTail = current.slice(-overlapChars);
      const firstSpace = rawTail.indexOf(" ");
      const tail = (firstSpace >= 0 ? rawTail.slice(firstSpace + 1) : rawTail).trim();
      current = tail ? `${tail} ${sent}` : sent;
    } else {
      current = current ? `${current} ${sent}` : sent;
    }
  }

  if (current.trim().length > 0) {
    slices.push(current.trim());
  }
  return slices;
}

/**
 * Splits extracted pages/sections into overlapping semantic chunks while
 * preserving exact PDF page numbers and section headings.
 */
export function chunkPages(
  pages: ExtractedPage[],
  options?: { maxChars?: number; overlapChars?: number }
): PreparedChunk[] {
  const maxChars = options?.maxChars ?? 980;
  const overlapChars = options?.overlapChars ?? 160;
  const chunks: PreparedChunk[] = [];
  let chunkIndex = 0;

  for (const page of pages) {
    const paragraphs = page.text
      .split(/\n{2,}/)
      .map((p) => p.replace(/\s+/g, " ").trim())
      .filter((p) => p.length >= 20);

    if (paragraphs.length === 0) {
      const compact = page.text.replace(/\s+/g, " ").trim();
      if (compact.length >= 20) paragraphs.push(compact);
    }

    let buffer = "";
    const flushBuffer = () => {
      const trimmed = buffer.trim();
      if (trimmed.length < 20) return;
      chunks.push({
        chunkIndex: chunkIndex++,
        pageNumber: page.pageNumber,
        sectionTitle: page.sectionTitle,
        content: trimmed,
        tokenCount: estimateTokenCount(trimmed),
        keywords: extractTermFrequencies(
          `${page.sectionTitle || ""} ${trimmed}`
        ),
      });
    };

    for (const para of paragraphs) {
      const pieces = splitLongParagraph(para, maxChars, overlapChars);
      for (const piece of pieces) {
        if ((buffer + "\n\n" + piece).trim().length > maxChars && buffer.length > 0) {
          flushBuffer();
          const rawTail = buffer.slice(-overlapChars);
          const firstSpace = rawTail.indexOf(" ");
          const tail = (firstSpace >= 0 ? rawTail.slice(firstSpace + 1) : rawTail).trim();
          buffer = tail ? `${tail} ${piece}` : piece;
        } else {
          buffer = buffer ? `${buffer}\n\n${piece}` : piece;
        }
      }
    }

    flushBuffer();
  }

  return chunks;
}
