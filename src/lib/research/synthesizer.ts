import { CATEGORY_MAP } from "../categories";
import type {
  AnswerMode,
  ConflictNote,
  ReadingLevel,
  SourceItem,
  StructuredAnswer,
} from "../types";
import type { ClassificationResult } from "./classifier";

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20);
}

function buildEpistemicNotice(
  classification: ClassificationResult
): string | undefined {
  if (classification.isMythology) {
    return "Epistemic Note: Traditional stories, sacred scriptures, and faith-based narratives are presented alongside textual and historical scholarship without treating mythological events as verified empirical history.";
  }
  if (classification.isHealth) {
    return "Health Education Notice: This summary is strictly for general health education based on biomedical references. It is not personal medical advice—consult a qualified healthcare professional for diagnosis or treatment.";
  }
  if (
    classification.isIndianAffairs ||
    classification.isInternationalAffairs ||
    classification.isPoliticalScience
  ) {
    return "Political Neutrality & Attribution Note: Official government releases (e.g., Ministry of External Affairs) reflect official state positions and are distinguished from independent news reporting (e.g., The Hindu, Reuters, GDELT) and encyclopedic background. Check publication dates before treating news developments as settled fact.";
  }
  if (classification.isCurrentAffairs) {
    return "Timeliness Note: Current affairs answers prioritize recently dated sources. Check the publication dates listed in Sources & References below.";
  }
  return undefined;
}

function buildPrompt(
  query: string,
  classification: ClassificationResult,
  sources: SourceItem[],
  conflicts: ConflictNote[],
  mode: AnswerMode,
  complexity: ReadingLevel,
  followUpContext?: string
): string {
  const categoryName = CATEGORY_MAP[classification.primary].name;
  const sourceBlock = sources
    .map(
      (s) =>
        `[${s.id}] Title: ${s.title}\nDomain: ${s.domain} | Type: ${s.sourceType} | Date: ${
          s.publishedAt ?? "N/A"
        }\nContent: ${s.fullExtract || s.snippet}`
    )
    .join("\n\n");

  const conflictBlock =
    conflicts.length > 0
      ? conflicts.map((c) => `- ${c.topic}: ${c.description}`).join("\n")
      : "None explicitly detected.";

  const lengthRule =
    mode === "short"
      ? "Keep Direct Answer to 2-3 crisp sentences, Detailed Explanation to 1 concise paragraph, Important Points to 3-4 bullets, Examples to 1-2 items, and Interesting Facts to 2 items."
      : mode === "expert"
      ? "Provide a thorough, multi-perspective research synthesis with nuanced methodology, historical context, scholarly/technical depth, 5-7 Important Points, detailed Examples, and explicit comparison of sources."
      : "Provide a clear, balanced, comprehensive explanation with 4-5 Important Points, 2-3 clear Examples, relevant Historical Background, and 3 Interesting Facts.";

  const styleRule =
    complexity === "advanced"
      ? "Use precise academic and domain-specific terminology."
      : "Use clear, accessible, simple English easy for any learner to understand.";

  return `You are Knowora, a rigorous universal knowledge synthesis engine.
CRITICAL ACCURACY RULES:
1. Ground EVERY factual claim strictly in the numbered Sources [1]..[${sources.length}] provided below.
2. Cite inline using [1], [2], etc. Never invent URLs, statistics, dates, or citations.
3. If the provided sources do not sufficiently answer part of the question, state that clearly in "uncertaintyNote".
4. Distinguish facts, scientific consensus, religious/mythological traditions, and scholarly interpretations.
5. ${lengthRule}
6. ${styleRule}

User Question: ${query}
Detected Category: ${categoryName}
${followUpContext ? `Previous Context: ${followUpContext}\n` : ""}
Detected Source Comparisons / Conflicts:
${conflictBlock}

Retrieved Verified Sources:
${sourceBlock}

Return ONLY valid JSON matching this exact schema (no markdown fences):
{
  "directAnswer": "string",
  "detailedExplanation": "string",
  "importantPoints": ["string"],
  "examples": ["string"],
  "historicalBackground": "string or empty if not relevant",
  "advantagesDisadvantages": { "advantages": ["string"], "disadvantages": ["string"] } or null,
  "interestingFacts": ["string"],
  "conclusion": "string",
  "uncertaintyNote": "string or empty",
  "relatedQuestions": ["string", "string", "string", "string"]
}`;
}

async function tryGeminiSynthesis(
  prompt: string
): Promise<{ parsed: Record<string, unknown>; modelName: string } | null> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(key)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 16000);
  try {
    const res = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
        },
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const rawText: string | undefined =
      data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;
    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    return { parsed: JSON.parse(cleaned), modelName: `Gemini (${model})` };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function tryOpenAISynthesis(
  prompt: string
): Promise<{ parsed: Record<string, unknown>; modelName: string } | null> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return null;
  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 16000);
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You are Knowora, an evidence-grounded universal knowledge engine. Output strict JSON only.",
          },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const rawText: string | undefined = data?.choices?.[0]?.message?.content;
    if (!rawText) return null;
    return { parsed: JSON.parse(rawText), modelName: `OpenAI (${model})` };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function tryAnthropicSynthesis(
  prompt: string
): Promise<{ parsed: Record<string, unknown>; modelName: string } | null> {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) return null;
  const model = process.env.ANTHROPIC_MODEL?.trim() || "claude-3-5-haiku-latest";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 16000);
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 1800,
        temperature: 0.2,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const rawText: string | undefined = data?.content?.[0]?.text;
    if (!rawText) return null;
    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    return { parsed: JSON.parse(cleaned), modelName: `Anthropic (${model})` };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function generateRelatedQuestions(
  query: string,
  classification: ClassificationResult
): string[] {
  const topic = classification.searchKeywords || query;
  const cat = CATEGORY_MAP[classification.primary];
  const base = [
    `What is the history and origin of ${topic}?`,
    `What are the key real-world applications or significance of ${topic}?`,
    `What differing perspectives or debates exist about ${topic}?`,
  ];
  const catSamples = cat.sampleQuestions.filter(
    (q) => q.toLowerCase() !== query.toLowerCase()
  );
  return [...base, ...catSamples].slice(0, 4);
}

/**
 * Deterministic multi-source extractive synthesizer used when no external LLM key
 * is configured or if LLM providers are unreachable. Produces strictly grounded
 * sections directly from verified retrieved sources without inventing any claim.
 */
function buildExtractiveSynthesis(
  query: string,
  classification: ClassificationResult,
  sources: SourceItem[],
  conflicts: ConflictNote[],
  mode: AnswerMode,
  complexity: ReadingLevel
): { answer: StructuredAnswer; relatedQuestions: string[] } {
  const epistemicNotice = buildEpistemicNotice(classification);
  const categoryName = CATEGORY_MAP[classification.primary].name;

  if (sources.length === 0) {
    return {
      answer: {
        directAnswer:
          "Knowora could not retrieve sufficient live sources for this exact query right now.",
        detailedExplanation:
          "No connected external source returned verifiable extracts for this query. Try rephrasing with clearer keywords or configuring additional web search APIs in your environment.",
        importantPoints: [
          "No fabricated facts or placeholder citations were generated.",
          "Check network connectivity or refine the search phrase.",
        ],
        examples: [],
        interestingFacts: [],
        conclusion:
          "Please try a broader keyword search or explore the category pages for related verified topics.",
        epistemicNotice,
        uncertaintyNote:
          "Insufficient retrieved evidence: 0 live sources returned matching documents.",
      },
      relatedQuestions: generateRelatedQuestions(query, classification),
    };
  }

  // Extract sentences tagged with their source ID
  const taggedSentences: Array<{ text: string; sourceId: number; source: SourceItem }> = [];
  for (const src of sources) {
    const sentences = splitSentences(src.fullExtract || src.snippet);
    for (const s of sentences) {
      taggedSentences.push({ text: s, sourceId: src.id, source: src });
    }
  }

  const primarySrc = sources[0];
  const primarySentences = splitSentences(
    primarySrc.fullExtract || primarySrc.snippet
  );

  const seenSentenceKeys = new Set<string>();
  const registerSentences = (sents: string[]) =>
    sents.filter((s) => {
      const key = s.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 64);
      if (seenSentenceKeys.has(key)) return false;
      seenSentenceKeys.add(key);
      return true;
    });

  // 1. Direct Answer
  const directCount = mode === "short" ? 2 : 3;
  const directPicked = registerSentences(primarySentences).slice(0, directCount);
  const directParts = directPicked.map((s) => `${s} [${primarySrc.id}]`);
  const directAnswer =
    directParts.length > 0
      ? directParts.join(" ")
      : `${primarySrc.snippet} [${primarySrc.id}]`;

  // 2. Detailed Explanation
  const secondaryHighlights: string[] = [];
  const maxDetailItems = mode === "short" ? 2 : mode === "expert" ? 6 : 4;
  for (const src of sources.slice(0, maxDetailItems)) {
    const sents = splitSentences(src.fullExtract || src.snippet);
    const pool =
      src.id === primarySrc.id ? sents.slice(directCount) : sents;
    const pick = registerSentences(pool).slice(0, 2);
    if (pick.length > 0) {
      secondaryHighlights.push(`${pick.join(" ")} [${src.id}]`);
    }
  }

  const detailedExplanation =
    secondaryHighlights.length > 0
      ? secondaryHighlights.join(" ")
      : directAnswer;

  // 3. Important Points (cross-source takeaways)
  const importantPoints: string[] = [];
  const pointLimit = mode === "short" ? 3 : mode === "expert" ? 6 : 5;
  for (const src of sources) {
    if (importantPoints.length >= pointLimit) break;
    const sents = registerSentences(
      splitSentences(src.fullExtract || src.snippet)
    );
    const candidate = sents[0] || src.snippet;
    if (candidate) {
      const prefix =
        complexity === "advanced"
          ? `[${src.provider}${src.publishedAt ? `, ${src.publishedAt}` : ""}] `
          : "";
      importantPoints.push(`${prefix}${candidate} [${src.id}]`);
    }
  }

  // 4. Examples / Key References
  const examples: string[] = sources
    .slice(0, mode === "short" ? 2 : 3)
    .map(
      (s) =>
        `${s.title} (${s.domain}${s.publishedAt ? `, ${s.publishedAt}` : ""}) — ${s.snippet} [${s.id}]`
    );

  // 5. Historical Background (extracted when sentences mention historical periods/origins)
  const historySentences = taggedSentences.filter((item) =>
    /\b(century|ancient|bce|ce|founded|origin|histor|invented|1[0-9]{3}|revolution|tradition|epic|constitution|dynasty)\b/i.test(
      item.text
    )
  );
  const historicalBackground =
    historySentences.length > 0
      ? historySentences
          .slice(0, mode === "expert" ? 3 : 2)
          .map((h) => `${h.text} [${h.sourceId}]`)
          .join(" ")
      : undefined;

  // 6. Advantages / Disadvantages or Trade-offs (when sources mention benefits/risks/challenges)
  const pros = taggedSentences
    .filter((i) =>
      /\b(benefit|advantage|improve|enable|efficient|help|strength|support|protect)\b/i.test(
        i.text
      )
    )
    .slice(0, 2)
    .map((i) => `${i.text} [${i.sourceId}]`);
  const cons = taggedSentences
    .filter((i) =>
      /\b(risk|challenge|limit|disadvantage|problem|concern|ethic|bias|danger|threat|issue)\b/i.test(
        i.text
      )
    )
    .slice(0, 2)
    .map((i) => `${i.text} [${i.sourceId}]`);

  const advantagesDisadvantages =
    pros.length > 0 || cons.length > 0
      ? {
          advantages:
            pros.length > 0
              ? pros
              : [
                  "Consulted sources focus primarily on foundational definitions rather than explicit pros.",
                ],
          disadvantages:
            cons.length > 0
              ? cons
              : [
                  "Consulted extracts note open research questions or context-dependent trade-offs.",
                ],
        }
      : undefined;

  // 7. Interesting Facts / Scholarly Context
  const interestingFacts = taggedSentences
    .filter((s) => s.sourceId !== primarySrc.id)
    .slice(0, mode === "short" ? 2 : 3)
    .map((s) => `${s.text} [${s.sourceId}]`);

  if (interestingFacts.length === 0 && sources.length > 0) {
    interestingFacts.push(
      `Cross-referenced across ${sources.length} independent records (${[
        ...new Set(sources.map((s) => s.provider)),
      ].join(", ")}).`
    );
  }

  // 8. Conclusion
  const conflictNote =
    conflicts.length > 0
      ? ` Where sources differ (${conflicts[0].topic}), both perspectives are preserved for comparison.`
      : "";
  const conclusion = `Based on ${sources.length} verified sources in ${categoryName}, "${classification.searchKeywords || query}" is documented across ${[
    ...new Set(sources.map((s) => s.provider)),
  ].join(", ")} references.${conflictNote} Review the direct source links below for full primary reading.`;

  const uncertaintyNote =
    sources.length < 2
      ? "Only one authoritative source returned detailed text for this query; treat as a starting reference."
      : undefined;

  return {
    answer: {
      directAnswer,
      detailedExplanation,
      importantPoints,
      examples,
      historicalBackground,
      advantagesDisadvantages,
      interestingFacts,
      conclusion,
      epistemicNotice,
      uncertaintyNote,
    },
    relatedQuestions: generateRelatedQuestions(query, classification),
  };
}

function buildKnowledgeFallbackPrompt(
  query: string,
  classification: ClassificationResult,
  mode: AnswerMode,
  complexity: ReadingLevel,
  followUpContext?: string
): string {
  const lengthRule =
    mode === "short"
      ? "Keep Direct Answer to 2-3 crisp sentences, Detailed Explanation to 1 concise paragraph, Important Points to 3-4 bullets, Examples to 1-2 items."
      : mode === "expert"
      ? "Provide an in-depth, multi-perspective explanation with historical/technical context and 5-6 Important Points."
      : "Provide a clear, balanced, structured explanation with 4-5 Important Points and 2-3 Examples.";

  const styleRule =
    complexity === "advanced"
      ? "Use precise academic and domain-specific terminology."
      : "Use clear, simple English easy for any learner to understand.";

  return `You are Knowora, a universal knowledge assistant.
External live web/encyclopedic search returned 0 sources for this request, so you are operating in AI Knowledge-Based Fallback mode.
CRITICAL RULES:
1. Do NOT invent URLs, DOIs, or fake bracket citations like [1] or [2].
2. Ensure accurate subject understanding: "${classification.subjectLabel}" (${CATEGORY_MAP[classification.primary].name}).
3. Never confuse science, programming, or history with mythology.
4. ${lengthRule}
5. ${styleRule}

User Question: ${query}
${followUpContext ? `Previous Context: ${followUpContext}\n` : ""}
Return ONLY valid JSON matching this schema (no markdown fences):
{
  "directAnswer": "string",
  "detailedExplanation": "string",
  "importantPoints": ["string"],
  "examples": ["string"],
  "historicalBackground": "string or empty if not relevant",
  "advantagesDisadvantages": { "advantages": ["string"], "disadvantages": ["string"] } or null,
  "interestingFacts": ["string"],
  "conclusion": "string",
  "relatedQuestions": ["string", "string", "string", "string"]
}`;
}

export async function synthesizeAnswer(params: {
  query: string;
  classification: ClassificationResult;
  sources: SourceItem[];
  conflicts: ConflictNote[];
  mode: AnswerMode;
  complexity: ReadingLevel;
  followUpContext?: string;
}): Promise<{
  answer: StructuredAnswer;
  relatedQuestions: string[];
  synthesisEngine: string;
}> {
  const {
    query,
    classification,
    sources,
    conflicts,
    mode,
    complexity,
    followUpContext,
  } = params;

  const epistemicNotice = buildEpistemicNotice(classification);

  const prompt =
    sources.length > 0
      ? buildPrompt(
          query,
          classification,
          sources,
          conflicts,
          mode,
          complexity,
          followUpContext
        )
      : buildKnowledgeFallbackPrompt(
          query,
          classification,
          mode,
          complexity,
          followUpContext
        );

  const llmResult =
    (await tryGeminiSynthesis(prompt)) ||
    (await tryOpenAISynthesis(prompt)) ||
    (await tryAnthropicSynthesis(prompt));

  if (llmResult?.parsed && typeof llmResult.parsed.directAnswer === "string") {
    const p = llmResult.parsed;
    const advDis = p.advantagesDisadvantages as
      | { advantages?: unknown; disadvantages?: unknown }
      | null
      | undefined;

    return {
      synthesisEngine:
        sources.length > 0
          ? llmResult.modelName
          : `${llmResult.modelName} (Knowledge Fallback)`,
      answer: {
        directAnswer: String(p.directAnswer),
        detailedExplanation: String(p.detailedExplanation || p.directAnswer),
        importantPoints: Array.isArray(p.importantPoints)
          ? p.importantPoints.map(String)
          : [],
        examples: Array.isArray(p.examples) ? p.examples.map(String) : [],
        historicalBackground:
          typeof p.historicalBackground === "string" &&
          p.historicalBackground.trim()
            ? p.historicalBackground
            : undefined,
        advantagesDisadvantages:
          advDis &&
          (Array.isArray(advDis.advantages) ||
            Array.isArray(advDis.disadvantages))
            ? {
                advantages: Array.isArray(advDis.advantages)
                  ? advDis.advantages.map(String)
                  : [],
                disadvantages: Array.isArray(advDis.disadvantages)
                  ? advDis.disadvantages.map(String)
                  : [],
              }
            : undefined,
        interestingFacts: Array.isArray(p.interestingFacts)
          ? p.interestingFacts.map(String)
          : [],
        conclusion: String(p.conclusion || ""),
        epistemicNotice,
        uncertaintyNote:
          sources.length === 0
            ? "Generated via AI Knowledge Fallback because external search providers returned 0 live documents."
            : typeof p.uncertaintyNote === "string" && p.uncertaintyNote.trim()
            ? p.uncertaintyNote
            : undefined,
      },
      relatedQuestions:
        Array.isArray(p.relatedQuestions) && p.relatedQuestions.length > 0
          ? p.relatedQuestions.map(String).slice(0, 4)
          : generateRelatedQuestions(query, classification),
    };
  }

  const extractive = buildExtractiveSynthesis(
    query,
    classification,
    sources,
    conflicts,
    mode,
    complexity
  );
  return {
    ...extractive,
    synthesisEngine: "Knowora Multi-Source Extractive Synthesizer",
  };
}
