"use client";

import React, { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { SessionInfo } from "@/lib/types";
import { sessionLabel } from "@/lib/client-utils";
import { useStore } from "@/lib/store";
import { LayoutNode, LayoutEdge, LayoutConfig, forceTick, staticLayout } from "@/lib/force-layout";

// ── Agent colors ─────────────────────────────────────────────────────────────

const agentColors: Record<string, string> = {
  kova: "#9B72EF", claude: "#9B72EF", codex: "#22C55E",
  kimi: "#F59E0B", gemini: "#3B82F6", opencode: "#14B8A6",
  aider: "#EC4899", continue: "#8B5CF6", cursor: "#6366F1", copilot: "#64748B",
};
const agentColor = (src?: string) => agentColors[src || "kova"] ?? "#9B72EF";

function projectKey(s: SessionInfo): string {
  if (s.cwd) {
    const parts = s.cwd.split("/").filter(Boolean);
    return parts[parts.length - 1] || "workspace";
  }
  return "other";
}

// ── Component ────────────────────────────────────────────────────────────────

interface SessionGraphProps {
  allSessions: SessionInfo[];
  activeSessions?: Set<string>;
  highlightSessionId?: string;
  selectedProject?: string | null;
  onNavigateSession: (keyOrId: string) => void;
  onClose: () => void;
  embedded?: boolean;
}

export default function SessionGraph({
  allSessions,
  activeSessions,
  highlightSessionId,
  onNavigateSession,
  onClose,
  embedded,
}: SessionGraphProps) {
  const renames = useStore((s) => s.sessionRenames);
  const activeSet = useMemo(() => activeSessions || new Set<string>(), [activeSessions]);

  const svgRef = useRef<SVGSVGElement>(null);
  const [mode, setMode] = useState<"force" | "static">("force");
  const [tooltip, setTooltip] = useState<{ x: number; y: number; session: SessionInfo } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panRef = useRef(pan);
  panRef.current = pan;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  // Drag state
  const [dragNode, setDragNode] = useState<string | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const panStart = useRef({ x: 0, y: 0, px: 0, py: 0 });

  // Build graph data
  const { nodes, edges, nodeMap } = useMemo(() => {
    const byId = new Map(allSessions.map(s => [s.sessionId, s]));

    // Filter to relevant sessions (same logic as SessionTree scoping, but simpler — recent roots + descendants)
    const rootSessions = allSessions
      .filter(s => !s.parentSessionId || !byId.has(s.parentSessionId))
      .sort((a, b) => b.lastUpdated - a.lastUpdated)
      .slice(0, 30);
    const ids = new Set(rootSessions.map(s => s.sessionId));
    let changed = true;
    while (changed) {
      changed = false;
      for (const s of allSessions) {
        if (!ids.has(s.sessionId) && s.parentSessionId && ids.has(s.parentSessionId)) {
          ids.add(s.sessionId);
          changed = true;
        }
      }
    }
    const scoped = allSessions.filter(s => ids.has(s.sessionId));

    const nm = new Map<string, LayoutNode>();
    const edgeList: LayoutEdge[] = [];

    for (const s of scoped) {
      const mc = s.messageCount || 1;
      nm.set(s.sessionId, {
        id: s.sessionId,
        x: Math.random() * 700 + 50,
        y: Math.random() * 500 + 50,
        vx: 0,
        vy: 0,
        radius: Math.max(4, Math.min(16, 4 + Math.sqrt(mc) * 2)),
        group: projectKey(s),
      });
    }

    for (const s of scoped) {
      if (s.parentSessionId && nm.has(s.parentSessionId)) {
        edgeList.push({ source: s.parentSessionId, target: s.sessionId });
      }
    }

    return { nodes: Array.from(nm.values()), edges: edgeList, nodeMap: nm };
  }, [allSessions]);

  // Session lookup
  const sessionMap = useMemo(() => {
    const m = new Map<string, SessionInfo>();
    for (const s of allSessions) m.set(s.sessionId, s);
    return m;
  }, [allSessions]);

  // Force simulation
  const nodesRef = useRef(nodes);
  const [, forceRedraw] = useState(0);

  useEffect(() => {
    // Reset nodes when data changes
    nodesRef.current = nodes.map(n => ({ ...n }));

    if (mode === "static") {
      const svg = svgRef.current;
      const w = svg?.clientWidth || 800;
      const h = svg?.clientHeight || 600;
      staticLayout(nodesRef.current, edges, w, h);
      forceRedraw(x => x + 1);
      return;
    }

    // Force simulation via RAF
    let frame = 0;
    const maxFrames = 200;
    const svg = svgRef.current;
    const w = svg?.clientWidth || 800;
    const h = svg?.clientHeight || 600;

    const config: LayoutConfig = {
      repulsion: 8000,
      attraction: 0.004,
      gravity: 0.02,
      damping: 0.85,
      maxVelocity: 12,
      width: w,
      height: h,
    };

    let running = true;
    const tick = () => {
      if (!running) return;
      const energy = forceTick(nodesRef.current, edges, config);
      frame++;
      forceRedraw(x => x + 1);
      if (energy > 0.5 && frame < maxFrames) {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);

    return () => { running = false; };
  }, [nodes, edges, mode]);

  // Zoom handler
  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    setZoom(z => Math.max(0.3, Math.min(3, z * delta)));
  }, []);

  // Pan handlers
  const handleBgMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return;
    // Check if we clicked on an empty area (the SVG background)
    if ((e.target as Element).tagName === "svg" || (e.target as Element).tagName === "rect") {
      setIsPanning(true);
      panStart.current = { x: e.clientX, y: e.clientY, px: panRef.current.x, py: panRef.current.y };
    }
  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (isPanning) {
      setPan({
        x: panStart.current.px + (e.clientX - panStart.current.x),
        y: panStart.current.py + (e.clientY - panStart.current.y),
      });
    }
    if (dragNode) {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const x = (e.clientX - rect.left - panRef.current.x) / zoomRef.current;
      const y = (e.clientY - rect.top - panRef.current.y) / zoomRef.current;
      const n = nodesRef.current.find(n => n.id === dragNode);
      if (n) {
        n.x = x;
        n.y = y;
        n.vx = 0;
        n.vy = 0;
        n.fixed = true;
        forceRedraw(x => x + 1);
      }
    }
  }, [isPanning, dragNode]);

  const handleMouseUp = useCallback(() => {
    setIsPanning(false);
    if (dragNode) {
      const n = nodesRef.current.find(n => n.id === dragNode);
      if (n) n.fixed = false;
      setDragNode(null);
    }
  }, [dragNode]);

  // Node click
  const handleNodeClick = useCallback((id: string) => {
    if (!dragNode) {
      onNavigateSession(id);
      onClose();
    }
  }, [dragNode, onNavigateSession, onClose]);

  // Node drag start
  const handleNodeMouseDown = useCallback((e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setDragNode(id);
    const n = nodesRef.current.find(n => n.id === id);
    if (n) n.fixed = true;
  }, []);

  const currentNodes = nodesRef.current;

  return (
    <div className="graph-panel">
      {!embedded && (
        <div className="tree-panel-header">
          <span className="map-header-label">Session Graph</span>
          <div className="graph-toolbar">
            <button
              className={`graph-mode-toggle${mode === "force" ? " active" : ""}`}
              onClick={() => setMode("force")}
              title="Force-directed layout"
            >
              Force
            </button>
            <button
              className={`graph-mode-toggle${mode === "static" ? " active" : ""}`}
              onClick={() => setMode("static")}
              title="Static tree layout"
            >
              Static
            </button>
          </div>
          <button className="tree-panel-close" onClick={onClose} title="Close">
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
              <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
            </svg>
          </button>
        </div>
      )}

      <svg
        ref={svgRef}
        className="graph-svg"
        onWheel={handleWheel}
        onMouseDown={handleBgMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        {/* Background for pan detection */}
        <rect width="100%" height="100%" fill="transparent" />
        <g transform={`translate(${pan.x},${pan.y}) scale(${zoom})`}>
          {/* Edges */}
          {edges.map((e, i) => {
            const src = currentNodes.find(n => n.id === e.source);
            const tgt = currentNodes.find(n => n.id === e.target);
            if (!src || !tgt) return null;
            return (
              <line
                key={i}
                x1={src.x}
                y1={src.y}
                x2={tgt.x}
                y2={tgt.y}
                className="graph-edge"
              />
            );
          })}
          {/* Nodes */}
          {currentNodes.map(n => {
            const sess = sessionMap.get(n.id);
            if (!sess) return null;
            const isSelected = n.id === highlightSessionId;
            const isActive = activeSet.has(n.id);
            const color = agentColor(sess.source);
            const label = sessionLabel(sess, renames);
            return (
              <g
                key={n.id}
                transform={`translate(${n.x},${n.y})`}
                className="graph-node-group"
                onMouseDown={(e) => handleNodeMouseDown(e, n.id)}
                onClick={() => handleNodeClick(n.id)}
                onMouseEnter={(e) => {
                  const rect = svgRef.current?.getBoundingClientRect();
                  if (rect) setTooltip({ x: e.clientX - rect.left, y: e.clientY - rect.top, session: sess });
                }}
                onMouseLeave={() => setTooltip(null)}
              >
                <circle
                  r={n.radius}
                  fill={color}
                  opacity={0.85}
                  stroke={isSelected ? "var(--accent)" : "transparent"}
                  strokeWidth={isSelected ? 2.5 : 0}
                />
                {isActive && (
                  <circle r={n.radius + 3} fill="none" stroke={color} strokeWidth="1" opacity="0.4" className="graph-pulse" />
                )}
                {zoom >= 0.6 && (
                  <text
                    y={n.radius + 12}
                    textAnchor="middle"
                    className="graph-node-label"
                  >
                    {label.length > 18 ? label.slice(0, 16) + "\u2026" : label}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Tooltip */}
      {tooltip && (
        <div
          className="graph-tooltip"
          style={{ left: tooltip.x + 12, top: tooltip.y - 8 }}
        >
          <div className="graph-tooltip-label">{sessionLabel(tooltip.session, renames)}</div>
          <div className="graph-tooltip-meta">
            {tooltip.session.source || "kova"} &middot; {tooltip.session.messageCount || 0} msgs
            {tooltip.session.cwd && <> &middot; {projectKey(tooltip.session)}</>}
          </div>
        </div>
      )}
    </div>
  );
}
