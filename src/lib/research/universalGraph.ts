import { prisma } from "../db";
import { searchVectorStore } from "../rag/vectorStore";
import { understandQuery } from "../rag/queryUnderstanding";
import { aggregateAndCompareSources } from "./aggregator";
import { classifyQuery } from "./classifier";
import { runParallelSourceSearch } from "./providers/orchestrator";
import { fetchJsonWithTimeout, sanitizeExternalText } from "./sanitizer";
import type { SourceItem } from "../types";

export type GraphNodeType =
  | "root"
  | "concept"
  | "person"
  | "place"
  | "event"
  | "date"
  | "mechanism"
  | "domain_bridge";

export type EpistemicStatus =
  | "verified_fact"
  | "inferred_connection"
  | "hypothetical_debate";

export interface GraphProvenance {
  title: string;
  url: string;
  domain: string;
  excerpt?: string;
  pageNumber?: number | null;
}

export interface UniversalGraphNode {
  id: string;
  label: string;
  domain: string;
  clusterColor: string;
  nodeType: GraphNodeType;
  level: number;
  parentId: string | null;
  confidence: number;
  epistemicStatus: EpistemicStatus;
  temporalTag?: string | null;
  subtitle: string;
  definition: string;
  explanation: string;
  examples: string[];
  relatedTopics: string[];
  sources: GraphProvenance[];
  ragSnippets?: Array<{
    title: string;
    pageNumber?: number | null;
    excerpt: string;
  }>;
  expanded: boolean;
}

export interface UniversalGraphEdge {
  id: string;
  from: string;
  to: string;
  relationType: string;
  label: string;
  confidence: number;
  epistemicStatus: EpistemicStatus;
  evidenceText?: string;
  sourceUrl?: string;
  sourceTitle?: string;
}

export interface GraphClusterSummary {
  domain: string;
  color: string;
  count: number;
}

export interface CauseEffectLink {
  cause: string;
  relation: string;
  effect: string;
  evidence: string;
  sourceUrl?: string;
}

export interface CrossDomainLink {
  fromDomain: string;
  toDomain: string;
  bridgeConcept: string;
  explanation: string;
}

export interface UniversalGraphIntelligence {
  detectedDomains: string[];
  entities: string[];
  people: string[];
  places: string[];
  dates: string[];
  causeEffect: CauseEffectLink[];
  crossDomainConnections: CrossDomainLink[];
  learningPath: Array<{ step: number; topic: string; domain: string; reason: string }>;
  knowledgeGaps: string[];
  conflictsAndDebates: string[];
  epistemicSummary: {
    verifiedFacts: number;
    inferredConnections: number;
    hypotheticalDebates: number;
  };
}

export interface UniversalKnowledgeGraphPayload {
  query: string;
  rootNode: UniversalGraphNode;
  nodes: UniversalGraphNode[];
  edges: UniversalGraphEdge[];
  clusters: GraphClusterSummary[];
  intelligence: UniversalGraphIntelligence;
  persistedInDb: boolean;
}

interface DomainRule {
  domain: string;
  color: string;
  pattern: RegExp;
}

const DOMAIN_RULES: DomainRule[] = [
  { domain: "Artificial Intelligence & CS", color: "#2563eb", pattern: /\b(artificial intelligence|machine learning|deep learning|neural network|computer science|algorithm|software|programming|python|llm|robotics|automation|computing)\b/i },
  { domain: "Cybersecurity & Networking", color: "#0f766e", pattern: /\b(cybersecurity|encryption|cryptography|network|protocol|firewall|malware|vulnerability|tcp|internet|blockchain)\b/i },
  { domain: "Mathematics & Statistics", color: "#4f46e5", pattern: /\b(mathematics|math|calculus|algebra|geometry|statistics|probability|theorem|equation|matrix|prime)\b/i },
  { domain: "Physics & Quantum Science", color: "#7c3aed", pattern: /\b(physics|quantum|relativity|thermodynamic|mechanics|aerodynamic|magnus|projectile|force|gravity|photon|electron|wave|momentum|kinetic|optics|electromagnet)\b/i },
  { domain: "Chemistry & Materials", color: "#9333ea", pattern: /\b(chemistry|chemical|molecule|atom|reaction|periodic|catalyst|polymer|bond|acid|ion)\b/i },
  { domain: "Biology & Life Sciences", color: "#16a34a", pattern: /\b(biology|photosynthesis|chlorophyll|cell|dna|rna|genetics|organism|protein|enzyme|metabolism|evolution|botany|zoology)\b/i },
  { domain: "Medicine & Health", color: "#dc2626", pattern: /\b(medicine|medical|health|disease|therapy|anatomy|clinical|vaccine|symptom|cardiac|immune|digestive|nutrition|pathology)\b/i },
  { domain: "Psychology & Neuroscience", color: "#db2777", pattern: /\b(brain|neuron|synapse|neuroscience|psychology|cognition|memory|consciousness|behavior|mental|cortex|dopamine)\b/i },
  { domain: "Space & Cosmology", color: "#1d4ed8", pattern: /\b(space|astronomy|cosmology|planet|galaxy|star|black hole|universe|nasa|isro|orbit|telescope|astrophysics)\b/i },
  { domain: "History & Ancient Civilizations", color: "#b45309", pattern: /\b(history|ancient|civilization|roman empire|empire|dynasty|century|bce|ce|medieval|revolution|colonial|independence|archaeology|caesar|august)\b/i },
  { domain: "Geography & World Countries", color: "#0284c7", pattern: /\b(geography|country|countries|continent|ocean|river|mountain|capital|border|map|region|island|peninsula)\b/i },
  { domain: "Politics & Government", color: "#e11d48", pattern: /\b(politics|government|democracy|parliament|election|policy|state|republic|monarchy|senate|sovereignty|governance)\b/i },
  { domain: "Law & Constitutions", color: "#9f1239", pattern: /\b(law|constitution|legal|court|rights|statute|treaty|justice|legislation|jurisprudence)\b/i },
  { domain: "Economics, Finance & Banking", color: "#059669", pattern: /\b(economy|economic|global economy|trade|tariff|gdp|inflation|market|finance|banking|currency|monetary|fiscal|export|import|supply chain|capitalism)\b/i },
  { domain: "Business & Entrepreneurship", color: "#0d9488", pattern: /\b(business|startup|entrepreneur|enterprise|management|marketing|company|commerce|strategy|corporation)\b/i },
  { domain: "Agriculture & Food Science", color: "#65a30d", pattern: /\b(agriculture|farming|crop|soil|irrigation|harvest|food|livestock|agronomy|fertilizer)\b/i },
  { domain: "Environment & Climate", color: "#15803d", pattern: /\b(environment|climate|ecology|ecosystem|carbon|warming|sustainability|biodiversity|pollution|conservation|forestry)\b/i },
  { domain: "Religion, Mythology & Philosophy", color: "#d97706", pattern: /\b(religion|mythology|hindu|ramayana|mahabharata|greek|norse|philosophy|ethics|theology|sacred|deity|vishnu|shiva|buddhism|epic|scripture)\b/i },
  { domain: "Literature, Books & Languages", color: "#7e22ce", pattern: /\b(literature|novel|poetry|language|linguistics|author|book|grammar|translation|sanskrit|drama|prose)\b/i },
  { domain: "Culture, Traditions & Art", color: "#c026d3", pattern: /\b(culture|tradition|art|music|melody|rhythm|instrument|painting|sculpture|festival|heritage|cinema|symphony|classical)\b/i },
  { domain: "Sports & Entertainment", color: "#ea580c", pattern: /\b(sport|cricket|football|soccer|tennis|basketball|olympics|bowling|batting|ball|stadium|athlete|game|tournament)\b/i },
  { domain: "Engineering & Architecture", color: "#475569", pattern: /\b(engineering|architecture|structural|bridge|mechanical|electrical|civil|design|building|cathedral|urban)\b/i },
  { domain: "Education & Research", color: "#0369a1", pattern: /\b(education|university|pedagogy|learning|curriculum|research|academic|scholar)\b/i },
  { domain: "Transportation & Aviation", color: "#0284c7", pattern: /\b(transportation|aviation|aircraft|railway|maritime|shipping|aerospace|vehicle|navigation|logistics)\b/i },
  { domain: "Military History & IR", color: "#991b1b", pattern: /\b(military|war|battle|army|navy|legion|diplomacy|international relations|geopolitics|conflict|security|alliance)\b/i },
  { domain: "Animals & Biodiversity", color: "#166534", pattern: /\b(animal|species|wildlife|mammal|bird|marine|insect|reptile|fauna|habitat|conservation)\b/i },
  { domain: "Social Sciences & Anthropology", color: "#6d28d9", pattern: /\b(sociology|anthropology|society|community|kinship|demography|urbanization|civil society)\b/i },
  { domain: "Media & Communication", color: "#0891b2", pattern: /\b(media|journalism|broadcast|telecommunication|press|publishing|information)\b/i },
  { domain: "Energy & Infrastructure", color: "#ca8a04", pattern: /\b(energy|solar|nuclear|electricity|grid|renewable|power|infrastructure|petroleum|hydrogen)\b/i },
  { domain: "Tourism & World Heritage", color: "#be123c", pattern: /\b(tourism|heritage|unesco|monument|landmark|travel|museum|pilgrimage)\b/i },
];

const DEFAULT_CLUSTER_COLOR = "#3b82f6";

export function detectDomainAndColor(
  primaryText: string,
  contextText = ""
): { domain: string; color: string } {
  let bestRule: DomainRule | null = null;
  let bestScore = 0;

  for (const rule of DOMAIN_RULES) {
    const rx = new RegExp(rule.pattern.source, "gi");
    const primaryHits = primaryText.match(rx)?.length ?? 0;
    const contextHits = contextText ? contextText.match(rx)?.length ?? 0 : 0;
    const score = primaryHits * 4 + contextHits;
    if (score > bestScore) {
      bestScore = score;
      bestRule = rule;
    }
  }

  return bestRule
    ? { domain: bestRule.domain, color: bestRule.color }
    : { domain: "Universal General Knowledge", color: DEFAULT_CLUSTER_COLOR };
}

export function toNodeSlug(label: string): string {
  return (
    label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "concept"
  );
}

interface ParsedUniversalQuery {
  originalQuery: string;
  primaryTopic: string;
  entities: string[];
  isRelational: boolean;
}

const RELATIONAL_REGEX =
  /(?:relationship|connection|link|how\s+does|compare|interaction|difference)\s+(?:between\s+)?([a-z0-9\s'-]{2,40}?)\s+(?:and|with|vs\.?|versus|relate\s+to)\s+([a-z0-9\s'-]{2,40})/i;

export function parseUniversalTopicQuery(rawQuery: string): ParsedUniversalQuery {
  const clean = rawQuery.trim().replace(/\s+/g, " ");
  const noMark = clean.replace(/[?!.]+$/g, "").trim();

  const relMatch = noMark.match(RELATIONAL_REGEX);
  if (relMatch) {
    const e1 = relMatch[1].replace(/^(the|a|an)\s+/i, "").trim();
    const e2 = relMatch[2].replace(/^(the|a|an)\s+/i, "").trim();
    if (e1.length >= 2 && e2.length >= 2) {
      return {
        originalQuery: clean,
        primaryTopic: `${titleCase(e1)} & ${titleCase(e2)}`,
        entities: [titleCase(e1), titleCase(e2)],
        isRelational: true,
      };
    }
  }

  // Handle "How do countries trade with each other?" -> "International trade"
  if (/countries\s+trade|global\s+trade|trade\s+with\s+each\s+other/i.test(noMark)) {
    return {
      originalQuery: clean,
      primaryTopic: "International Trade",
      entities: ["International trade", "Global economy"],
      isRelational: false,
    };
  }
  if (/global\s+economy|world\s+economy/i.test(noMark)) {
    return {
      originalQuery: clean,
      primaryTopic: "Global Economy",
      entities: ["World economy", "International trade"],
      isRelational: false,
    };
  }

  const cls = classifyQuery(clean);
  const extracted = (cls.searchKeywords || noMark)
    .replace(/\s+(work|works|function|functions|operate|operates)$/i, "")
    .replace(/^(the|a|an)\s+/i, "")
    .trim();

  const normalized = extracted.length >= 2 ? titleCase(extracted) : titleCase(noMark);
  return {
    originalQuery: clean,
    primaryTopic: normalized,
    entities: [normalized],
    isRelational: false,
  };
}

function titleCase(s: string): string {
  const minor = new Set(["of", "the", "and", "in", "on", "at", "to", "for", "with", "by"]);
  return s
    .split(/\s+/)
    .map((w, i) => {
      if (w.toUpperCase() === w && w.length <= 4) return w;
      const lower = w.toLowerCase();
      if (i > 0 && minor.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

interface WikiSearchResp {
  query?: { search?: Array<{ title: string; snippet?: string }> };
}

interface WikiDetailResp {
  query?: {
    pages?: Record<
      string,
      {
        title?: string;
        extract?: string;
        links?: Array<{ title: string }>;
        categories?: Array<{ title: string }>;
        fullurl?: string;
      }
    >;
  };
}

interface WikidataSearchResp {
  search?: Array<{ id: string; label?: string; description?: string }>;
}

interface WikidataEntitiesResp {
  entities?: Record<
    string,
    {
      id: string;
      labels?: Record<string, { value: string }>;
      descriptions?: Record<string, { value: string }>;
      claims?: Record<
        string,
        Array<{
          mainsnak?: {
            datavalue?: {
              type?: string;
              value?: { id?: string; time?: string } | string;
            };
          };
        }>
      >;
    }
  >;
}

const WIKIDATA_PROP_MAP: Array<{
  prop: string;
  relationType: string;
  label: string;
  nodeType?: GraphNodeType;
}> = [
  { prop: "P31", relationType: "instance_of", label: "is a type of" },
  { prop: "P279", relationType: "subclass_of", label: "branch of" },
  { prop: "P361", relationType: "part_of", label: "part of" },
  { prop: "P527", relationType: "includes", label: "includes", nodeType: "concept" },
  { prop: "P61", relationType: "discovered_by", label: "discovered by", nodeType: "person" },
  { prop: "P170", relationType: "created_by", label: "created by", nodeType: "person" },
  { prop: "P112", relationType: "founded_by", label: "founded by", nodeType: "person" },
  { prop: "P17", relationType: "located_in", label: "associated with", nodeType: "place" },
  { prop: "P495", relationType: "originated_in", label: "originated in", nodeType: "place" },
  { prop: "P828", relationType: "caused_by", label: "caused by", nodeType: "mechanism" },
  { prop: "P1542", relationType: "causes", label: "leads to", nodeType: "event" },
  { prop: "P2283", relationType: "uses", label: "uses", nodeType: "mechanism" },
  { prop: "P1535", relationType: "used_in", label: "applied in", nodeType: "concept" },
];

async function fetchLiveWikipediaBundle(searchTerm: string): Promise<{
  resolvedTitle: string;
  extract: string;
  url: string;
  links: string[];
  categories: string[];
} | null> {
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      searchTerm
    )}&srlimit=3&format=json&origin=*`;
    const sr = await fetchJsonWithTimeout<WikiSearchResp>(searchUrl, {
      timeoutMs: 6500,
      retries: 1,
    });
    const bestTitle = sr.query?.search?.[0]?.title || searchTerm;

    const infoUrl = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts|links|categories|info&inprop=url&explaintext=1&exchars=2400&pllimit=100&plnamespace=0&cllimit=15&titles=${encodeURIComponent(
      bestTitle
    )}&format=json&origin=*`;
    const det = await fetchJsonWithTimeout<WikiDetailResp>(infoUrl, {
      timeoutMs: 7000,
      retries: 1,
    });

    const pages = Object.values(det.query?.pages ?? {});
    const page = pages[0];
    if (!page || !page.title) return null;

    const links = (page.links ?? [])
      .map((l) => l.title)
      .filter(
        (t) =>
          t.length >= 3 &&
          t.length <= 44 &&
          !/^(List of|Index of|Outline of|Category:|Portal:|Wikipedia:|ISBN|ISSN|DOI)/i.test(
            t
          ) &&
          !/^\d+$/.test(t) &&
          t.toLowerCase() !== page.title!.toLowerCase()
      );

    const categories = (page.categories ?? [])
      .map((c) => c.title.replace(/^Category:/i, ""))
      .filter((c) => !/articles|wikidata|short description|cs1|use dmy|use mdy/i.test(c));

    return {
      resolvedTitle: page.title,
      extract: sanitizeExternalText(page.extract || "", 2400),
      url:
        page.fullurl ||
        `https://en.wikipedia.org/wiki/${encodeURIComponent(
          page.title.replace(/\s+/g, "_")
        )}`,
      links,
      categories,
    };
  } catch {
    return null;
  }
}

interface WikidataClaimEdge {
  targetLabel: string;
  targetDescription: string;
  targetQid: string;
  relationType: string;
  relationLabel: string;
  nodeType: GraphNodeType;
}

async function fetchWikidataEntityClaims(term: string): Promise<{
  qid: string | null;
  description: string;
  claims: WikidataClaimEdge[];
  dates: string[];
}> {
  try {
    const searchUrl = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
      term
    )}&language=en&limit=2&format=json&origin=*`;
    const sr = await fetchJsonWithTimeout<WikidataSearchResp>(searchUrl, {
      timeoutMs: 6000,
      retries: 1,
    });
    const top = sr.search?.[0];
    if (!top?.id) {
      return { qid: null, description: "", claims: [], dates: [] };
    }

    const entUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
      top.id
    )}&props=claims|descriptions|labels&languages=en&format=json&origin=*`;
    const entRes = await fetchJsonWithTimeout<WikidataEntitiesResp>(entUrl, {
      timeoutMs: 6500,
      retries: 1,
    });
    const entity = entRes.entities?.[top.id];
    if (!entity?.claims) {
      return {
        qid: top.id,
        description: top.description || "",
        claims: [],
        dates: [],
      };
    }

    const targetQids = new Set<string>();
    const pending: Array<{
      qid: string;
      relationType: string;
      label: string;
      nodeType: GraphNodeType;
    }> = [];

    for (const rule of WIKIDATA_PROP_MAP) {
      const claimList = entity.claims[rule.prop] || [];
      for (const cl of claimList.slice(0, 3)) {
        const val = cl.mainsnak?.datavalue?.value;
        if (val && typeof val === "object" && "id" in val && val.id) {
          targetQids.add(val.id);
          pending.push({
            qid: val.id,
            relationType: rule.relationType,
            label: rule.label,
            nodeType: rule.nodeType ?? "concept",
          });
        }
      }
    }

    const dates: string[] = [];
    for (const dateProp of ["P571", "P580", "P582", "P585"]) {
      const cl = entity.claims[dateProp]?.[0]?.mainsnak?.datavalue?.value;
      if (cl && typeof cl === "object" && "time" in cl && typeof cl.time === "string") {
        const ym = cl.time.match(/^([+-])(\d{1,4})/);
        if (ym) {
          const yearNum = parseInt(ym[2], 10);
          if (yearNum > 0) {
            dates.push(ym[1] === "-" ? `${yearNum} BCE` : `${yearNum} CE`);
          }
        }
      }
    }

    if (targetQids.size === 0) {
      return {
        qid: top.id,
        description: entity.descriptions?.en?.value || top.description || "",
        claims: [],
        dates,
      };
    }

    const idsBatch = Array.from(targetQids).slice(0, 22).join("|");
    const labelsUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
      idsBatch
    )}&props=labels|descriptions&languages=en&format=json&origin=*`;
    const labelsRes = await fetchJsonWithTimeout<WikidataEntitiesResp>(labelsUrl, {
      timeoutMs: 6000,
      retries: 1,
    });

    const claims: WikidataClaimEdge[] = [];
    const seenTargets = new Set<string>();
    for (const item of pending) {
      const targetEnt = labelsRes.entities?.[item.qid];
      const lbl = targetEnt?.labels?.en?.value;
      if (!lbl || seenTargets.has(lbl.toLowerCase())) continue;
      if (
        /^(Wikimedia|Wikipedia|scholarly article|type of|class of|aspect of|field of study|research topic|academic discipline|branch of|specialty|concept\b|organ component)/i.test(
          lbl
        )
      ) {
        continue;
      }
      seenTargets.add(lbl.toLowerCase());
      claims.push({
        targetLabel: lbl,
        targetDescription: targetEnt?.descriptions?.en?.value || "",
        targetQid: item.qid,
        relationType: item.relationType,
        relationLabel: item.label,
        nodeType: item.nodeType,
      });
    }

    return {
      qid: top.id,
      description: entity.descriptions?.en?.value || top.description || "",
      claims,
      dates,
    };
  } catch {
    return { qid: null, description: "", claims: [], dates: [] };
  }
}

function extractTextSignals(extract: string) {
  const sentences = extract
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25);

  const causeEffect: CauseEffectLink[] = [];
  const debates: string[] = [];
  const dates: string[] = [];

  for (const sent of sentences) {
    const yearMatches = sent.match(/\b(\d{3,4}\s*(?:BCE|CE|BC|AD)|(?:1[0-9]{3}|20[0-2][0-9]))\b/g);
    if (yearMatches) {
      for (const y of yearMatches) {
        if (!dates.includes(y)) dates.push(y);
      }
    }

    if (/\b(debat|disput|uncertain|hypothes|controvers|competing|theoriz|scholarly)\b/i.test(sent)) {
      debates.push(sent);
    }

    const causalMatch = sent.match(
      /^(.{6,60}?)\s+(causes|leads to|results in|enables|produces|drives|converts|triggers)\s+(.{6,75}?)(?:[.,;]|$)/i
    );
    if (causalMatch && causeEffect.length < 5) {
      causeEffect.push({
        cause: causalMatch[1].replace(/^(this|it|which|that)\s+/i, "").trim(),
        relation: causalMatch[2].toLowerCase(),
        effect: causalMatch[3].trim(),
        evidence: sent,
      });
    }
  }

  return { sentences, causeEffect, debates: debates.slice(0, 4), dates: dates.slice(0, 8) };
}

function inferRelationForWikiLink(
  linkTitle: string,
  extract: string,
  parentDomain: string
): { relationType: string; label: string; nodeType: GraphNodeType; epistemicStatus: EpistemicStatus } {
  const escaped = linkTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const idx = extract.toLowerCase().indexOf(linkTitle.toLowerCase());
  const localWin =
    idx >= 0 ? extract.slice(Math.max(0, idx - 80), idx + escaped.length + 80) : "";

  const childDomain = detectDomainAndColor(`${linkTitle} ${localWin}`).domain;

  if (childDomain !== parentDomain && childDomain !== "Universal General Knowledge") {
    return {
      relationType: "cross_domain_bridge",
      label: "cross-domain link",
      nodeType: "domain_bridge",
      epistemicStatus: idx >= 0 ? "verified_fact" : "inferred_connection",
    };
  }
  if (/\b(causes|leads to|produces|results in|triggers)\b/i.test(localWin)) {
    return {
      relationType: "causes",
      label: "influences",
      nodeType: "mechanism",
      epistemicStatus: "verified_fact",
    };
  }
  if (/\b(uses|applies|based on|method|process|algorithm|mechanism)\b/i.test(localWin)) {
    return {
      relationType: "uses",
      label: "uses",
      nodeType: "mechanism",
      epistemicStatus: "verified_fact",
    };
  }
  return {
    relationType: "related_to",
    label: "connects to",
    nodeType: "concept",
    epistemicStatus: idx >= 0 ? "verified_fact" : "inferred_connection",
  };
}

/**
 * Generates or expands a rich Universal World Knowledge Graph dynamically for ANY topic or
 * relational question using Wikipedia Search/Extracts/Links, Wikidata Claims, Hybrid RAG
 * Vector Store (including user-uploaded documents), and live multi-source providers.
 */
export async function buildUniversalKnowledgeGraph(params: {
  rawQuery: string;
  userId?: string | null;
  selectedDocumentIds?: string[];
  mode?: "generate" | "expand";
}): Promise<UniversalKnowledgeGraphPayload> {
  const parsed = parseUniversalTopicQuery(params.rawQuery);
  const understanding = understandQuery({
    rawQuery: params.rawQuery,
    selectedDocumentIds: params.selectedDocumentIds,
  });

  // 1. Parallel multi-source lookup across Wikipedia, Wikidata, RAG Vector Store & Live Sources
  const wikiLookups = await Promise.all(
    parsed.entities.slice(0, 2).map((ent) => fetchLiveWikipediaBundle(ent))
  );
  const wikidataLookups = await Promise.all(
    parsed.entities.slice(0, 2).map((ent) => fetchWikidataEntityClaims(ent))
  );

  const [ragChunks, liveOrchestrated] = await Promise.all([
    searchVectorStore({
      understanding,
      userId: params.userId,
      selectedDocumentIds: params.selectedDocumentIds,
      includeWebCache: true,
      topK: 8,
    }),
    params.mode === "expand"
      ? Promise.resolve({ candidates: [] })
      : runParallelSourceSearch(parsed.primaryTopic, understanding.classification).catch(
          () => ({ candidates: [] })
        ),
  ]);

  const { sources: aggregatedSources, conflicts } = aggregateAndCompareSources(
    liveOrchestrated.candidates,
    understanding.classification,
    6
  );

  const primaryWiki = wikiLookups[0];
  const secondaryWiki = wikiLookups[1];
  const primaryWd = wikidataLookups[0];
  const secondaryWd = wikidataLookups[1];

  const rootLabel = parsed.isRelational
    ? parsed.primaryTopic
    : primaryWiki?.resolvedTitle || parsed.primaryTopic;
  const rootSlug = toNodeSlug(rootLabel);

  const combinedExtract = [
    primaryWiki?.extract || "",
    secondaryWiki?.extract || "",
    ...aggregatedSources.slice(0, 3).map((s) => s.fullExtract || s.snippet),
    ...ragChunks.slice(0, 3).map((c) => c.content),
  ]
    .filter(Boolean)
    .join(" ");

  const { sentences, causeEffect, debates, dates: textDates } =
    extractTextSignals(combinedExtract);
  const rootDomainInfo = detectDomainAndColor(
    `${params.rawQuery} ${rootLabel} ${primaryWiki?.categories.join(" ") || ""}`,
    `${primaryWd?.description || ""} ${combinedExtract.slice(0, 600)}`
  );

  const rootSources: GraphProvenance[] = [];
  for (const wk of wikiLookups) {
    if (wk) {
      rootSources.push({
        title: `${wk.resolvedTitle} — Wikipedia`,
        url: wk.url,
        domain: "en.wikipedia.org",
        excerpt: wk.extract.slice(0, 220),
      });
    }
  }
  if (primaryWd?.qid) {
    rootSources.push({
      title: `${rootLabel} (${primaryWd.qid}) — Wikidata`,
      url: `https://www.wikidata.org/wiki/${primaryWd.qid}`,
      domain: "www.wikidata.org",
      excerpt: primaryWd.description,
    });
  }
  for (const src of aggregatedSources.slice(0, 4)) {
    if (!rootSources.some((s) => s.url === src.url)) {
      rootSources.push({
        title: `${src.title} — ${src.provider}`,
        url: src.url,
        domain: src.domain,
        excerpt: src.snippet.slice(0, 200),
      });
    }
  }
  for (const ch of ragChunks.slice(0, 3)) {
    const docUrl =
      ch.sourceUrl && /^https?:\/\//i.test(ch.sourceUrl)
        ? ch.sourceUrl
        : `/profile?doc=${encodeURIComponent(ch.documentId)}`;
    if (!rootSources.some((s) => s.url === docUrl)) {
      rootSources.push({
        title: `${ch.title}${ch.pageNumber ? ` (Page ${ch.pageNumber})` : ""} — RAG Knowledge Store`,
        url: docUrl,
        domain: ch.domain || "knowora.kb",
        excerpt: ch.content.slice(0, 200),
        pageNumber: ch.pageNumber ?? null,
      });
    }
  }

  const rootDefinition =
    sentences[0] ||
    primaryWd?.description ||
    ragChunks[0]?.content.slice(0, 260) ||
    `${rootLabel} is a dynamic knowledge topic explored across Knowora's multi-source network.`;

  const rootExplanation =
    sentences.slice(1, 4).join(" ") ||
    combinedExtract.slice(0, 520) ||
    `Explore verified relationships, mechanisms, and cross-domain bridges connected to ${rootLabel}.`;

  // Collect candidate child nodes from Wikidata Claims + Wikipedia Links + Relational Entity Intersection
  const nodes: UniversalGraphNode[] = [];
  const edges: UniversalGraphEdge[] = [];
  const addedSlugs = new Set<string>([rootSlug]);
  const people: string[] = [];
  const places: string[] = [];
  const allDates = Array.from(
    new Set([...(primaryWd?.dates || []), ...(secondaryWd?.dates || []), ...textDates])
  ).slice(0, 8);

  const addNodeAndEdge = (opts: {
    parentSlug: string;
    label: string;
    nodeType: GraphNodeType;
    level: number;
    relationType: string;
    relationLabel: string;
    confidence: number;
    epistemicStatus: EpistemicStatus;
    description?: string;
    evidenceText?: string;
    sourceUrl?: string;
    sourceTitle?: string;
  }): string | null => {
    const slug = toNodeSlug(opts.label);
    if (!slug || slug === opts.parentSlug) return null;

    const edgeId = `${opts.parentSlug}->${slug}`;
    if (!edges.some((e) => e.id === edgeId)) {
      edges.push({
        id: edgeId,
        from: opts.parentSlug,
        to: slug,
        relationType: opts.relationType,
        label: opts.relationLabel,
        confidence: opts.confidence,
        epistemicStatus: opts.epistemicStatus,
        evidenceText: opts.evidenceText,
        sourceUrl: opts.sourceUrl,
        sourceTitle: opts.sourceTitle,
      });
    }

    if (addedSlugs.has(slug)) return slug;
    addedSlugs.add(slug);

    const dom = detectDomainAndColor(`${opts.label} ${opts.description || ""}`);
    if (opts.nodeType === "person" && !people.includes(opts.label)) people.push(opts.label);
    if (opts.nodeType === "place" && !places.includes(opts.label)) places.push(opts.label);

    nodes.push({
      id: slug,
      label: opts.label,
      domain: dom.domain,
      clusterColor: dom.color,
      nodeType: opts.nodeType,
      level: opts.level,
      parentId: opts.parentSlug,
      confidence: opts.confidence,
      epistemicStatus: opts.epistemicStatus,
      subtitle: opts.description || dom.domain,
      definition:
        opts.description ||
        `${opts.label} connects directly to ${rootLabel} via "${opts.relationLabel}". Click to expand deeper concepts and sources.`,
      explanation: opts.evidenceText || "",
      examples: [],
      relatedTopics: [],
      sources: opts.sourceUrl
        ? [
            {
              title: opts.sourceTitle || opts.label,
              url: opts.sourceUrl,
              domain: (() => {
                try {
                  return new URL(opts.sourceUrl).hostname;
                } catch {
                  return "knowora.kb";
                }
              })(),
            },
          ]
        : [],
      expanded: false,
    });

    return slug;
  };

  // Special relational cross-domain expansion when question compares/connects 2 topics
  const entitySlugs: string[] = [];
  if (parsed.isRelational) {
    for (let i = 0; i < wikiLookups.length; i++) {
      const wk = wikiLookups[i];
      const entLabel = wk?.resolvedTitle || parsed.entities[i];
      if (!entLabel) continue;
      const entSlug = addNodeAndEdge({
        parentSlug: rootSlug,
        label: entLabel,
        nodeType: "domain_bridge",
        level: 1,
        relationType: "core_subject",
        relationLabel: "connects",
        confidence: 0.94,
        epistemicStatus: "verified_fact",
        description: wk?.extract.slice(0, 180) || `${entLabel} domain entity`,
        sourceUrl: wk?.url,
        sourceTitle: wk ? `${wk.resolvedTitle} — Wikipedia` : undefined,
      });
      if (entSlug) entitySlugs.push(entSlug);
    }

    // Shared outgoing Wikipedia concepts between Entity 1 and Entity 2 (true cross-domain bridges!)
    if (primaryWiki && secondaryWiki) {
      const secSet = new Set(secondaryWiki.links.map((l) => l.toLowerCase()));
      const shared = primaryWiki.links.filter((l) => secSet.has(l.toLowerCase()));
      for (const bridge of shared.slice(0, 4)) {
        const bSlug = addNodeAndEdge({
          parentSlug: entitySlugs[0] || rootSlug,
          label: bridge,
          nodeType: "domain_bridge",
          level: 2,
          relationType: "cross_domain_bridge",
          relationLabel: "bridges via",
          confidence: 0.89,
          epistemicStatus: "verified_fact",
          description: `Shared scientific/conceptual bridge connecting ${primaryWiki.resolvedTitle} and ${secondaryWiki.resolvedTitle}.`,
          sourceUrl: primaryWiki.url,
          sourceTitle: `${primaryWiki.resolvedTitle} — Wikipedia`,
        });
        if (bSlug && entitySlugs[1]) {
          edges.push({
            id: `${bSlug}->${entitySlugs[1]}`,
            from: bSlug,
            to: entitySlugs[1],
            relationType: "cross_domain_bridge",
            label: "governed by",
            confidence: 0.86,
            epistemicStatus: "inferred_connection",
          });
        }
      }
    }
  }

  // Add Wikidata verified relationship claims
  const maxHop1 = params.mode === "expand" ? 7 : parsed.isRelational ? 10 : 12;
  for (const cl of primaryWd?.claims || []) {
    if (nodes.length >= maxHop1) break;
    addNodeAndEdge({
      parentSlug: entitySlugs[0] || rootSlug,
      label: cl.targetLabel,
      nodeType: cl.nodeType,
      level: 1,
      relationType: cl.relationType,
      relationLabel: cl.relationLabel,
      confidence: 0.93,
      epistemicStatus: "verified_fact",
      description: cl.targetDescription || undefined,
      sourceUrl: primaryWd?.qid
        ? `https://www.wikidata.org/wiki/${primaryWd.qid}`
        : undefined,
      sourceTitle: `${rootLabel} (${primaryWd?.qid}) — Wikidata`,
    });
  }

  // Add rich concepts & cross-domain links from Wikipedia live links appearing in text first, then outgoing links
  const rankedWikiLinks = [...(primaryWiki?.links || [])].sort((a, b) => {
    const aInText = combinedExtract.toLowerCase().includes(a.toLowerCase()) ? 1 : 0;
    const bInText = combinedExtract.toLowerCase().includes(b.toLowerCase()) ? 1 : 0;
    return bInText - aInText;
  });

  for (const link of rankedWikiLinks) {
    if (nodes.length >= maxHop1) break;
    const rel = inferRelationForWikiLink(
      link,
      combinedExtract,
      rootDomainInfo.domain
    );
    addNodeAndEdge({
      parentSlug: entitySlugs[0] || rootSlug,
      label: link,
      nodeType: rel.nodeType,
      level: 1,
      relationType: rel.relationType,
      relationLabel: rel.label,
      confidence: rel.epistemicStatus === "verified_fact" ? 0.87 : 0.72,
      epistemicStatus: rel.epistemicStatus,
      sourceUrl: primaryWiki?.url,
      sourceTitle: primaryWiki ? `${primaryWiki.resolvedTitle} — Wikipedia` : undefined,
    });
  }

  // Add secondary entity concepts for relational queries
  if (secondaryWiki && parsed.isRelational) {
    for (const link of secondaryWiki.links.slice(0, 5)) {
      if (nodes.length >= 16) break;
      const rel = inferRelationForWikiLink(link, secondaryWiki.extract, rootDomainInfo.domain);
      addNodeAndEdge({
        parentSlug: entitySlugs[1] || rootSlug,
        label: link,
        nodeType: rel.nodeType,
        level: 2,
        relationType: rel.relationType,
        relationLabel: rel.label,
        confidence: 0.84,
        epistemicStatus: rel.epistemicStatus,
        sourceUrl: secondaryWiki.url,
        sourceTitle: `${secondaryWiki.resolvedTitle} — Wikipedia`,
      });
    }
  }

  // Multi-hop automatic discovery on initial generate: expand top 2 Hop-1 concept nodes live
  if (params.mode !== "expand" && nodes.length >= 2) {
    const hop1Candidates = nodes
      .filter((n) => n.level === 1 && n.nodeType !== "date" && n.nodeType !== "place")
      .slice(0, 2);
    const hop2Bundles = await Promise.all(
      hop1Candidates.map((n) => fetchLiveWikipediaBundle(n.label))
    );
    hop1Candidates.forEach((parentNode, idx) => {
      const sub = hop2Bundles[idx];
      if (!sub) return;
      parentNode.expanded = true;
      parentNode.definition = sub.extract.split(/(?<=[.!?])\s+/)[0] || parentNode.definition;
      let added = 0;
      for (const l of sub.links) {
        if (added >= 3 || nodes.length >= 18) break;
        const rel = inferRelationForWikiLink(l, sub.extract, parentNode.domain);
        const childSlug = addNodeAndEdge({
          parentSlug: parentNode.id,
          label: l,
          nodeType: rel.nodeType,
          level: 2,
          relationType: rel.relationType,
          relationLabel: rel.label,
          confidence: 0.78,
          epistemicStatus: rel.epistemicStatus,
          sourceUrl: sub.url,
          sourceTitle: `${sub.resolvedTitle} — Wikipedia`,
        });
        if (childSlug) {
          parentNode.relatedTopics.push(l);
          added++;
        }
      }
    });
  }

  const hop1Labels = nodes.filter((n) => n.level === 1).map((n) => n.label);
  const rootNode: UniversalGraphNode = {
    id: rootSlug,
    label: rootLabel,
    domain: rootDomainInfo.domain,
    clusterColor: rootDomainInfo.color,
    nodeType: "root",
    level: 0,
    parentId: null,
    confidence: rootSources.length >= 2 ? 0.94 : 0.76,
    epistemicStatus: rootSources.length >= 1 ? "verified_fact" : "inferred_connection",
    temporalTag: allDates[0] ?? null,
    subtitle: primaryWd?.description || rootDomainInfo.domain,
    definition: rootDefinition,
    explanation: rootExplanation,
    examples: sentences.slice(2, 5).map((s) => s.slice(0, 180)),
    relatedTopics: hop1Labels,
    sources: rootSources.slice(0, 8),
    ragSnippets: ragChunks.slice(0, 3).map((m) => ({
      title: m.title,
      pageNumber: m.pageNumber ?? null,
      excerpt: m.content.slice(0, 220),
    })),
    expanded: true,
  };

  const allNodes = [rootNode, ...nodes];

  // Build Clusters & Cross-Domain Intelligence
  const clusterMap = new Map<string, GraphClusterSummary>();
  const crossDomainConnections: CrossDomainLink[] = [];
  for (const n of allNodes) {
    const existing = clusterMap.get(n.domain);
    if (existing) existing.count++;
    else clusterMap.set(n.domain, { domain: n.domain, color: n.clusterColor, count: 1 });

    if (n.id !== rootSlug && n.domain !== rootNode.domain && crossDomainConnections.length < 6) {
      crossDomainConnections.push({
        fromDomain: rootNode.domain,
        toDomain: n.domain,
        bridgeConcept: n.label,
        explanation: `${n.label} connects ${rootNode.label} (${rootNode.domain}) with ${n.domain}.`,
      });
    }
  }

  const knowledgeGaps: string[] = [];
  if (ragChunks.length === 0) {
    knowledgeGaps.push("No uploaded private PDF/DOCX documents matched this topic yet.");
  }
  if (allDates.length === 0) {
    knowledgeGaps.push("No explicit historical dates were extracted in primary summaries.");
  }
  if (causeEffect.length === 0) {
    knowledgeGaps.push("Click child concept nodes to expand deeper mechanistic cause-and-effect chains.");
  }

  const learningPath = [
    {
      step: 1,
      topic: rootNode.label,
      domain: rootNode.domain,
      reason: "Foundational overview and core definition",
    },
    ...nodes.slice(0, 4).map((n, i) => ({
      step: i + 2,
      topic: n.label,
      domain: n.domain,
      reason:
        n.nodeType === "domain_bridge"
          ? `Cross-domain bridge into ${n.domain}`
          : `Core connected concept (${n.nodeType})`,
    })),
  ];

  const conflictsAndDebates = [
    ...conflicts.map((c) => `${c.topic}: ${c.description}`),
    ...debates.slice(0, 3),
  ];

  const intelligence: UniversalGraphIntelligence = {
    detectedDomains: Array.from(clusterMap.keys()),
    entities: allNodes.slice(0, 12).map((n) => n.label),
    people: people.slice(0, 6),
    places: places.slice(0, 6),
    dates: allDates,
    causeEffect,
    crossDomainConnections,
    learningPath,
    knowledgeGaps,
    conflictsAndDebates,
    epistemicSummary: {
      verifiedFacts: allNodes.filter((n) => n.epistemicStatus === "verified_fact").length,
      inferredConnections: allNodes.filter((n) => n.epistemicStatus === "inferred_connection").length,
      hypotheticalDebates: conflictsAndDebates.length,
    },
  };

  // Persist nodes and edges in SQLite via Prisma (non-fatal if offline/locked)
  let persistedInDb = false;
  try {
    const dbIdBySlug = new Map<string, string>();
    for (const n of allNodes.slice(0, 20)) {
      const rec = await prisma.knowledgeGraphNode.upsert({
        where: { slug: n.id },
        update: {
          label: n.label,
          domain: n.domain,
          nodeType: n.nodeType,
          confidence: n.confidence,
          epistemicStatus: n.epistemicStatus,
          temporalTag: n.temporalTag ?? null,
          subtitle: n.subtitle,
          definition: n.definition,
          explanation: n.explanation,
          examplesJson: JSON.stringify(n.examples),
          sourcesJson: JSON.stringify(n.sources),
          ragSnippetsJson: JSON.stringify(n.ragSnippets ?? []),
          childrenJson: JSON.stringify(n.relatedTopics),
          ...(n.id === rootSlug ? { metadataJson: JSON.stringify(intelligence) } : {}),
          ...(params.userId ? { lastExploredByUserId: params.userId } : {}),
        },
        create: {
          slug: n.id,
          label: n.label,
          domain: n.domain,
          nodeType: n.nodeType,
          confidence: n.confidence,
          epistemicStatus: n.epistemicStatus,
          temporalTag: n.temporalTag ?? null,
          subtitle: n.subtitle,
          definition: n.definition,
          explanation: n.explanation,
          examplesJson: JSON.stringify(n.examples),
          sourcesJson: JSON.stringify(n.sources),
          ragSnippetsJson: JSON.stringify(n.ragSnippets ?? []),
          childrenJson: JSON.stringify(n.relatedTopics),
          metadataJson: n.id === rootSlug ? JSON.stringify(intelligence) : "{}",
          lastExploredByUserId: params.userId ?? null,
        },
      });
      dbIdBySlug.set(n.id, rec.id);
    }

    for (const e of edges.slice(0, 32)) {
      const fromDb = dbIdBySlug.get(e.from);
      const toDb = dbIdBySlug.get(e.to);
      if (!fromDb || !toDb || fromDb === toDb) continue;
      await prisma.knowledgeGraphEdge.upsert({
        where: { fromNodeId_toNodeId: { fromNodeId: fromDb, toNodeId: toDb } },
        update: {
          relationType: e.relationType,
          confidence: e.confidence,
          epistemicStatus: e.epistemicStatus,
          evidenceText: e.evidenceText ?? null,
          sourceUrl: e.sourceUrl ?? null,
          sourceTitle: e.sourceTitle ?? null,
        },
        create: {
          fromNodeId: fromDb,
          toNodeId: toDb,
          relationType: e.relationType,
          confidence: e.confidence,
          epistemicStatus: e.epistemicStatus,
          evidenceText: e.evidenceText ?? null,
          sourceUrl: e.sourceUrl ?? null,
          sourceTitle: e.sourceTitle ?? null,
          weight: e.confidence,
        },
      });
    }
    persistedInDb = true;
  } catch (err) {
    console.warn("[Knowora UniversalGraph DB persist non-fatal]", err);
  }

  return {
    query: params.rawQuery,
    rootNode,
    nodes: allNodes,
    edges,
    clusters: Array.from(clusterMap.values()),
    intelligence,
    persistedInDb,
  };
}
