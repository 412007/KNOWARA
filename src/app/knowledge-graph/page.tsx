"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  BookOpen,
  Compass,
  ExternalLink,
  GitBranch,
  Layers,
  Network,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { KnowledgeGraphCanvas } from "@/components/KnowledgeGraphCanvas";
import { apiFetch } from "@/lib/apiClient";
import type {
  GraphClusterSummary,
  UniversalGraphEdge,
  UniversalGraphIntelligence,
  UniversalGraphNode,
  UniversalKnowledgeGraphPayload,
} from "@/lib/research/universalGraph";

function KnowledgeGraphInner() {
  const searchParams = useSearchParams();
  const initialTopic = searchParams.get("q") || "";

  const [queryInput, setQueryInput] = useState(initialTopic);
  const [nodes, setNodes] = useState<UniversalGraphNode[]>([]);
  const [edges, setEdges] = useState<UniversalGraphEdge[]>([]);
  const [clusters, setClusters] = useState<GraphClusterSummary[]>([]);
  const [intelligence, setIntelligence] =
    useState<UniversalGraphIntelligence | null>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [panelTab, setPanelTab] = useState<"node" | "intelligence" | "learning">(
    "node"
  );

  const [loading, setLoading] = useState(false);
  const [expandingId, setExpandingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedNode =
    nodes.find((n) => n.id === selectedNodeId) ?? nodes[0] ?? null;

  const loadRootTopic = useCallback(async (topic: string) => {
    const clean = topic.trim();
    if (clean.length < 2) return;
    setLoading(true);
    setError(null);
    setCollapsedIds(new Set());
    setPanelTab("node");

    try {
      const res = await apiFetch("/api/knowledge-graph/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: clean }),
      });
      const json = (await res.json()) as Partial<UniversalKnowledgeGraphPayload> & {
        error?: string;
      };
      if (!res.ok || !json.rootNode || !Array.isArray(json.nodes)) {
        setError(json.error || "Unable to generate knowledge graph.");
        return;
      }

      setNodes(json.nodes);
      setEdges(json.edges ?? []);
      setClusters(json.clusters ?? []);
      setIntelligence(json.intelligence ?? null);
      setSelectedNodeId(json.rootNode.id);
    } catch {
      setError("Network error while loading universal knowledge graph.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialTopic) {
      loadRootTopic(initialTopic);
    }
  }, [initialTopic, loadRootTopic]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadRootTopic(queryInput);
  };

  const handleSelectOrExpandNode = async (node: UniversalGraphNode) => {
    setSelectedNodeId(node.id);
    setPanelTab("node");
    if (node.expanded) return;

    setExpandingId(node.id);
    setError(null);
    try {
      const res = await apiFetch("/api/knowledge-graph/expand", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: node.label, nodeId: node.id }),
      });
      const json = (await res.json()) as Partial<UniversalKnowledgeGraphPayload> & {
        error?: string;
      };
      if (!res.ok || !json.rootNode) {
        setError(json.error || "Unable to expand concept node.");
        return;
      }

      const expandedDetail = json.rootNode;
      const incomingNodes = json.nodes ?? [];
      const incomingEdges = json.edges ?? [];

      setNodes((prev) => {
        const map = new Map(prev.map((n) => [n.id, n]));
        // Update clicked node with full backend detail
        map.set(node.id, {
          ...node,
          ...expandedDetail,
          id: node.id,
          level: node.level,
          parentId: node.parentId,
          expanded: true,
        });

        for (const cand of incomingNodes) {
          if (cand.id === expandedDetail.id || cand.id === node.id) continue;
          if (!map.has(cand.id)) {
            map.set(cand.id, {
              ...cand,
              parentId: node.id,
              level: Math.min(4, node.level + 1),
            });
          }
        }
        return Array.from(map.values());
      });

      setEdges((prev) => {
        const seen = new Set(prev.map((e) => e.id));
        const merged = [...prev];
        for (const e of incomingEdges) {
          const from = e.from === expandedDetail.id ? node.id : e.from;
          const to = e.to === expandedDetail.id ? node.id : e.to;
          const id = `${from}->${to}`;
          if (from !== to && !seen.has(id)) {
            seen.add(id);
            merged.push({ ...e, id, from, to });
          }
        }
        return merged;
      });

      if (json.clusters?.length) {
        setClusters((prev) => {
          const cm = new Map(prev.map((c) => [c.domain, c]));
          for (const c of json.clusters!) {
            if (!cm.has(c.domain)) cm.set(c.domain, c);
          }
          return Array.from(cm.values());
        });
      }
    } catch {
      setError("Network error while expanding concept node.");
    } finally {
      setExpandingId(null);
    }
  };

  const handleToggleCollapse = (nodeId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  };

  const handleExportJson = () => {
    const payload = {
      query: queryInput || selectedNode?.label,
      exportedAt: new Date().toISOString(),
      nodes,
      edges,
      clusters,
      intelligence,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "knowora-universal-knowledge-graph.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const SAMPLE_TOPICS = [
    "Artificial Intelligence",
    "How does the human brain work?",
    "Explain the Roman Empire",
    "What is quantum physics?",
    "Cricket and physics",
    "How does the global economy work?",
    "Explain Hindu mythology",
    "History of music",
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-5">
      {/* Top Search & Universal Domain Header */}
      <div className="glass-card rounded-3xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-600/10 px-3 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300">
              <Network className="h-3.5 w-3.5" />
              Universal World Knowledge Graph
            </div>
            <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              KNOWORA Knowledge Graph
            </h1>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
              Explore connections across every domain, cause-and-effect chains, and verified cross-domain evidence.
            </p>
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className="flex w-full lg:max-w-lg items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="Ask any topic or question across any domain..."
                aria-label="Search topic in Knowledge Graph"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex shrink-0 items-center gap-2 rounded-2xl bg-slate-900 dark:bg-white px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-60 transition"
            >
              {loading ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              <span>Search</span>
            </button>
          </form>
        </div>

        {nodes.length === 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-500 dark:text-slate-400">
              Explore any domain:
            </span>
            {SAMPLE_TOPICS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setQueryInput(sample);
                  loadRootTopic(sample);
                }}
                className="rounded-full border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900 px-3 py-1 text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:text-blue-600 transition"
              >
                {sample}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-4 text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Main Split Workspace: Force-Directed 2D/3D Graph + Intelligence Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 glass-card rounded-3xl p-4 sm:p-5">
          {nodes.length === 0 && !loading ? (
            <div className="flex h-[500px] flex-col items-center justify-center p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600/10 text-blue-600 dark:text-blue-400 mb-3">
                <Network className="h-6 w-6" />
              </div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Dynamic Universal Knowledge Graph
              </h2>
              <p className="mt-1 max-w-md text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Enter any subject—science, history, economics, medicine, mythology, sports physics, or music—to build a live interactive concept network with verified references.
              </p>
            </div>
          ) : loading ? (
            <div className="flex h-[540px] flex-col items-center justify-center text-sm font-medium text-blue-600 dark:text-blue-400 gap-2">
              <RefreshCw className="h-5 w-5 animate-spin" />
              <span>
                Discovering entities, relationships, and cross-domain bridges...
              </span>
            </div>
          ) : (
            <>
              <KnowledgeGraphCanvas
                nodes={nodes}
                edges={edges}
                clusters={clusters}
                selectedNodeId={selectedNodeId}
                expandingId={expandingId}
                collapsedIds={collapsedIds}
                onSelectNode={handleSelectOrExpandNode}
                onToggleCollapse={handleToggleCollapse}
                onExportJson={handleExportJson}
              />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500 dark:text-slate-400">
                <span>KNOWORA – Explore the Connections of Knowledge.</span>
                <button
                  type="button"
                  onClick={() => loadRootTopic(nodes[0].label)}
                  className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Regenerate Graph
                </button>
              </div>
            </>
          )}
        </div>

        {/* Right: Multi-Tab Inspector (Node Evidence | Cross-Domain & Causal | Learning Path) */}
        <aside className="lg:col-span-4 glass-card rounded-3xl p-5 sm:p-6 space-y-4">
          {selectedNode ? (
            <>
              <div className="flex items-center gap-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80 p-1 text-xs">
                {(
                  [
                    { id: "node", label: "Node Evidence" },
                    { id: "intelligence", label: "Cross-Domain" },
                    { id: "learning", label: "Learning Path" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPanelTab(t.id)}
                    className={`flex-1 rounded-xl py-1.5 font-semibold transition ${
                      panelTab === t.id
                        ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {panelTab === "node" && (
                <div className="space-y-4 animate-fade-up">
                  <div className="flex items-start justify-between gap-2 border-b border-slate-200/70 dark:border-slate-800 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white"
                          style={{ backgroundColor: selectedNode.clusterColor }}
                        >
                          {selectedNode.domain}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          <ShieldCheck className="h-3 w-3 text-emerald-600" />
                          {Math.round(selectedNode.confidence * 100)}% •{" "}
                          {selectedNode.epistemicStatus === "verified_fact"
                            ? "Verified Fact"
                            : "Inferred Link"}
                        </span>
                      </div>
                      <h2 className="mt-1.5 text-xl font-bold text-slate-900 dark:text-white">
                        {selectedNode.label}
                      </h2>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {selectedNode.subtitle}
                        {selectedNode.temporalTag
                          ? ` • Era: ${selectedNode.temporalTag}`
                          : ""}
                      </p>
                    </div>
                    <Link
                      href={`/search?q=${encodeURIComponent(selectedNode.label)}`}
                      className="shrink-0 inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 px-3 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                    >
                      Research
                      <ArrowUpRight className="h-3 w-3" />
                    </Link>
                  </div>

                  <div>
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Definition
                    </h3>
                    <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200 font-medium">
                      {selectedNode.definition}
                    </p>
                  </div>

                  {selectedNode.explanation && (
                    <div>
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                        Explanation
                      </h3>
                      <p className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {selectedNode.explanation}
                      </p>
                    </div>
                  )}

                  {selectedNode.examples.length > 0 && (
                    <div>
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                        Key Evidence Points
                      </h3>
                      <ul className="space-y-1.5 list-disc pl-4 text-xs text-slate-600 dark:text-slate-300">
                        {selectedNode.examples.map((ex, i) => (
                          <li key={i}>{ex}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {selectedNode.ragSnippets && selectedNode.ragSnippets.length > 0 && (
                    <div className="border-t border-slate-200/70 dark:border-slate-800 pt-3">
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-2">
                        Indexed RAG Passages
                      </h3>
                      <div className="space-y-2">
                        {selectedNode.ragSnippets.map((rs, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 p-2.5 text-xs text-slate-700 dark:text-slate-300"
                          >
                            <p className="font-semibold text-slate-800 dark:text-slate-100">
                              {rs.title}
                              {rs.pageNumber ? ` (Page ${rs.pageNumber})` : ""}
                            </p>
                            <p className="mt-1 line-clamp-3">{rs.excerpt}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedNode.sources.length > 0 && (
                    <div className="border-t border-slate-200/70 dark:border-slate-800 pt-3">
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 flex items-center gap-1.5">
                        <BookOpen className="h-3.5 w-3.5" />
                        Source Provenance
                      </h3>
                      <div className="space-y-1.5">
                        {selectedNode.sources.map((s) =>
                          s.url.startsWith("/") ? (
                            <Link
                              key={s.url}
                              href={s.url}
                              className="flex items-center justify-between rounded-xl border border-slate-200/80 dark:border-slate-800 px-3 py-2 text-xs font-medium text-blue-700 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-900 transition"
                            >
                              <span className="truncate">{s.title}</span>
                              <ExternalLink className="h-3 w-3 shrink-0 ml-2" />
                            </Link>
                          ) : (
                            <a
                              key={s.url}
                              href={s.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between rounded-xl border border-slate-200/80 dark:border-slate-800 px-3 py-2 text-xs font-medium text-blue-700 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-900 transition"
                            >
                              <span className="truncate">{s.title}</span>
                              <ExternalLink className="h-3 w-3 shrink-0 ml-2" />
                            </a>
                          )
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {panelTab === "intelligence" && intelligence && (
                <div className="space-y-4 text-xs animate-fade-up">
                  <div>
                    <h3 className="font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 flex items-center gap-1.5">
                      <GitBranch className="h-3.5 w-3.5 text-purple-600" />
                      Cross-Domain Bridges
                    </h3>
                    {intelligence.crossDomainConnections.length === 0 ? (
                      <p className="text-slate-500">
                        Expand nodes to discover links into adjacent domains.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {intelligence.crossDomainConnections.map((cb, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-purple-200/60 dark:border-purple-900/50 bg-purple-50/40 dark:bg-purple-950/20 p-2.5 text-slate-700 dark:text-slate-200"
                          >
                            <span className="font-semibold">{cb.bridgeConcept}</span>:{" "}
                            {cb.explanation}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {intelligence.causeEffect.length > 0 && (
                    <div>
                      <h3 className="font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                        Cause &amp; Effect Analysis
                      </h3>
                      <div className="space-y-1.5">
                        {intelligence.causeEffect.map((ce, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 text-slate-700 dark:text-slate-300"
                          >
                            <span className="font-semibold">{ce.cause}</span>{" "}
                            <span className="text-blue-600 dark:text-blue-400">
                              → {ce.relation} →
                            </span>{" "}
                            <span className="font-semibold">{ce.effect}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {intelligence.dates.length > 0 && (
                    <div>
                      <h3 className="font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                        Historical &amp; Temporal Markers
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {intelligence.dates.map((d) => (
                          <span
                            key={d}
                            className="rounded-full bg-amber-500/10 px-2.5 py-0.5 font-semibold text-amber-700 dark:text-amber-300"
                          >
                            {d}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <h3 className="font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      Knowledge Gaps &amp; Epistemic Split
                    </h3>
                    <p className="mb-1.5 text-slate-600 dark:text-slate-300">
                      Verified Facts: <strong>{intelligence.epistemicSummary.verifiedFacts}</strong> • Inferred Links: <strong>{intelligence.epistemicSummary.inferredConnections}</strong>
                    </p>
                    <ul className="list-disc pl-4 space-y-1 text-slate-500 dark:text-slate-400">
                      {intelligence.knowledgeGaps.map((g, i) => (
                        <li key={i}>{g}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {panelTab === "learning" && intelligence && (
                <div className="space-y-3 text-xs animate-fade-up">
                  <h3 className="font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Compass className="h-3.5 w-3.5 text-blue-600" />
                    Suggested Learning Path
                  </h3>
                  <div className="space-y-2">
                    {intelligence.learningPath.map((lp) => (
                      <button
                        key={lp.step}
                        type="button"
                        onClick={() => {
                          const target = nodes.find((n) => n.label === lp.topic);
                          if (target) handleSelectOrExpandNode(target);
                        }}
                        className="w-full text-left rounded-2xl border border-slate-200 dark:border-slate-800 p-3 hover:border-blue-400 transition"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {lp.step}. {lp.topic}
                          </span>
                          <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                            {lp.domain}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-500 dark:text-slate-400">
                          {lp.reason}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="py-12 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400 space-y-2">
              <Layers className="h-6 w-6 mx-auto text-slate-400" />
              <p>
                Search any topic or question to explore its interactive 2D/3D graph, cross-domain connections, causal links, and verified provenance.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function KnowledgeGraphPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12 text-sm text-slate-500">
          Loading Universal Knowledge Graph...
        </div>
      }
    >
      <KnowledgeGraphInner />
    </Suspense>
  );
}
