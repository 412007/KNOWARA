import { tokenizeForSearch } from "./chunker";

export interface EmbeddingResult {
  vector: number[];
  model: string;
  dim: number;
}

const LOCAL_DIM = 384;

/**
 * Domain semantic cluster anchors for local dense projection so semantically
 * related concepts (e.g., "neural network" <-> "deep learning", "constitution" <-> "fundamental rights")
 * share dense vector signal even when external embedding API keys are absent.
 */
const SEMANTIC_CLUSTERS: Record<string, string[]> = {
  ai_core: ["artificial", "intelligence", "ai", "agent", "reasoning", "cognitive", "turing", "automation"],
  ml_core: ["machine", "learning", "supervised", "unsupervised", "reinforcement", "training", "dataset", "classifier", "regression"],
  dl_core: ["neural", "network", "deep", "transformer", "attention", "backpropagation", "layer", "perceptron", "cnn", "rnn", "llm"],
  history_india: ["india", "indian", "maurya", "gupta", "mughal", "indus", "vedic", "independence", "gandhi", "ashoka", "empire", "colonial", "british"],
  history_world: ["revolution", "french", "industrial", "war", "ancient", "medieval", "renaissance", "civilization", "empire", "dynasty"],
  geography_core: ["capital", "country", "continent", "ocean", "river", "mountain", "climate", "plateau", "peninsula", "latitude", "equator"],
  politics_civics: ["constitution", "democracy", "parliament", "government", "fundamental", "right", "law", "judiciary", "policy", "diplomacy", "foreign", "election", "state"],
  science_physics: ["quantum", "physics", "energy", "relativity", "gravity", "photon", "electron", "atom", "thermodynamic", "wave", "force"],
  science_bio: ["biology", "photosynthesis", "chlorophyll", "cell", "dna", "rna", "digestive", "organ", "enzyme", "metabolism", "evolution", "protein"],
  math_core: ["mathematics", "algebra", "calculus", "theorem", "matrix", "equation", "probability", "statistics", "geometry", "prime", "integral"],
  programming_core: ["python", "javascript", "typescript", "programming", "algorithm", "function", "compiler", "database", "sql", "api", "software", "code"],
  rag_core: ["retrieval", "augmented", "generation", "rag", "embedding", "vector", "chunk", "semantic", "rerank", "citation"],
};

function fnv1aHash(str: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function normalizeL2(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(sumSq);
  if (norm === 0) return vec;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

function addSignedProjection(vec: number[], key: string, weight: number) {
  const h1 = fnv1aHash(key, 2166136261);
  const h2 = fnv1aHash(key, 3865129133);
  const idx1 = h1 % LOCAL_DIM;
  const idx2 = h2 % LOCAL_DIM;
  const sign1 = (h1 & 1) === 0 ? 1 : -1;
  const sign2 = (h2 & 1) === 0 ? 1 : -1;
  vec[idx1] += sign1 * weight;
  vec[idx2] += sign2 * (weight * 0.7);
}

export function embedLocalSemantic(text: string): EmbeddingResult {
  const vec = new Array<number>(LOCAL_DIM).fill(0);
  const tokens = tokenizeForSearch(text);

  if (tokens.length === 0) {
    return { vector: vec, model: "knowora-local-v1", dim: LOCAL_DIM };
  }

  // 1. Word unigrams (primary semantic signal)
  const counts = new Map<string, number>();
  for (const tok of tokens) {
    counts.set(tok, (counts.get(tok) || 0) + 1);
  }
  for (const [tok, count] of counts.entries()) {
    const tfWeight = 1 + Math.log(count);
    addSignedProjection(vec, `w:${tok}`, tfWeight * 1.4);

    // Subword character 4-grams for typo/morphology resilience
    if (tok.length >= 4) {
      for (let i = 0; i <= tok.length - 4; i++) {
        addSignedProjection(vec, `c4:${tok.slice(i, i + 4)}`, 0.35);
      }
    }
  }

  // 2. Adjacent word bigrams for phrase precision
  for (let i = 0; i < tokens.length - 1; i++) {
    addSignedProjection(vec, `bi:${tokens[i]}_${tokens[i + 1]}`, 1.15);
  }

  // 3. Semantic domain cluster anchors
  const tokenSet = new Set(tokens);
  for (const [clusterName, terms] of Object.entries(SEMANTIC_CLUSTERS)) {
    let overlap = 0;
    for (const term of terms) {
      if (tokenSet.has(term)) overlap++;
    }
    if (overlap > 0) {
      addSignedProjection(
        vec,
        `cluster:${clusterName}`,
        Math.min(2.2, 0.75 * Math.sqrt(overlap))
      );
    }
  }

  return {
    vector: normalizeL2(vec),
    model: "knowora-local-v1",
    dim: LOCAL_DIM,
  };
}

async function tryOpenAIEmbeddings(texts: string[]): Promise<EmbeddingResult[] | null> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key || texts.length === 0) return null;
  const model = process.env.OPENAI_EMBEDDING_MODEL?.trim() || "text-embedding-3-small";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        input: texts.map((t) => t.slice(0, 7500)),
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      data?: Array<{ embedding?: number[]; index?: number }>;
    };
    if (!Array.isArray(data.data) || data.data.length !== texts.length) {
      return null;
    }
    const sorted = [...data.data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    return sorted.map((item) => {
      const normalized = normalizeL2(item.embedding || []);
      return {
        vector: normalized,
        model: `openai:${model}`,
        dim: normalized.length,
      };
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function tryGeminiEmbeddings(texts: string[]): Promise<EmbeddingResult[] | null> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || texts.length === 0) return null;
  const model = process.env.GEMINI_EMBEDDING_MODEL?.trim() || "text-embedding-004";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:batchEmbedContents?key=${encodeURIComponent(key)}`;

    const res = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requests: texts.map((t) => ({
          model: `models/${model}`,
          content: { parts: [{ text: t.slice(0, 7500) }] },
        })),
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      embeddings?: Array<{ values?: number[] }>;
    };
    if (!Array.isArray(data.embeddings) || data.embeddings.length !== texts.length) {
      return null;
    }
    return data.embeddings.map((item) => {
      const normalized = normalizeL2(item.values || []);
      return {
        vector: normalized,
        model: `gemini:${model}`,
        dim: normalized.length,
      };
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function getActiveEmbeddingModelName(): string {
  if (process.env.OPENAI_API_KEY?.trim()) {
    return `openai:${process.env.OPENAI_EMBEDDING_MODEL?.trim() || "text-embedding-3-small"}`;
  }
  if (process.env.GEMINI_API_KEY?.trim()) {
    return `gemini:${process.env.GEMINI_EMBEDDING_MODEL?.trim() || "text-embedding-004"}`;
  }
  return "knowora-local-v1";
}

export async function embedTexts(texts: string[]): Promise<EmbeddingResult[]> {
  if (texts.length === 0) return [];
  const openAiRes = await tryOpenAIEmbeddings(texts);
  if (openAiRes) return openAiRes;

  const geminiRes = await tryGeminiEmbeddings(texts);
  if (geminiRes) return geminiRes;

  return texts.map((t) => embedLocalSemantic(t));
}

export async function embedQuery(query: string): Promise<EmbeddingResult> {
  const [res] = await embedTexts([query]);
  return res || embedLocalSemantic(query);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
  }
  return Math.max(-1, Math.min(1, dot));
}
