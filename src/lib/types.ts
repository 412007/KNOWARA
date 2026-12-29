export type AnswerMode = "short" | "detailed" | "expert";
export type ReadingLevel = "simple" | "advanced";

export type CategoryId =
  | "mythology"
  | "general-knowledge"
  | "history"
  | "science-tech"
  | "geography"
  | "education"
  | "current-affairs"
  | "culture-society"
  | "health-wellness"
  | "business-economics"
  | "sports"
  | "government-civics";

export interface KnowledgeCategory {
  id: CategoryId;
  code: string;
  name: string;
  shortName: string;
  description: string;
  subtopics: string[];
  accentColor: string;
  iconName: string;
  sampleQuestions: string[];
  specialNotice?: string;
}

export interface SourceItem {
  id: number;
  title: string;
  url: string;
  domain: string;
  provider: string;
  snippet: string;
  fullExtract?: string;
  publishedAt: string | null;
  credibilityScore: number; // 0-100
  sourceType:
    | "encyclopedia"
    | "academic"
    | "medical"
    | "government"
    | "news"
    | "reference"
    | "document"
    | "web";
  retrievedAt: string;
  pageNumber?: number | null;
  sectionTitle?: string | null;
  documentId?: string;
  relevanceScore?: number;
}

export interface ConflictNote {
  topic: string;
  description: string;
  sourcesInvolved: number[];
}

export interface AnswerSection {
  key:
    | "directAnswer"
    | "detailedExplanation"
    | "importantPoints"
    | "examples"
    | "historicalBackground"
    | "advantagesDisadvantages"
    | "interestingFacts"
    | "conclusion";
  title: string;
  content?: string;
  bullets?: string[];
  advantages?: string[];
  disadvantages?: string[];
}

export interface StructuredAnswer {
  directAnswer: string;
  detailedExplanation: string;
  importantPoints: string[];
  examples: string[];
  historicalBackground?: string;
  advantagesDisadvantages?: {
    advantages: string[];
    disadvantages: string[];
  };
  interestingFacts: string[];
  conclusion: string;
  epistemicNotice?: string;
  uncertaintyNote?: string;
}

export interface ProviderStatus {
  provider: string;
  status: "ok" | "skipped" | "failed" | "timeout";
  count: number;
  latencyMs: number;
  note?: string;
}

export interface RagCitationChunk {
  citationId: number;
  chunkId: string;
  documentId: string;
  title: string;
  pageNumber?: number | null;
  sectionTitle?: string | null;
  sourceUrl?: string | null;
  domain?: string | null;
  sourceType: string;
  excerpt: string;
  rerankScore: number;
  vectorScore: number;
  bm25Score: number;
}

export interface RagPipelineMetadata {
  embeddingModel: string;
  hybridSearchEnabled: boolean;
  chunksEvaluated: number;
  chunksSelected: number;
  uploadedDocsUsed: number;
  insufficientEvidence: boolean;
  topChunks: RagCitationChunk[];
}

export interface SearchResponsePayload {
  query: string;
  normalizedQuery: string;
  category: CategoryId;
  categoryName: string;
  secondaryCategories: CategoryId[];
  answerMode: AnswerMode;
  complexity: ReadingLevel;
  answer: StructuredAnswer;
  sources: SourceItem[];
  sourcesConsulted: number;
  conflicts: ConflictNote[];
  relatedQuestions: string[];
  providerStatuses: ProviderStatus[];
  synthesisEngine: string;
  limitations: string[];
  cached: boolean;
  generatedAt: string;
  followUpContext?: string;
  ragMetadata?: RagPipelineMetadata;
}

export interface MythologyTraditionVersion {
  tradition: string;
  textSource: string;
  summary: string;
  keyDifference: string;
}

export interface MythologyRelationship {
  name: string;
  relation: string;
  tradition: string;
}

export interface MythologyProfile {
  id: string;
  name: string;
  tradition: string;
  category: string;
  summary: string;
  sacredTexts: string[];
  versions: MythologyTraditionVersion[];
  relationships: MythologyRelationship[];
  historicalScholarship: string;
  liveSources: SourceItem[];
}
