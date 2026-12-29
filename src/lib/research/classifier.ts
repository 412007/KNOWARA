import { CATEGORY_MAP } from "../categories";
import type { CategoryId } from "../types";

export interface ClassificationResult {
  primary: CategoryId;
  secondary: CategoryId[];
  subjectLabel: string;
  searchKeywords: string;
  isCurrentAffairs: boolean;
  isIndianAffairs: boolean;
  isInternationalAffairs: boolean;
  isPoliticalScience: boolean;
  isMythology: boolean;
  isHealth: boolean;
  isGeography: boolean;
  isScienceOrAcademic: boolean;
  isSports: boolean;
}

const ACRONYM_EXPANSIONS: Array<{ pattern: RegExp; expansion: string }> = [
  { pattern: /^ai$/i, expansion: "Artificial intelligence" },
  { pattern: /^ml$/i, expansion: "Machine learning" },
  { pattern: /^dl$/i, expansion: "Deep learning" },
  { pattern: /^nlp$/i, expansion: "Natural language processing" },
  { pattern: /^llm$/i, expansion: "Large language model" },
  { pattern: /^dna$/i, expansion: "DNA Deoxyribonucleic acid" },
  { pattern: /^rna$/i, expansion: "RNA Ribonucleic acid" },
  { pattern: /^cpu$/i, expansion: "Central processing unit" },
  { pattern: /^gpu$/i, expansion: "Graphics processing unit" },
  { pattern: /^api$/i, expansion: "Application programming interface" },
  { pattern: /^python$/i, expansion: "Python (programming language)" },
  { pattern: /^mea$/i, expansion: "Ministry of External Affairs (India)" },
  { pattern: /^gdelt(\s+project)?$/i, expansion: "GDELT Project" },
];

const CATEGORY_PATTERNS: Array<{
  id: CategoryId;
  weight: number;
  patterns: RegExp[];
}> = [
  {
    id: "science-tech",
    weight: 10,
    patterns: [
      /\b(artificial intelligence|ai|quantum computing|quantum computer|quantum mechanics|quantum physics|qubit|physics|chemistry|biology|photosynthesis|chlorophyll|climate change|global warming|greenhouse|solar system|planets|blockchain|robotics|space|nasa|isro|atom|molecule|gravity|relativity|evolution|dna|rna|computer science|algorithm|neural network|cryptography|machine learning|deep learning|gdelt)\b/i,
    ],
  },
  {
    id: "education",
    weight: 9,
    patterns: [
      /\b(python|javascript|typescript|java|c\+\+|rust|golang|programming|coding|software engineering|tutorial|interview|exam|competitive|syllabus|engineering|calculus|algebra|study|data structure|object oriented|compiler|database|sql|html|css|machine learning)\b/i,
    ],
  },
  {
    id: "mythology",
    weight: 10,
    patterns: [
      /\b(mytholog[a-z]*|myth|myths|ramayana|mahabharata|rama|krishna|shiva|vishnu|brahma|hanuman|ravana|arjuna|karna|draupadi|zeus|athena|apollo|poseidon|hades|odin|thor|loki|ra|anubis|osiris|isis|purana[a-z]*|veda[a-z]*|upanishad[a-z]*|greek\s+myth[a-z]*|norse\s+myth[a-z]*|egyptian\s+myth[a-z]*|folklore|deity|deities|buddhis[a-z]*|jain[a-z]*|vedic)\b/i,
    ],
  },
  {
    id: "health-wellness",
    weight: 10,
    patterns: [
      /\b(digestive|heart|liver|kidney|brain|lung|blood|disease|symptom|virus|bacteria|nutrition|vitamin|protein|diet|fitness|medical|medicine|anatomy|human body|immune|diabetes|cancer|cholesterol|vaccine|health|wellness|metabolism)\b/i,
    ],
  },
  {
    id: "government-civics",
    weight: 10,
    patterns: [
      /\b(constitution|fundamental rights|democracy|democratic|political science|international relations|foreign policy|foreign relations|ministry of external affairs|mea|diplomacy|diplomatic|bilateral|geopolitics|parliament|supreme court|civic|amendment|president|prime minister|judiciary|legislature|governance|public administration|united nations|law|statute|preamble|federalism|citizenship|election)\b/i,
    ],
  },
  {
    id: "sports",
    weight: 9,
    patterns: [
      /\b(cricket|world cup|football|soccer|fifa|olympic[a-z]*|basketball|nba|tennis|grand slam|ipl|icc|stadium|athlete|championship|tournament|medal|batting|bowling)\b/i,
    ],
  },
  {
    id: "geography",
    weight: 9,
    patterns: [
      /\b(capital of|country|countries|continent|ocean|river|mountain|mount everest|amazon|nile|himalaya|climate|equator|latitude|longitude|population of|japan|france|desert|volcano|island|peninsula)\b/i,
    ],
  },
  {
    id: "history",
    weight: 10,
    patterns: [
      /\b(history|histor[a-z]*|french revolution|industrial revolution|world war|freedom movement|independence|empire|dynasty|king|queen|ancient|medieval|modern history|civilization|colonial|british raj|mughal|maurya|gupta|roman empire|renaissance|caused the)\b/i,
    ],
  },
  {
    id: "current-affairs",
    weight: 9,
    patterns: [
      /\b(latest|recent|today|happening|developments|current affairs|international affairs|international politics|world news|news|2025|2026|update|announcement|summit|treaty|launched|winner)\b/i,
    ],
  },
  {
    id: "business-economics",
    weight: 8,
    patterns: [
      /\b(economy|economics|inflation|gdp|banking|finance|stock|market|entrepreneur|startup|marketing|management|monetary|fiscal|central bank|trade|cryptocurrency|investment)\b/i,
    ],
  },
  {
    id: "culture-society",
    weight: 7,
    patterns: [
      /\b(culture|festival|diwali|holi|tradition|language|literature|poetry|art|architecture|temple|heritage|music|dance|cinema|society)\b/i,
    ],
  },
  {
    id: "general-knowledge",
    weight: 6,
    patterns: [
      /\b(invented|invention|discovery|world record|nobel|award|organization|unesco|who is|famous|telephone|alexander graham bell)\b/i,
    ],
  },
];

const QUESTION_PREFIXES = [
  /^(please\s+)?(can you|could you|would you|tell me)\s+(explain|define|describe|tell me about)\s+/i,
  /^(what|who)\s+(is|are|was|were)\s+(meant\s+by|the\s+meaning\s+of|the\s+definition\s+of|the\s+role\s+of|a|an|the)\s+/i,
  /^(explain|describe)\s+(the\s+role\s+of|the\s+difference\s+between)\s+(the\s+)?/i,
  /^(what)\s+(do\s+you\s+mean\s+by|does|is\s+happening\s+in)\s+/i,
  /^(what|who|where|when|why|how)\s+(is|are|was|were|did|does|do|caused|invented|won|has|have)\s+(the\s+)?/i,
  /^(explain|describe|define|tell\s+me\s+about|overview\s+of|meaning\s+of|definition\s+of|introduction\s+to)\s+(the\s+)?/i,
];

export function extractSearchKeywords(query: string): string {
  let q = query.trim().replace(/[.?!]+$/, "").trim();

  for (let pass = 0; pass < 2; pass++) {
    for (const re of QUESTION_PREFIXES) {
      q = q.replace(re, "").trim();
    }
  }

  q = q.replace(/\s+mean$/i, "").trim();
  q = q.replace(/^(a|an|the)\s+/i, "").trim().replace(/[.?!]+$/, "").trim();

  if (q.length < 2) {
    q = query.trim().replace(/\?+$/, "").trim();
  }

  for (const item of ACRONYM_EXPANSIONS) {
    if (item.pattern.test(q)) {
      return item.expansion;
    }
  }

  return q;
}

function resolveSubjectLabel(query: string, primary: CategoryId): string {
  const lower = query.toLowerCase();
  if (
    /\b(artificial intelligence|\bai\b|machine learning|deep learning|neural)\b/i.test(
      lower
    )
  ) {
    return "Computer Science & Artificial Intelligence";
  }
  if (/\bgdelt\b/i.test(lower)) {
    return "Global Event Data & Media Analytics";
  }
  if (
    /\b(python|javascript|typescript|java|c\+\+|programming|coding)\b/i.test(
      lower
    )
  ) {
    return "Computer Science & Programming";
  }
  if (/\b(photosynthesis|chlorophyll|cell|dna|biology|digestive)\b/i.test(lower)) {
    return "Biology & Life Sciences";
  }
  if (/\b(climate change|global warming|greenhouse)\b/i.test(lower)) {
    return "Climate & Environmental Science";
  }
  if (/\b(quantum|physics|relativity|solar system|planet)\b/i.test(lower)) {
    return "Physics & Space Science";
  }
  if (/\b(ramayana|mahabharata|gita|purana|veda)\b/i.test(lower)) {
    return "Indian Literature & Epic Studies";
  }
  if (
    /\b(ministry of external affairs|\bmea\b|foreign policy|foreign relations)\b/i.test(
      lower
    )
  ) {
    return "Indian Foreign Policy & Diplomacy";
  }
  if (/\b(political science|international relations|democracy)\b/i.test(lower)) {
    return "Political Science & International Relations";
  }
  if (/\b(international politics|international affairs|world news|geopolitics)\b/i.test(lower)) {
    return "International Politics & Current Affairs";
  }
  return CATEGORY_MAP[primary].name;
}

export function classifyQuery(
  query: string,
  hintCategory?: CategoryId
): ClassificationResult {
  const scores = new Map<CategoryId, number>();

  for (const entry of CATEGORY_PATTERNS) {
    let score = 0;
    for (const pattern of entry.patterns) {
      const matches = query.match(new RegExp(pattern.source, "gi"));
      if (matches) {
        score += matches.length * entry.weight;
      }
    }
    if (score > 0) {
      scores.set(entry.id, score);
    }
  }

  if (hintCategory && CATEGORY_MAP[hintCategory]) {
    scores.set(hintCategory, (scores.get(hintCategory) ?? 0) + 12);
  }

  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  const primary: CategoryId = ranked[0]?.[0] ?? "general-knowledge";
  const secondary = ranked
    .slice(1, 3)
    .map(([id]) => id)
    .filter((id) => id !== primary);

  const searchKeywords = extractSearchKeywords(query);
  const lower = query.toLowerCase();

  const isCurrentAffairs =
    primary === "current-affairs" ||
    secondary.includes("current-affairs") ||
    /\b(latest|recent|today|happening|developments|current|2025|2026|announcement)\b/i.test(
      lower
    );

  const isIndianAffairs =
    /\b(ministry of external affairs|\bmea\b|indian foreign|india'?s foreign|foreign policy of india|indian government|indian constitution|indian parliament|lok sabha|rajya sabha|new delhi|the hindu)\b/i.test(
      lower
    ) ||
    (/\bindia\b/i.test(lower) &&
      /\b(foreign|policy|relations|diplomat|government|minister|announcement|parliament|politics)\b/i.test(
        lower
      ));

  const isInternationalAffairs =
    /\b(international politics|international affairs|international relations|foreign policy|foreign relations|geopolitics|diplomacy|world news|global events|united nations|bilateral|multilateral|reuters)\b/i.test(
      lower
    ) || isIndianAffairs;

  const isPoliticalScience =
    primary === "government-civics" ||
    /\b(democracy|democratic|political science|international relations|constitution|government|parliament|foreign policy)\b/i.test(
      lower
    );

  return {
    primary,
    secondary,
    subjectLabel: resolveSubjectLabel(query, primary),
    searchKeywords,
    isCurrentAffairs,
    isIndianAffairs,
    isInternationalAffairs,
    isPoliticalScience,
    isMythology: primary === "mythology" || secondary.includes("mythology"),
    isHealth:
      primary === "health-wellness" || secondary.includes("health-wellness"),
    isGeography: primary === "geography" || secondary.includes("geography"),
    isScienceOrAcademic:
      primary === "science-tech" ||
      primary === "education" ||
      primary === "health-wellness" ||
      primary === "business-economics" ||
      isPoliticalScience,
    isSports: primary === "sports" || secondary.includes("sports"),
  };
}
