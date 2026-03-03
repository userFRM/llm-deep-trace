"use client";

import { useRef, useEffect, useCallback, useState, useMemo, lazy, Suspense } from "react";
import { useStore, TrashedSession } from "@/lib/store";
import { sessionLabel, relativeTime, copyToClipboard, isShutdownSession, buildResumeCommand } from "@/lib/client-utils";
import { SessionInfo } from "@/lib/types";
import { agentColor, isTrivial, projectKey, buildChildrenMap } from "@/lib/tree-helpers";
import Logo from "./Logo";

const SessionGraph = lazy(() => import("./SessionGraph"));

// ── Context menus ────────────────────────────────────────────────────────────

function ContextMenu({
  x, y, session, isArchived, isStarred, onClose, onDelete, onRename,
}: {
  x: number; y: number; session: SessionInfo; isArchived: boolean; isStarred: boolean;
  onClose: () => void; onDelete: (sessionId: string) => void; onRename: (sessionId: string) => void;
}) {
  const archiveSession = useStore((s) => s.archiveSession);
  const unarchiveSession = useStore((s) => s.unarchiveSession);
  const toggleStarred = useStore((s) => s.toggleStarred);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);

  return (
    <div ref={ref} className="ctx-menu" style={{ top: y, left: x }}>
      <button className="ctx-menu-item"
        onClick={() => { toggleStarred(session.sessionId); onClose(); }}>
        {isStarred ? "Unstar" : "Star"}
      </button>
      <button className="ctx-menu-item"
        onClick={() => { onRename(session.sessionId); onClose(); }}>
        Rename
      </button>
      {isArchived ? (
        <button className="ctx-menu-item"
          onClick={() => { unarchiveSession(session.sessionId); onClose(); }}>
          Unarchive
        </button>
      ) : (
        <button className="ctx-menu-item"
          onClick={() => { archiveSession(session.sessionId); onClose(); }}>
          Archive
        </button>
      )}
      <button className="ctx-menu-item"
        onClick={() => { copyToClipboard(session.sessionId, "Session ID copied"); onClose(); }}>
        Copy ID
      </button>
      {session.filePath && (
        <button className="ctx-menu-item"
          onClick={() => { copyToClipboard(session.filePath!, "Path copied"); onClose(); }}>
          Copy path
        </button>
      )}
      {(() => {
        const resume = buildResumeCommand(session.source || "kova", session.sessionId, session.cwd);
        if (!resume.supported) return null;
        return (
          <>
            <div className="ctx-menu-sep" />
            <button className="ctx-menu-item"
              onClick={() => { copyToClipboard(resume.command, "Resume command copied"); onClose(); }}>
              Resume in terminal
            </button>
            {(session.source === "claude" || session.source === "kova") && (
              <button className="ctx-menu-item"
                onClick={() => {
                  const cmd = buildResumeCommand(session.source || "kova", session.sessionId, session.cwd, { skipPermissions: true });
                  copyToClipboard(cmd.command, "Resume command copied (skip perms)");
                  onClose();
                }}>
                Resume (skip permissions)
              </button>
            )}
          </>
        );
      })()}
      <div className="ctx-menu-sep" />
      <button className="ctx-menu-item ctx-menu-danger"
        onClick={() => { onDelete(session.sessionId); onClose(); }}>
        Delete
      </button>
    </div>
  );
}

function TrashContextMenu({
  x, y, item, onClose,
}: {
  x: number; y: number; item: TrashedSession; onClose: () => void;
}) {
  const restoreFromTrash = useStore((s) => s.restoreFromTrash);
  const permanentDelete = useStore((s) => s.permanentDelete);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);

  return (
    <div ref={ref} className="ctx-menu" style={{ top: y, left: x }}>
      <button className="ctx-menu-item"
        onClick={() => { restoreFromTrash(item.sessionId); onClose(); }}>
        Restore
      </button>
      <div className="ctx-menu-sep" />
      <button className="ctx-menu-item ctx-menu-danger"
        onClick={() => { permanentDelete(item.sessionId); onClose(); }}>
        Delete permanently
      </button>
    </div>
  );
}

// ── TreeNode ─────────────────────────────────────────────────────────────────

function TreeNode({
  session,
  depth,
  childrenMap,
  selectedId,
  activeSet,
  expandedNodes,
  onToggle,
  onSelect,
  onContextMenu,
  onStartRename,
  editingId,
  editValue,
  setEditValue,
  commitRename,
  setEditingId,
}: {
  session: SessionInfo;
  depth: number;
  childrenMap: Map<string, SessionInfo[]>;
  selectedId: string | null;
  activeSet: Set<string>;
  expandedNodes: Set<string>;
  onToggle: (id: string) => void;
  onSelect: (id: string) => void;
  onContextMenu: (e: React.MouseEvent, s: SessionInfo) => void;
  onStartRename: (id: string) => void;
  editingId: string | null;
  editValue: string;
  setEditValue: (v: string) => void;
  commitRename: () => void;
  setEditingId: (id: string | null) => void;
}) {
  const renames = useStore(s => s.sessionRenames);
  const children = childrenMap.get(session.sessionId) || [];
  const hasChildren = children.length > 0;
  const isExpanded = expandedNodes.has(session.sessionId);
  const isSelected = session.sessionId === selectedId;
  const isLive = activeSet.has(session.sessionId);
  const isShutdown = isShutdownSession(session);
  const color = agentColor(session.source);
  const label = sessionLabel(session, renames);
  const isEditing = editingId === session.sessionId;
  const nodeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isSelected && nodeRef.current) {
      nodeRef.current.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [isSelected]);

  return (
    <div className="tree-node">
      <div
        ref={nodeRef}
        className={`tree-node-row${isSelected ? " tree-highlighted" : ""}${isShutdown ? " tree-shutdown" : ""}`}
        style={{ paddingLeft: `${8 + depth * 14}px` }}
        onClick={() => { if (!isEditing) onSelect(session.sessionId); }}
        onContextMenu={(e) => onContextMenu(e, session)}
        title={label}
      >
        {hasChildren ? (
          <span
            className="tree-chevron"
            onClick={(e) => { e.stopPropagation(); onToggle(session.sessionId); }}
          >
            {isExpanded ? "\u25BE" : "\u25B8"}
          </span>
        ) : (
          <span className="tree-chevron-spacer" />
        )}
        <span className="tree-dot" style={{ background: color }} />
        {isEditing ? (
          <input
            className="si-rename-input"
            value={editValue}
            autoFocus
            onChange={(e) => setEditValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitRename();
              if (e.key === "Escape") setEditingId(null);
            }}
            onBlur={() => commitRename()}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <span
            className="tree-label"
            onDoubleClick={(e) => { e.stopPropagation(); onStartRename(session.sessionId); }}
          >
            {label}
          </span>
        )}
        {isLive && <span className="tree-live-dot" />}
        {!session.isSidechain && depth > 0 && (
          <span className="tree-badge">agent</span>
        )}
        {session.isSidechain && session.teamName && (
          <span className="tree-badge tree-badge-team">{session.teamName}</span>
        )}
      </div>
      {hasChildren && isExpanded && (
        <div className="tree-children">
          {children.map(c => (
            <TreeNode
              key={c.sessionId}
              session={c}
              depth={depth + 1}
              childrenMap={childrenMap}
              selectedId={selectedId}
              activeSet={activeSet}
              expandedNodes={expandedNodes}
              onToggle={onToggle}
              onSelect={onSelect}
              onContextMenu={onContextMenu}
              onStartRename={onStartRename}
              editingId={editingId}
              editValue={editValue}
              setEditValue={setEditValue}
              commitRename={commitRename}
              setEditingId={setEditingId}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ── TeamGroup ────────────────────────────────────────────────────────────────

function TeamGroup({
  teamName,
  members,
  depth,
  childrenMap,
  selectedId,
  activeSet,
  expandedNodes,
  onToggle,
  onSelect,
  onContextMenu,
  onStartRename,
  editingId,
  editValue,
  setEditValue,
  commitRename,
  setEditingId,
}: {
  teamName: string;
  members: SessionInfo[];
  depth: number;
  childrenMap: Map<string, SessionInfo[]>;
  selectedId: string | null;
  activeSet: Set<string>;
  expandedNodes: Set<string>;
  onToggle: (id: string) => void;
  onSelect: (id: string) => void;
  onContextMenu: (e: React.MouseEvent, s: SessionInfo) => void;
  onStartRename: (id: string) => void;
  editingId: string | null;
  editValue: string;
  setEditValue: (v: string) => void;
  commitRename: () => void;
  setEditingId: (id: string | null) => void;
}) {
  const realMembers = members.filter(m => !isTrivial(m));
  const closedCount = members.length - realMembers.length;
  const displayMembers = realMembers.length > 0 ? realMembers : members;

  return (
    <div className="tree-team-group">
      <div className="tree-team-header" style={{ paddingLeft: `${8 + depth * 14}px` }}>
        <svg width="10" height="10" viewBox="0 0 14 14" fill="none" style={{ flexShrink: 0 }}>
          <circle cx="5" cy="4" r="2" stroke="#F59E0B" strokeWidth="1.2"/>
          <circle cx="9" cy="4" r="2" stroke="#F59E0B" strokeWidth="1.2"/>
          <path d="M1 12c0-2.2 1.8-4 4-4h4c2.2 0 4 1.8 4 4"
            stroke="#F59E0B" strokeWidth="1.2" strokeLinecap="round"/>
        </svg>
        <span className="tree-team-name">{teamName}</span>
        <span className="tree-badge tree-badge-team">{displayMembers.length}</span>
        {closedCount > 0 && (
          <span className="tree-badge" title={`${closedCount} closed sessions`}>
            +{closedCount}
          </span>
        )}
      </div>
      <div className="tree-children">
        {displayMembers.map(m => (
          <TreeNode
            key={m.sessionId}
            session={m}
            depth={depth + 1}
            childrenMap={childrenMap}
            selectedId={selectedId}
            activeSet={activeSet}
            expandedNodes={expandedNodes}
            onToggle={onToggle}
            onSelect={onSelect}
            onContextMenu={onContextMenu}
            onStartRename={onStartRename}
            editingId={editingId}
            editValue={editValue}
            setEditValue={setEditValue}
            commitRename={commitRename}
            setEditingId={setEditingId}
          />
        ))}
      </div>
    </div>
  );
}

// ── RootTree ─────────────────────────────────────────────────────────────────

function RootTree({
  session,
  childrenMap,
  selectedId,
  activeSet,
  expandedNodes,
  onToggle,
  onSelect,
  onContextMenu,
  onStartRename,
  editingId,
  editValue,
  setEditValue,
  commitRename,
  setEditingId,
}: {
  session: SessionInfo;
  childrenMap: Map<string, SessionInfo[]>;
  selectedId: string | null;
  activeSet: Set<string>;
  expandedNodes: Set<string>;
  onToggle: (id: string) => void;
  onSelect: (id: string) => void;
  onContextMenu: (e: React.MouseEvent, s: SessionInfo) => void;
  onStartRename: (id: string) => void;
  editingId: string | null;
  editValue: string;
  setEditValue: (v: string) => void;
  commitRename: () => void;
  setEditingId: (id: string | null) => void;
}) {
  const children = childrenMap.get(session.sessionId) || [];

  // Separate direct agents from team members
  const direct: SessionInfo[] = [];
  const teamMap = new Map<string, SessionInfo[]>();
  for (const c of children) {
    if (c.isSidechain && c.teamName) {
      const arr = teamMap.get(c.teamName) ?? [];
      arr.push(c);
      teamMap.set(c.teamName, arr);
    } else {
      direct.push(c);
    }
  }

  const hasChildren = direct.length > 0 || teamMap.size > 0;
  const treeProps = {
    childrenMap, selectedId, activeSet, expandedNodes, onToggle, onSelect,
    onContextMenu, onStartRename, editingId, editValue, setEditValue, commitRename, setEditingId,
  };

  return (
    <div className="tree-root-group">
      <TreeNode session={session} depth={0} {...treeProps} />
      {hasChildren && expandedNodes.has(session.sessionId) && (
        <div className="tree-children">
          {direct.map(c => (
            <TreeNode key={c.sessionId} session={c} depth={1} {...treeProps} />
          ))}
          {Array.from(teamMap.entries()).map(([tn, members]) => (
            <TeamGroup key={tn} teamName={tn} members={members} depth={1} {...treeProps} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Sidebar ──────────────────────────────────────────────────────────────────

type SidebarFilter = "all" | "starred" | "archived" | "trash";
type SidebarView = "tree" | "graph";

export default function Sidebar() {
  const sessions = useStore((s) => s.sessions);
  const filteredSessions = useStore((s) => s.filteredSessions);
  const currentSessionId = useStore((s) => s.currentSessionId);
  const sidebarWidth = useStore((s) => s.sidebarWidth);
  const activeSessions = useStore((s) => s.activeSessions);
  const archivedSessionIds = useStore((s) => s.archivedSessionIds);
  const starredSessionIds = useStore((s) => s.starredSessionIds);
  const sidebarGroupBy = useStore((s) => s.sidebarGroupBy);
  const selectedProject = useStore((s) => s.selectedProject);
  const sessionRenames = useStore((s) => s.sessionRenames);
  const trashedSessions = useStore((s) => s.trashedSessions);
  const searchQuery = useStore((s) => s.searchQuery);

  const setCurrentSession = useStore((s) => s.setCurrentSession);
  const setSidebarWidth = useStore((s) => s.setSidebarWidth);
  const deleteSessions = useStore((s) => s.deleteSessions);
  const renameSession = useStore((s) => s.renameSession);
  const setSidebarGroupBy = useStore((s) => s.setSidebarGroupBy);
  const emptyTrash = useStore((s) => s.emptyTrash);

  const sidebarRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; session: SessionInfo } | null>(null);
  const [trashCtx, setTrashCtx] = useState<{ x: number; y: number; item: TrashedSession } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [sidebarFilter, setSidebarFilter] = useState<SidebarFilter>("all");
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  const [collapsedProjects, setCollapsedProjects] = useState<Set<string>>(new Set());
  const [sidebarView, setSidebarView] = useState<SidebarView>("tree");

  const activeSet = useMemo(() => activeSessions, [activeSessions]);

  // Drag-to-resize sidebar
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    dragging.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    const startX = e.clientX;
    const startW = sidebarRef.current?.offsetWidth || 280;
    const onMove = (ev: MouseEvent) => {
      if (!dragging.current) return;
      setSidebarWidth(startW + (ev.clientX - startX));
    };
    const onUp = () => {
      dragging.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }, [setSidebarWidth]);

  const handleSelect = useCallback((id: string) => {
    setCurrentSession(id);
  }, [setCurrentSession]);

  const handleContextMenu = useCallback((e: React.MouseEvent, session: SessionInfo) => {
    e.preventDefault();
    setCtxMenu({ x: e.clientX, y: e.clientY, session });
  }, []);

  const handleDelete = useCallback((sessionId: string) => {
    deleteSessions([sessionId]);
  }, [deleteSessions]);

  const toggleProjectCollapse = useCallback((name: string) => {
    setCollapsedProjects(prev => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name); else next.add(name);
      return next;
    });
  }, []);

  const startRename = useCallback((sessionId: string) => {
    const s = sessions.find(x => x.sessionId === sessionId);
    setEditingId(sessionId);
    setEditValue(s ? sessionLabel(s, sessionRenames) : "");
  }, [sessions, sessionRenames]);

  const commitRename = useCallback(() => {
    if (editingId) {
      renameSession(editingId, editValue);
      setEditingId(null);
    }
  }, [editingId, editValue, renameSession]);

  const toggleExpand = useCallback((id: string) => {
    setExpandedNodes(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  // Filter sessions based on filter chip
  const visibleSessions = useMemo(() => {
    if (sidebarFilter === "starred") {
      return filteredSessions.filter(s => starredSessionIds.has(s.sessionId) && !archivedSessionIds.has(s.sessionId));
    }
    if (sidebarFilter === "archived") {
      return sessions.filter(s => archivedSessionIds.has(s.sessionId));
    }
    // "all" — non-archived
    return filteredSessions.filter(s => !archivedSessionIds.has(s.sessionId));
  }, [sidebarFilter, filteredSessions, sessions, archivedSessionIds, starredSessionIds]);

  // Build tree data
  const { childrenMap, rootSessions, projectGroups } = useMemo(() => {
    return buildChildrenMap(visibleSessions);
  }, [visibleSessions]);

  // Check if current session has children (for graph button)
  const currentHasChildren = currentSessionId
    ? (childrenMap.get(currentSessionId)?.length ?? 0) > 0
    : false;

  // For graph mode — get sessions for current cluster
  const graphSessions = useMemo(() => {
    if (!currentSessionId) return sessions;
    const byId = new Map(sessions.map(s => [s.sessionId, s]));
    const current = byId.get(currentSessionId);
    if (!current) return sessions;
    let root = current;
    while (root.parentSessionId && byId.has(root.parentSessionId)) {
      root = byId.get(root.parentSessionId)!;
    }
    const cluster = new Set<string>([root.sessionId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const s of sessions) {
        if (!cluster.has(s.sessionId) && s.parentSessionId && cluster.has(s.parentSessionId)) {
          cluster.add(s.sessionId);
          changed = true;
        }
      }
    }
    return sessions.filter(s => cluster.has(s.sessionId));
  }, [currentSessionId, sessions]);

  const treeProps = {
    childrenMap, selectedId: currentSessionId, activeSet, expandedNodes,
    onToggle: toggleExpand, onSelect: handleSelect, onContextMenu: handleContextMenu,
    onStartRename: startRename, editingId, editValue, setEditValue, commitRename, setEditingId,
  };

  const renderTrashedItem = (t: TrashedSession) => {
    const label = sessionLabel(t.session, sessionRenames);
    return (
      <div
        key={t.sessionId}
        className="si trashed"
        onContextMenu={(e) => { e.preventDefault(); setTrashCtx({ x: e.clientX, y: e.clientY, item: t }); }}
      >
        <span className="si-dot" />
        <span className="si-label" title={label}>{label}</span>
        <span className="si-meta">{relativeTime(t.deletedAt)}</span>
      </div>
    );
  };

  // By-time grouping
  const timeGroups = useMemo(() => {
    if (sidebarGroupBy !== "time") return null;
    const now = Date.now();
    const groups: { label: string; sessions: SessionInfo[] }[] = [
      { label: "Today", sessions: [] },
      { label: "Yesterday", sessions: [] },
      { label: "This Week", sessions: [] },
      { label: "This Month", sessions: [] },
      { label: "Older", sessions: [] },
    ];
    const day = 86400000;
    for (const s of rootSessions) {
      const age = now - s.lastUpdated;
      if (age < day) groups[0].sessions.push(s);
      else if (age < 2 * day) groups[1].sessions.push(s);
      else if (age < 7 * day) groups[2].sessions.push(s);
      else if (age < 30 * day) groups[3].sessions.push(s);
      else groups[4].sessions.push(s);
    }
    return groups.filter(g => g.sessions.length > 0);
  }, [sidebarGroupBy, rootSessions]);

  return (
    <div
      className="sidebar"
      ref={sidebarRef}
      style={{ width: sidebarWidth, minWidth: sidebarWidth }}
    >
      {/* Header: logo only */}
      <div className="sidebar-header">
        <Logo />
      </div>

      {/* Toolbar: group toggle + filter chips */}
      <div className="sidebar-toolbar">
        <div className="sidebar-toolbar-row">
          <div className="sidebar-group-toggle">
            <button
              className={`sidebar-toggle-btn${sidebarGroupBy === "project" ? " active" : ""}`}
              onClick={() => setSidebarGroupBy("project")}
            >
              By Project
            </button>
            <button
              className={`sidebar-toggle-btn${sidebarGroupBy === "time" ? " active" : ""}`}
              onClick={() => setSidebarGroupBy("time")}
            >
              By Time
            </button>
          </div>
          <div className="sidebar-collapse-btns">
            <button
              className="panel-icon-btn"
              title="Collapse all"
              onClick={() => {
                const allKeys = sidebarGroupBy === "time" && timeGroups
                  ? timeGroups.map(g => g.label)
                  : projectGroups.map(([name]) => name);
                setCollapsedProjects(new Set(allKeys));
                setExpandedNodes(new Set());
              }}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" style={{ transform: "rotate(180deg) scaleX(-1)" }}>
                <path d="M9 9H4v1h5V9z" fill="currentColor"/>
                <path fillRule="evenodd" clipRule="evenodd" d="M5 3l1-1h7l1 1v7l-1 1h-2v2l-1 1H3l-1-1V6l1-1h2V3zm1 2h4l1 1v4h2V3H6v2zm4 1H3v7h7V6z" fill="currentColor"/>
              </svg>
            </button>
            <button
              className="panel-icon-btn"
              title="Expand all"
              onClick={() => {
                setCollapsedProjects(new Set());
                const allIds = new Set(sessions.map(s => s.sessionId));
                setExpandedNodes(allIds);
              }}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <path d="M9 9H4v1h5V9z" fill="currentColor"/>
                <path d="M7 12V7H6v5h1z" fill="currentColor"/>
                <path fillRule="evenodd" clipRule="evenodd" d="M5 3l1-1h7l1 1v7l-1 1h-2v2l-1 1H3l-1-1V6l1-1h2V3zm1 2h4l1 1v4h2V3H6v2zm4 1H3v7h7V6z" fill="currentColor"/>
              </svg>
            </button>
          </div>
        </div>
        <div className="sidebar-filter-chips">
          {(["all", "starred", "archived", "trash"] as SidebarFilter[]).map(f => (
            <button
              key={f}
              className={`sidebar-chip${sidebarFilter === f ? " active" : ""}`}
              onClick={() => setSidebarFilter(f)}
            >
              {f === "all" ? "All" : f === "starred" ? "\u2605" : f === "archived" ? "Archive" : "Trash"}
            </button>
          ))}
          {sidebarView === "graph" && (
            <button
              className="sidebar-chip"
              onClick={() => setSidebarView("tree")}
              title="Back to tree"
            >
              <svg width="10" height="10" viewBox="0 0 14 14" fill="none">
                <path d="M9 2L4 7l5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
              Tree
            </button>
          )}
          {sidebarView === "tree" && currentHasChildren && (
            <button
              className="sidebar-chip"
              onClick={() => setSidebarView("graph")}
              title="Graph view"
            >
              <svg width="10" height="10" viewBox="0 0 16 16" fill="none">
                <circle cx="4" cy="8" r="2" stroke="currentColor" strokeWidth="1.2"/>
                <circle cx="12" cy="4" r="2" stroke="currentColor" strokeWidth="1.2"/>
                <circle cx="12" cy="12" r="2" stroke="currentColor" strokeWidth="1.2"/>
                <line x1="6" y1="7.2" x2="10" y2="4.8" stroke="currentColor" strokeWidth="1"/>
                <line x1="6" y1="8.8" x2="10" y2="11.2" stroke="currentColor" strokeWidth="1"/>
              </svg>
              Graph
            </button>
          )}
        </div>
      </div>

      {/* Main content */}
      {sidebarView === "graph" ? (
        <div className="sidebar-graph">
          <Suspense fallback={<div className="session-list-empty"><div className="spinner" style={{ width: 12, height: 12 }} /> Loading&hellip;</div>}>
            <SessionGraph
              allSessions={graphSessions}
              activeSessions={activeSessions}
              highlightSessionId={currentSessionId ?? undefined}
              selectedProject={selectedProject}
              onNavigateSession={handleSelect}
              onClose={() => setSidebarView("tree")}
              embedded
            />
          </Suspense>
        </div>
      ) : sidebarFilter === "trash" ? (
        <div className="sidebar-tree scroller">
          {trashedSessions.length === 0 ? (
            <div className="session-list-empty">Trash is empty</div>
          ) : (
            <>
              <div className="sidebar-trash-header">
                <span className="sidebar-trash-count">{trashedSessions.length} item{trashedSessions.length !== 1 ? "s" : ""}</span>
                <button className="sidebar-trash-empty" onClick={emptyTrash}>Empty</button>
              </div>
              {trashedSessions.map(renderTrashedItem)}
            </>
          )}
        </div>
      ) : (
        <div className="sidebar-tree scroller">
          {visibleSessions.length === 0 ? (
            <div className="session-list-empty">
              {searchQuery ? "No matches" : sidebarFilter === "starred" ? "No starred sessions" : sidebarFilter === "archived" ? "No archived sessions" : "No sessions"}
            </div>
          ) : sidebarGroupBy === "time" && timeGroups ? (
            timeGroups.map(group => {
              const collapsed = collapsedProjects.has(group.label);
              return (
              <div key={group.label} className="tree-project-group">
                <div className="tree-project-header" onClick={() => toggleProjectCollapse(group.label)} style={{ cursor: "pointer" }}>
                  <span className={`tree-project-chevron${collapsed ? "" : " open"}`}>
                    <svg width="8" height="8" viewBox="0 0 16 16" fill="none">
                      <path d="M6 3l5 5-5 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className="tree-project-name">{group.label}</span>
                  <span className="tree-project-count">{group.sessions.length}</span>
                </div>
                {!collapsed && group.sessions.map(root => (
                  <RootTree key={root.sessionId} session={root} {...treeProps} />
                ))}
              </div>
              );
            })
          ) : (
            projectGroups.map(([projName, roots]) => {
              const collapsed = collapsedProjects.has(projName);
              return (
              <div key={projName} className="tree-project-group">
                <div className="tree-project-header" onClick={() => toggleProjectCollapse(projName)} style={{ cursor: "pointer" }}>
                  <span className={`tree-project-chevron${collapsed ? "" : " open"}`}>
                    <svg width="8" height="8" viewBox="0 0 16 16" fill="none">
                      <path d="M6 3l5 5-5 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <svg width="10" height="10" viewBox="0 0 14 14" fill="none" style={{ flexShrink: 0, opacity: 0.6 }}>
                    <rect x="1" y="4" width="12" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.2"/>
                    <path d="M1 7h12" stroke="currentColor" strokeWidth="1" opacity="0.5"/>
                    <path d="M4 4V2.5A1.5 1.5 0 015.5 1h3A1.5 1.5 0 0110 2.5V4" stroke="currentColor" strokeWidth="1.2"/>
                  </svg>
                  <span className="tree-project-name">{projName}</span>
                  <span className="tree-project-count">{roots.length}</span>
                </div>
                {!collapsed && roots.map(root => (
                  <RootTree key={root.sessionId} session={root} {...treeProps} />
                ))}
              </div>
              );
            })
          )}
        </div>
      )}

      {/* Context menu */}
      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          session={ctxMenu.session}
          isArchived={archivedSessionIds.has(ctxMenu.session.sessionId)}
          isStarred={starredSessionIds.has(ctxMenu.session.sessionId)}
          onClose={() => setCtxMenu(null)}
          onDelete={handleDelete}
          onRename={startRename}
        />
      )}

      {/* Trash context menu */}
      {trashCtx && (
        <TrashContextMenu
          x={trashCtx.x}
          y={trashCtx.y}
          item={trashCtx.item}
          onClose={() => setTrashCtx(null)}
        />
      )}

      {/* Drag handle */}
      <div className="sidebar-resize-handle" onMouseDown={handleMouseDown} />
    </div>
  );
}
