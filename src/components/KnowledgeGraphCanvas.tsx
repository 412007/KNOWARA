"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Download,
  Maximize2,
  Minimize2,
  Network,
  RefreshCw,
  Search,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  GraphClusterSummary,
  UniversalGraphEdge,
  UniversalGraphNode,
} from "@/lib/research/universalGraph";

interface LayoutPoint {
  x: number;
  y: number;
  z: number;
}

interface KnowledgeGraphCanvasProps {
  nodes: UniversalGraphNode[];
  edges: UniversalGraphEdge[];
  clusters: GraphClusterSummary[];
  selectedNodeId: string | null;
  expandingId: string | null;
  collapsedIds: Set<string>;
  onSelectNode: (node: UniversalGraphNode) => void;
  onToggleCollapse: (nodeId: string) => void;
  onExportJson: () => void;
}

function hashAngle(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 360) * (Math.PI / 180);
}

/**
 * Deterministic 2D + 3D spring-force layout solver so nodes settle without overlap,
 * cluster naturally by domain, and preserve smooth positions on expansion.
 */
function runForceLayout(
  nodes: UniversalGraphNode[],
  edges: UniversalGraphEdge[],
  prevPositions: Record<string, LayoutPoint>
): Record<string, LayoutPoint> {
  const pos: Record<string, LayoutPoint> = {};
  const vel: Record<string, LayoutPoint> = {};

  nodes.forEach((n, idx) => {
    if (prevPositions[n.id]) {
      pos[n.id] = { ...prevPositions[n.id] };
    } else if (n.level === 0) {
      pos[n.id] = { x: 0, y: 0, z: 0 };
    } else {
      const parent = n.parentId ? pos[n.parentId] || prevPositions[n.parentId] : null;
      const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2 + hashAngle(n.id) * 0.2;
      const radius = n.level === 1 ? 195 : 135;
      pos[n.id] = {
        x: (parent?.x ?? 0) + Math.cos(angle) * radius,
        y: (parent?.y ?? 0) + Math.sin(angle) * radius,
        z: Math.sin(angle * 2) * 120,
      };
    }
    vel[n.id] = { x: 0, y: 0, z: 0 };
  });

  const ids = nodes.map((n) => n.id);
  const rootId = nodes.find((n) => n.level === 0)?.id;

  for (let step = 0; step < 85; step++) {
    // Repulsion between every pair
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = pos[ids[i]];
        const b = pos[ids[j]];
        const dx = b.x - a.x || 0.5;
        const dy = b.y - a.y || 0.5;
        const dz = b.z - a.z || 0.3;
        const distSq = Math.max(900, dx * dx + dy * dy + dz * dz);
        const dist = Math.sqrt(distSq);
        const force = 19500 / distSq;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        const fz = (dz / dist) * force * 0.65;
        vel[ids[i]].x -= fx;
        vel[ids[i]].y -= fy;
        vel[ids[i]].z -= fz;
        vel[ids[j]].x += fx;
        vel[ids[j]].y += fy;
        vel[ids[j]].z += fz;
      }
    }

    // Spring attraction along edges
    for (const edge of edges) {
      const a = pos[edge.from];
      const b = pos[edge.to];
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz));
      const targetLen = 175;
      const spring = (dist - targetLen) * 0.045;
      const fx = (dx / dist) * spring;
      const fy = (dy / dist) * spring;
      const fz = (dz / dist) * spring * 0.6;
      vel[edge.from].x += fx;
      vel[edge.from].y += fy;
      vel[edge.from].z += fz;
      vel[edge.to].x -= fx;
      vel[edge.to].y -= fy;
      vel[edge.to].z -= fz;
    }

    // Gentle centering gravity & velocity integration
    for (const id of ids) {
      if (id === rootId) {
        pos[id] = { x: 0, y: 0, z: 0 };
        continue;
      }
      vel[id].x = (vel[id].x - pos[id].x * 0.012) * 0.78;
      vel[id].y = (vel[id].y - pos[id].y * 0.012) * 0.78;
      vel[id].z = (vel[id].z - pos[id].z * 0.015) * 0.78;
      pos[id].x = Math.max(-440, Math.min(440, pos[id].x + vel[id].x));
      pos[id].y = Math.max(-310, Math.min(310, pos[id].y + vel[id].y));
      pos[id].z = Math.max(-220, Math.min(220, pos[id].z + vel[id].z));
    }
  }

  return pos;
}

export function KnowledgeGraphCanvas({
  nodes,
  edges,
  clusters,
  selectedNodeId,
  expandingId,
  collapsedIds,
  onSelectNode,
  onToggleCollapse,
  onExportJson,
}: KnowledgeGraphCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [viewMode, setViewMode] = useState<"2d" | "3d">("2d");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [rotation, setRotation] = useState({ yaw: 0.35, pitch: 0.18 });
  const [graphFilter, setGraphFilter] = useState("");
  const [activeDomain, setActiveDomain] = useState<string>("all");
  const [epistemicFilter, setEpistemicFilter] = useState<string>("all");

  const [positions, setPositions] = useState<Record<string, LayoutPoint>>({});
  const dragState = useRef<{
    type: "pan" | "node" | null;
    nodeId?: string;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    origYaw: number;
    origPitch: number;
  }>({
    type: null,
    startX: 0,
    startY: 0,
    origPanX: 0,
    origPanY: 0,
    origYaw: 0,
    origPitch: 0,
  });

  useEffect(() => {
    setPositions((prev) => runForceLayout(nodes, edges, prev));
  }, [nodes, edges]);

  // Compute hidden descendant nodes when a parent node is collapsed
  const hiddenIds = useMemo(() => {
    const hidden = new Set<string>();
    const childrenByParent = new Map<string, string[]>();
    for (const e of edges) {
      const list = childrenByParent.get(e.from) || [];
      list.push(e.to);
      childrenByParent.set(e.from, list);
    }
    const queue = Array.from(collapsedIds);
    while (queue.length > 0) {
      const pId = queue.shift()!;
      for (const child of childrenByParent.get(pId) || []) {
        const childNode = nodes.find((n) => n.id === child);
        if (childNode && childNode.level > 0 && !hidden.has(child)) {
          hidden.add(child);
          queue.push(child);
        }
      }
    }
    return hidden;
  }, [collapsedIds, edges, nodes]);

  const visibleNodes = useMemo(() => {
    const q = graphFilter.trim().toLowerCase();
    return nodes.filter((n) => {
      if (hiddenIds.has(n.id)) return false;
      if (n.level > 0 && activeDomain !== "all" && n.domain !== activeDomain) {
        return false;
      }
      if (n.level > 0 && epistemicFilter !== "all" && n.epistemicStatus !== epistemicFilter) {
        return false;
      }
      if (q && n.level > 0 && !n.label.toLowerCase().includes(q) && !n.domain.toLowerCase().includes(q)) {
        return true; // keep visible but dim non-matches cleanly below
      }
      return true;
    });
  }, [nodes, hiddenIds, activeDomain, epistemicFilter, graphFilter]);

  const visibleNodeSet = useMemo(
    () => new Set(visibleNodes.map((n) => n.id)),
    [visibleNodes]
  );

  const visibleEdges = useMemo(
    () => edges.filter((e) => visibleNodeSet.has(e.from) && visibleNodeSet.has(e.to)),
    [edges, visibleNodeSet]
  );

  // Project 2D/3D positions cleanly into viewport coordinates
  const projected = useMemo(() => {
    const out: Record<string, { x: number; y: number; depth: number; scale: number }> = {};
    const cosY = Math.cos(rotation.yaw);
    const sinY = Math.sin(rotation.yaw);
    const cosP = Math.cos(rotation.pitch);
    const sinP = Math.sin(rotation.pitch);

    for (const n of visibleNodes) {
      const raw = positions[n.id] || { x: 0, y: 0, z: 0 };
      if (viewMode === "2d") {
        out[n.id] = {
          x: raw.x * zoom + pan.x,
          y: raw.y * zoom + pan.y,
          depth: n.level === 0 ? 10 : 0,
          scale: Math.max(0.7, Math.min(1.35, zoom)),
        };
      } else {
        const x1 = raw.x * cosY - raw.z * sinY;
        const z1 = raw.x * sinY + raw.z * cosY;
        const y2 = raw.y * cosP - z1 * sinP;
        const z2 = raw.y * sinP + z1 * cosP;
        const perspective = 680 / Math.max(180, 680 + z2);
        out[n.id] = {
          x: x1 * perspective * zoom + pan.x,
          y: y2 * perspective * zoom + pan.y,
          depth: -z2,
          scale: Math.max(0.62, Math.min(1.35, perspective * zoom)),
        };
      }
    }
    return out;
  }, [visibleNodes, positions, viewMode, zoom, pan, rotation]);

  const sortedNodes = useMemo(
    () =>
      [...visibleNodes].sort(
        (a, b) => (projected[a.id]?.depth ?? 0) - (projected[b.id]?.depth ?? 0)
      ),
    [visibleNodes, projected]
  );

  const handlePointerDownCanvas = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("[data-node-id]")) return;
    dragState.current = {
      type: "pan",
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
      origYaw: rotation.yaw,
      origPitch: rotation.pitch,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragState.current;
    if (!st.type) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (st.type === "pan") {
      if (viewMode === "3d") {
        setRotation({
          yaw: st.origYaw + dx * 0.006,
          pitch: Math.max(-1.1, Math.min(1.1, st.origPitch + dy * 0.006)),
        });
      } else {
        setPan({ x: st.origPanX + dx, y: st.origPanY + dy });
      }
    } else if (st.type === "node" && st.nodeId) {
      const targetId = st.nodeId;
      setPositions((prev) => {
        const cur = prev[targetId];
        if (!cur) return prev;
        return {
          ...prev,
          [targetId]: {
            ...cur,
            x: cur.x + e.movementX / Math.max(0.4, zoom),
            y: cur.y + e.movementY / Math.max(0.4, zoom),
          },
        };
      });
    }
  };

  const handlePointerUp = () => {
    dragState.current.type = null;
  };

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const rawSvg = serializer.serializeToString(svgRef.current);
    const blob = new Blob([rawSvg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "knowora-knowledge-graph.svg";
    a.click();
    URL.revokeObjectURL(url);
  };

  const filterLower = graphFilter.trim().toLowerCase();

  return (
    <div className="space-y-3">
      {/* Toolbar: 2D/3D, In-Graph Search, Zoom, Export */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewMode("2d")}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition ${
              viewMode === "2d"
                ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                : "border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            }`}
          >
            <Network className="h-3.5 w-3.5" />
            2D Graph
          </button>
          <button
            type="button"
            onClick={() => setViewMode("3d")}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition ${
              viewMode === "3d"
                ? "bg-blue-600 text-white"
                : "border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            3D Orbit
          </button>

          <div className="relative ml-1">
            <Search className="absolute left-2.5 top-2 h-3 w-3 text-slate-400" />
            <input
              type="text"
              value={graphFilter}
              onChange={(e) => setGraphFilter(e.target.value)}
              placeholder="Filter nodes..."
              className="w-32 sm:w-40 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-7 pr-2.5 py-1 text-xs text-slate-800 dark:text-slate-100 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.0, Number((z + 0.15).toFixed(2))))}
            title="Zoom in"
            className="rounded-full border border-slate-200 dark:border-slate-700 p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
            title="Zoom out"
            className="rounded-full border border-slate-200 dark:border-slate-700 p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
              setRotation({ yaw: 0.35, pitch: 0.18 });
            }}
            title="Reset view"
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Maximize2 className="h-3 w-3" />
            Fit
          </button>
          {selectedNodeId && (
            <button
              type="button"
              onClick={() => onToggleCollapse(selectedNodeId)}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Minimize2 className="h-3 w-3" />
              {collapsedIds.has(selectedNodeId) ? "Show Children" : "Collapse"}
            </button>
          )}
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="h-3 w-3" />
            JSON
          </button>
          <button
            type="button"
            onClick={handleExportSvg}
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="h-3 w-3" />
            SVG
          </button>
        </div>
      </div>

      {/* Subject Clusters & Epistemic Filters */}
      <div className="flex flex-wrap items-center gap-1.5 px-1 text-[11px]">
        <button
          type="button"
          onClick={() => setActiveDomain("all")}
          className={`rounded-full px-2.5 py-0.5 font-medium transition ${
            activeDomain === "all"
              ? "bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900"
              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
          }`}
        >
          All Domains ({nodes.length})
        </button>
        {clusters.map((cl) => (
          <button
            key={cl.domain}
            type="button"
            onClick={() =>
              setActiveDomain((cur) => (cur === cl.domain ? "all" : cl.domain))
            }
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-medium transition ${
              activeDomain === cl.domain
                ? "border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300"
                : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
            }`}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: cl.color }}
            />
            {cl.domain} ({cl.count})
          </button>
        ))}

        <select
          value={epistemicFilter}
          onChange={(e) => setEpistemicFilter(e.target.value)}
          aria-label="Filter by evidence type"
          className="ml-auto rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-0.5 text-[11px] text-slate-700 dark:text-slate-200"
        >
          <option value="all">All Evidence Types</option>
          <option value="verified_fact">Verified Facts Only</option>
          <option value="inferred_connection">Inferred Connections</option>
        </select>
      </div>

      {/* Interactive Force Canvas */}
      <div
        onPointerDown={handlePointerDownCanvas}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            setZoom((z) =>
              Math.max(0.55, Math.min(2.0, Number((z + (e.deltaY < 0 ? 0.08 : -0.08)).toFixed(2))))
            );
          }
        }}
        className="relative h-[540px] w-full overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 cursor-grab active:cursor-grabbing select-none"
      >
        <svg
          ref={svgRef}
          viewBox="-480 -300 960 600"
          className="absolute inset-0 h-full w-full pointer-events-none"
        >
          {visibleEdges.map((edge) => {
            const p1 = projected[edge.from];
            const p2 = projected[edge.to];
            if (!p1 || !p2) return null;
            const highlighted =
              selectedNodeId === edge.from || selectedNodeId === edge.to;
            const isBridge = edge.relationType === "cross_domain_bridge";
            const mx = (p1.x + p2.x) / 2;
            const my = (p1.y + p2.y) / 2;
            return (
              <g key={edge.id}>
                <line
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={
                    highlighted
                      ? "#2563eb"
                      : isBridge
                      ? "#9333ea"
                      : "#cbd5e1"
                  }
                  strokeWidth={highlighted ? 1.9 : isBridge ? 1.5 : 1.15}
                  strokeDasharray={
                    edge.epistemicStatus === "inferred_connection"
                      ? "4 3"
                      : undefined
                  }
                />
                {(highlighted || visibleEdges.length <= 16) && (
                  <text
                    x={mx}
                    y={my - 4}
                    textAnchor="middle"
                    fontSize="9"
                    fill={highlighted ? "#1d4ed8" : "#64748b"}
                    fontWeight={highlighted ? "600" : "500"}
                  >
                    {edge.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {sortedNodes.map((node) => {
          const p = projected[node.id];
          if (!p) return null;
          const isSelected = selectedNodeId === node.id;
          const isRoot = node.level === 0;
          const isExpanding = expandingId === node.id;
          const matchesSearch =
            !filterLower ||
            node.label.toLowerCase().includes(filterLower) ||
            node.domain.toLowerCase().includes(filterLower);

          const leftPct = ((p.x + 480) / 960) * 100;
          const topPct = ((p.y + 300) / 600) * 100;

          return (
            <button
              key={node.id}
              type="button"
              data-node-id={node.id}
              data-node-label={node.label}
              onPointerDown={(e) => {
                e.stopPropagation();
                dragState.current = {
                  type: "node",
                  nodeId: node.id,
                  startX: e.clientX,
                  startY: e.clientY,
                  origPanX: pan.x,
                  origPanY: pan.y,
                  origYaw: rotation.yaw,
                  origPitch: rotation.pitch,
                };
              }}
              onClick={() => onSelectNode(node)}
              style={{
                left: `${leftPct}%`,
                top: `${topPct}%`,
                transform: `translate(-50%, -50%) scale(${p.scale})`,
                opacity: matchesSearch ? (viewMode === "3d" ? Math.max(0.55, Math.min(1, p.scale)) : 1) : 0.28,
                zIndex: isRoot ? 30 : isSelected ? 25 : 10,
              }}
              className={`absolute rounded-2xl border px-3 py-1.5 text-left transition-colors duration-150 shadow-xs ${
                isRoot
                  ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white px-4 py-2 shadow-md"
                  : isSelected
                  ? "bg-blue-600 text-white border-blue-600 shadow-md"
                  : node.expanded
                  ? "bg-blue-50 text-blue-950 border-blue-300 dark:bg-blue-950/70 dark:text-blue-100 dark:border-blue-700"
                  : "bg-white text-slate-800 border-slate-200 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700 hover:border-blue-400"
              }`}
            >
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                {!isRoot && !isSelected && (
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: node.clusterColor }}
                  />
                )}
                <span className={`text-xs ${isRoot ? "font-bold" : "font-semibold"}`}>
                  {node.label}
                </span>
                {isExpanding && <RefreshCw className="h-3 w-3 animate-spin opacity-80" />}
              </div>
            </button>
          );
        })}

        <div className="pointer-events-none absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            {viewMode === "3d"
              ? "3D Mode: Drag canvas to rotate • Click node to inspect/expand"
              : "2D Force Graph: Drag nodes or pan canvas • Click node to expand"}
          </span>
          <span>
            {visibleNodes.length} nodes • {visibleEdges.length} relations
          </span>
        </div>
      </div>
    </div>
  );
}
