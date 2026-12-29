import { prisma } from "../db";
import {
  buildUniversalKnowledgeGraph,
  type UniversalGraphEdge,
  type UniversalGraphIntelligence,
  type UniversalGraphNode,
  type UniversalKnowledgeGraphPayload,
  type GraphClusterSummary,
  type GraphProvenance,
} from "./universalGraph";

export type {
  UniversalGraphEdge,
  UniversalGraphIntelligence,
  UniversalGraphNode,
  UniversalKnowledgeGraphPayload,
  GraphClusterSummary,
  GraphProvenance,
};

export interface KnowledgeGraphNodeDetail {
  id: string;
  label: string;
  domain?: string;
  clusterColor?: string;
  nodeType?: string;
  confidence?: number;
  epistemicStatus?: string;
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
  children: string[];
}

function toNodeDetail(node: UniversalGraphNode): KnowledgeGraphNodeDetail {
  return {
    id: node.id,
    label: node.label,
    domain: node.domain,
    clusterColor: node.clusterColor,
    nodeType: node.nodeType,
    confidence: node.confidence,
    epistemicStatus: node.epistemicStatus,
    temporalTag: node.temporalTag ?? null,
    subtitle: node.subtitle,
    definition: node.definition,
    explanation: node.explanation,
    examples: node.examples,
    relatedTopics: node.relatedTopics,
    sources: node.sources,
    ragSnippets: node.ragSnippets,
    children: node.relatedTopics,
  };
}

export async function fetchConceptNodeDetail(
  rawTopic: string,
  userId?: string | null,
  selectedDocumentIds?: string[]
): Promise<KnowledgeGraphNodeDetail> {
  const graph = await buildUniversalKnowledgeGraph({
    rawQuery: rawTopic,
    userId,
    selectedDocumentIds,
    mode: "expand",
  });
  return toNodeDetail(graph.rootNode);
}

export async function generateKnowledgeGraph(
  rawTopic: string,
  userId?: string | null,
  selectedDocumentIds?: string[]
): Promise<
  UniversalKnowledgeGraphPayload & {
    detail: KnowledgeGraphNodeDetail;
  }
> {
  const graph = await buildUniversalKnowledgeGraph({
    rawQuery: rawTopic,
    userId,
    selectedDocumentIds,
    mode: "generate",
  });
  return {
    ...graph,
    detail: toNodeDetail(graph.rootNode),
  };
}

export async function expandKnowledgeGraphNode(
  rawTopic: string,
  userId?: string | null,
  selectedDocumentIds?: string[]
): Promise<
  UniversalKnowledgeGraphPayload & {
    detail: KnowledgeGraphNodeDetail;
  }
> {
  const graph = await buildUniversalKnowledgeGraph({
    rawQuery: rawTopic,
    userId,
    selectedDocumentIds,
    mode: "expand",
  });
  return {
    ...graph,
    detail: toNodeDetail(graph.rootNode),
  };
}

export async function authorizeGraphDocIds(
  rawIds: unknown,
  userId: string | null
): Promise<string[] | undefined> {
  if (!Array.isArray(rawIds) || rawIds.length === 0) return undefined;
  const clean = rawIds
    .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    .slice(0, 20);
  if (clean.length === 0) return undefined;
  const rows = await prisma.ragDocument.findMany({
    where: {
      id: { in: clean },
      OR: [
        { scope: { in: ["public", "web_cache"] } },
        ...(userId ? [{ scope: "private", userId }] : []),
      ],
    },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}
