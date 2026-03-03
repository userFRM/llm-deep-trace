"use client";

import { create } from "zustand";
import { SessionInfo, RawEntry, NormalizedMessage, BlockColors, AppSettings, DEFAULT_BLOCK_COLORS, DEFAULT_SETTINGS } from "./types";
import { normalizeEntries } from "./normalizers";

export type BlockCategory = "thinking" | "exec" | "file" | "web" | "browser" | "msg" | "agent" | "user-msg" | "asst-text";

export type SidebarGroupBy = "project" | "time";

export type MsgLayout = "bubbles" | "cards" | "terminal" | "stream";

export type BlockExpansion = Record<BlockCategory, boolean>;

export interface PinnedBlock {
  blockId: string;    // unique within session, e.g. "thinking-5-0", "tool-5-2", "user-3"
  msgIndex: number;   // which message in the conversation
  blockType: string;  // "thinking" | "exec" | "file" | "web" | "browser" | "msg" | "agent" | "user-msg" | "asst-text"
  preview: string;    // truncated content for the strip
}

interface AppState {
  sessions: SessionInfo[];
  filteredSessions: SessionInfo[];
  currentSessionId: string | null;
  navHistory: string[];
  navIndex: number;
  deletedSessionIds: Set<string>;  // tombstone — SSE can't resurrect deleted sessions
  undoStack: Array<{ type: "delete"; sessions: Array<{ sessionId: string; filePath: string; session: import("./types").SessionInfo }> }>;
  currentMessages: NormalizedMessage[];
  rawEntries: RawEntry[];
  loading: boolean;
  sseConnected: boolean;
  searchQuery: string;
  sourceFilters: Record<string, boolean>;
  expandedGroups: Set<string>;
  allThinkingExpanded: boolean;
  blockExpansion: BlockExpansion;
  theme: string;
  sidebarWidth: number;
  settingsOpen: boolean;
  blockColors: BlockColors;
  settings: AppSettings;
  scrollTargetIndex: number | null;
  archivedSessionIds: Set<string>;
  sidebarTab: "browse" | "analytics";
  activeSessions: Set<string>;
  hiddenBlockTypes: Set<BlockCategory>;
  starredSessionIds: Set<string>;
  pinnedBlocks: Record<string, PinnedBlock[]>;
  selectedProject: string | null;
  sidebarGroupBy: SidebarGroupBy;
  sessionRenames: Record<string, string>;
  trashedSessions: TrashedSession[];
  msgLayout: MsgLayout;

  setSessions: (sessions: SessionInfo[]) => void;
  setCurrentSession: (id: string | null) => void;
  navBack: () => void;
  navForward: () => void;
  undoLast: () => Promise<void>;
  setMessages: (entries: RawEntry[]) => void;
  setLoading: (loading: boolean) => void;
  setSseConnected: (connected: boolean) => void;
  setSearchQuery: (query: string) => void;
  toggleSourceFilter: (source: string) => void;
  toggleGroupExpanded: (sessionId: string) => void;
  expandAllGroups: () => void;
  collapseAllGroups: () => void;
  toggleAllThinking: () => void;
  toggleBlockExpansion: (category: BlockCategory) => void;
  setTheme: (theme: string) => void;
  setSidebarWidth: (w: number) => void;
  setSettingsOpen: (open: boolean) => void;
  setBlockColor: (key: keyof BlockColors, color: string) => void;
  resetBlockColor: (key: keyof BlockColors) => void;
  setSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  setScrollTargetIndex: (idx: number | null) => void;
  archiveSession: (sessionId: string) => void;
  unarchiveSession: (sessionId: string) => void;
  deleteSessions: (sessionIds: string[]) => Promise<void>;
  setSidebarTab: (tab: "browse" | "analytics") => void;
  setActiveSessions: (ids: Set<string>) => void;
  toggleHiddenBlockType: (cat: BlockCategory) => void;
  toggleStarred: (sessionId: string) => void;
  togglePinBlock: (sessionId: string, block: PinnedBlock) => void;
  setSelectedProject: (key: string | null) => void;
  setSidebarGroupBy: (mode: SidebarGroupBy) => void;
  renameSession: (sessionId: string, name: string) => void;
  clearRename: (sessionId: string) => void;
  restoreFromTrash: (sessionId: string) => Promise<void>;
  permanentDelete: (sessionId: string) => Promise<void>;
  emptyTrash: () => Promise<void>;
  setMsgLayout: (layout: MsgLayout) => void;
  initFromLocalStorage: () => void;
  applyFilter: () => void;
}

function loadExpandedGroups(): Set<string> {
  try {
    const raw = localStorage.getItem("llm-deep-trace-expanded");
    if (raw) return new Set(JSON.parse(raw));
  } catch { /* ignore */ }
  return new Set();
}

function saveExpandedGroups(groups: Set<string>) {
  try {
    localStorage.setItem("llm-deep-trace-expanded", JSON.stringify([...groups]));
  } catch { /* ignore */ }
}

function loadBlockColors(): BlockColors {
  try {
    const raw = localStorage.getItem("llm-deep-trace-block-colors");
    if (raw) return { ...DEFAULT_BLOCK_COLORS, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return { ...DEFAULT_BLOCK_COLORS };
}

function saveBlockColors(colors: BlockColors) {
  try {
    localStorage.setItem("llm-deep-trace-block-colors", JSON.stringify(colors));
  } catch { /* ignore */ }
}

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem("llm-deep-trace-settings");
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return { ...DEFAULT_SETTINGS };
}

function saveSettings(settings: AppSettings) {
  try {
    localStorage.setItem("llm-deep-trace-settings", JSON.stringify(settings));
  } catch { /* ignore */ }
}

function loadSidebarWidth(): number {
  try {
    const raw = localStorage.getItem("llm-deep-trace-sidebar-w");
    if (raw) {
      const w = parseInt(raw, 10);
      if (w >= 200 && w <= 480) return w;
    }
  } catch { /* ignore */ }
  return 280;
}

function loadArchivedIds(): Set<string> {
  try {
    const raw = localStorage.getItem("llm-deep-trace-archived");
    if (raw) return new Set(JSON.parse(raw));
  } catch { /* ignore */ }
  return new Set();
}

function saveArchivedIds(ids: Set<string>) {
  try {
    localStorage.setItem("llm-deep-trace-archived", JSON.stringify([...ids]));
  } catch { /* ignore */ }
}

function loadHiddenBlockTypes(): Set<BlockCategory> {
  try {
    const raw = localStorage.getItem("llm-deep-trace-hidden-blocks");
    if (raw) return new Set(JSON.parse(raw) as BlockCategory[]);
  } catch { /* ignore */ }
  return new Set();
}

function saveHiddenBlockTypes(types: Set<BlockCategory>) {
  try {
    localStorage.setItem("llm-deep-trace-hidden-blocks", JSON.stringify([...types]));
  } catch { /* ignore */ }
}

function loadStarred(): Set<string> {
  try {
    const raw = localStorage.getItem("llm-deep-trace-starred");
    if (raw) return new Set(JSON.parse(raw));
  } catch { /* ignore */ }
  return new Set();
}
function saveStarred(ids: Set<string>) {
  try { localStorage.setItem("llm-deep-trace-starred", JSON.stringify([...ids])); } catch { /* ignore */ }
}

function loadSessionRenames(): Record<string, string> {
  try {
    const raw = localStorage.getItem("llm-deep-trace-renames");
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return {};
}
function saveSessionRenames(renames: Record<string, string>) {
  try { localStorage.setItem("llm-deep-trace-renames", JSON.stringify(renames)); } catch { /* ignore */ }
}

export interface TrashedSession {
  sessionId: string;
  filePath: string;
  session: SessionInfo;
  deletedAt: number;
}

function loadTrashedSessions(): TrashedSession[] {
  try {
    const raw = localStorage.getItem("llm-deep-trace-trash");
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return [];
}
function saveTrashedSessions(items: TrashedSession[]) {
  try { localStorage.setItem("llm-deep-trace-trash", JSON.stringify(items.slice(-50))); } catch { /* ignore */ }
}

function loadPinnedBlocks(): Record<string, PinnedBlock[]> {
  try {
    const raw = localStorage.getItem("llm-deep-trace-pinned");
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return {};
}
function savePinnedBlocks(pins: Record<string, PinnedBlock[]>) {
  try { localStorage.setItem("llm-deep-trace-pinned", JSON.stringify(pins)); } catch { /* ignore */ }
}

function buildGroupedSessions(list: SessionInfo[]): SessionInfo[] {
  const childrenOf = new Map<string, SessionInfo[]>();
  const childIds = new Set<string>();

  for (const s of list) {
    const isKovaSubagent = s.key?.startsWith("agent:main:subagent:");
    const parentId = s.parentSessionId || (isKovaSubagent ? "__main__" : null);
    if (parentId) {
      if (!childrenOf.has(parentId)) childrenOf.set(parentId, []);
      childrenOf.get(parentId)!.push(s);
      childIds.add(s.sessionId);
    }
  }

  const mainSess = list.find((s) => s.key === "agent:main:main");
  if (mainSess && childrenOf.has("__main__")) {
    childrenOf.set(mainSess.sessionId, [
      ...(childrenOf.get(mainSess.sessionId) || []),
      ...childrenOf.get("__main__")!,
    ]);
    childrenOf.delete("__main__");
  }

  const result: SessionInfo[] = [];
  const added = new Set<string>();

  for (const s of list) {
    if (added.has(s.sessionId) || childIds.has(s.sessionId)) continue;
    result.push(s);
    added.add(s.sessionId);
    const children = childrenOf.get(s.sessionId) || [];
    children.sort((a, b) => (b.lastUpdated || 0) - (a.lastUpdated || 0));
    for (const c of children) {
      if (!added.has(c.sessionId)) {
        result.push(c);
        added.add(c.sessionId);
      }
    }
  }

  for (const s of list) {
    if (!added.has(s.sessionId)) {
      result.push(s);
      added.add(s.sessionId);
    }
  }
  return result;
}

const DEFAULT_SOURCE_FILTERS: Record<string, boolean> = {
  kova: true,
  claude: true,
  codex: true,
  kimi: true,
  gemini: true,
  copilot: true,
  factory: true,
  opencode: true,
  aider: true,
  continue: true,
  cursor: true,
};

export const useStore = create<AppState>((set, get) => ({
  sessions: [],
  filteredSessions: [],
  currentSessionId: null,
  navHistory: [],
  navIndex: -1,
  deletedSessionIds: new Set<string>(),
  undoStack: [],
  currentMessages: [],
  rawEntries: [],
  loading: false,
  sseConnected: false,
  searchQuery: "",
  sourceFilters: { ...DEFAULT_SOURCE_FILTERS },
  expandedGroups: new Set<string>(),
  allThinkingExpanded: false,
  blockExpansion: { thinking: false, exec: false, file: false, web: false, browser: false, msg: false, agent: false, "user-msg": false, "asst-text": false },
  theme: "system",
  sidebarWidth: 280,
  settingsOpen: false,
  blockColors: { ...DEFAULT_BLOCK_COLORS },
  settings: { ...DEFAULT_SETTINGS },
  scrollTargetIndex: null,
  archivedSessionIds: new Set<string>(),
  sidebarTab: "browse",
  activeSessions: new Set<string>(),
  hiddenBlockTypes: new Set<BlockCategory>(),
  starredSessionIds: new Set<string>(),
  pinnedBlocks: {},
  selectedProject: null,
  sidebarGroupBy: "project",
  sessionRenames: {},
  trashedSessions: [],
  msgLayout: "cards",

  setSessions: (sessions) => {
    // Filter out tombstoned sessions — SSE must not resurrect deleted sessions
    const { deletedSessionIds } = get();
    const live = deletedSessionIds.size > 0
      ? sessions.filter(s => !deletedSessionIds.has(s.sessionId))
      : sessions;

    live.sort((a, b) => {
      if (a.isActive && !a.isDeleted && !(b.isActive && !b.isDeleted)) return -1;
      if (b.isActive && !b.isDeleted && !(a.isActive && !a.isDeleted)) return 1;
      return (b.lastUpdated || 0) - (a.lastUpdated || 0);
    });

    // Detect active sessions (modified in last 60s)
    const now = Date.now();
    const active = new Set<string>();
    for (const s of live) {
      if (s.lastUpdated && now - s.lastUpdated < 60000) {
        active.add(s.sessionId);
      }
    }

    set({ sessions: live, activeSessions: active });
    get().applyFilter();
  },

  setCurrentSession: (id) => {
    if (!id) { set({ currentSessionId: null }); return; }
    const { navHistory, navIndex } = get();
    // Don't push duplicate consecutive entries
    if (navHistory[navIndex] === id) { set({ currentSessionId: id }); return; }
    const next = navHistory.slice(0, navIndex + 1);
    next.push(id);
    // Cap history at 100
    if (next.length > 100) next.shift();
    set({ currentSessionId: id, navHistory: next, navIndex: next.length - 1 });
  },

  navBack: () => {
    const { navHistory, navIndex } = get();
    if (navIndex <= 0) return;
    const idx = navIndex - 1;
    set({ currentSessionId: navHistory[idx], navIndex: idx });
  },

  navForward: () => {
    const { navHistory, navIndex } = get();
    if (navIndex >= navHistory.length - 1) return;
    const idx = navIndex + 1;
    set({ currentSessionId: navHistory[idx], navIndex: idx });
  },

  undoLast: async () => {
    const { undoStack, sessions, deletedSessionIds, trashedSessions } = get();
    if (!undoStack.length) return;
    const top = undoStack[undoStack.length - 1];
    const nextStack = undoStack.slice(0, -1);
    if (top.type === "delete") {
      // Remove from tombstone so SSE can resurface them after restore
      const newTombstone = new Set(deletedSessionIds);
      for (const e of top.sessions) newTombstone.delete(e.sessionId);

      // Remove from trash list
      const restoredIds = new Set(top.sessions.map(e => e.sessionId));
      const newTrash = trashedSessions.filter(t => !restoredIds.has(t.sessionId));

      // Restore sessions in store immediately
      const restored = top.sessions.map(e => e.session);
      set({ sessions: [...sessions, ...restored], deletedSessionIds: newTombstone, undoStack: nextStack, trashedSessions: newTrash });
      saveTrashedSessions(newTrash);
      get().applyFilter();
      // Call restore API for each file
      await Promise.allSettled(
        top.sessions.map(e =>
          fetch(`/api/sessions/${e.sessionId}/restore`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ filePath: e.filePath }),
          })
        )
      );
    }
  },

  setMessages: (entries) => {
    entries.sort((a, b) => {
      const ta = a.timestamp ? new Date(a.timestamp).getTime() : 0;
      const tb = b.timestamp ? new Date(b.timestamp).getTime() : 0;
      return ta - tb;
    });
    const normalized = normalizeEntries(entries);
    set({ rawEntries: entries, currentMessages: normalized });
  },

  setLoading: (loading) => set({ loading }),
  setSseConnected: (connected) => set({ sseConnected: connected }),

  setSearchQuery: (query) => {
    set({ searchQuery: query });
    get().applyFilter();
  },

  toggleSourceFilter: (source) => {
    const filters = { ...get().sourceFilters };
    filters[source] = !filters[source];
    set({ sourceFilters: filters });
    get().applyFilter();
  },

  toggleGroupExpanded: (sessionId) => {
    const expanded = new Set(get().expandedGroups);
    if (expanded.has(sessionId)) expanded.delete(sessionId);
    else expanded.add(sessionId);
    set({ expandedGroups: expanded });
    // Not persisted — groups always start collapsed on load
  },

  expandAllGroups: () => {
    const parentIds = new Set<string>();
    for (const s of get().sessions) {
      if (s.parentSessionId) parentIds.add(s.parentSessionId);
      if (s.hasSubagents) parentIds.add(s.sessionId);
      if (s.key?.startsWith("agent:main:subagent:")) {
        const main = get().sessions.find((p) => p.key === "agent:main:main");
        if (main) parentIds.add(main.sessionId);
      }
    }
    set({ expandedGroups: parentIds });
  },

  collapseAllGroups: () => {
    set({ expandedGroups: new Set() });
  },

  toggleAllThinking: () => {
    const newVal = !get().allThinkingExpanded;
    const expansion = { ...get().blockExpansion, thinking: newVal };
    set({ allThinkingExpanded: newVal, blockExpansion: expansion });
  },

  toggleBlockExpansion: (category) => {
    const expansion = { ...get().blockExpansion };
    expansion[category] = !expansion[category];
    if (category === "thinking") {
      set({ blockExpansion: expansion, allThinkingExpanded: expansion.thinking });
    } else {
      set({ blockExpansion: expansion });
    }
  },

  setTheme: (theme) => {
    set({ theme });
    const root = document.documentElement;
    root.classList.remove("theme-dim", "theme-light");
    let effective = theme;
    if (theme === "system") {
      effective = window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    }
    if (effective === "light") root.classList.add("theme-light");
    try {
      localStorage.setItem("deep-trace-theme", theme);
    } catch {
      // ignore
    }
  },

  setSidebarWidth: (w) => {
    const clamped = Math.max(200, Math.min(480, w));
    set({ sidebarWidth: clamped });
    try {
      localStorage.setItem("llm-deep-trace-sidebar-w", String(clamped));
    } catch { /* ignore */ }
  },

  setSettingsOpen: (open) => set({ settingsOpen: open }),

  setScrollTargetIndex: (idx) => set({ scrollTargetIndex: idx }),

  setBlockColor: (key, color) => {
    const colors = { ...get().blockColors, [key]: color };
    set({ blockColors: colors });
    saveBlockColors(colors);
  },

  resetBlockColor: (key) => {
    const colors = { ...get().blockColors, [key]: DEFAULT_BLOCK_COLORS[key] };
    set({ blockColors: colors });
    saveBlockColors(colors);
  },

  setSetting: (key, value) => {
    const settings = { ...get().settings, [key]: value };
    set({ settings });
    saveSettings(settings);
  },

  archiveSession: (sessionId) => {
    const ids = new Set(get().archivedSessionIds);
    ids.add(sessionId);
    const update: Partial<ReturnType<typeof get>> = { archivedSessionIds: ids };
    if (get().currentSessionId === sessionId) update.currentSessionId = null;
    set(update);
    saveArchivedIds(ids);
    get().applyFilter();
  },

  unarchiveSession: (sessionId) => {
    const ids = new Set(get().archivedSessionIds);
    ids.delete(sessionId);
    set({ archivedSessionIds: ids });
    saveArchivedIds(ids);
    get().applyFilter();
  },

  deleteSessions: async (sessionIds) => {
    const { sessions, currentSessionId, undoStack, deletedSessionIds, trashedSessions } = get();
    const toDelete = new Set(sessionIds);
    const targets = sessions.filter((s) => toDelete.has(s.sessionId));

    // Push to undo stack before removing
    const undoEntry = {
      type: "delete" as const,
      sessions: targets
        .filter(s => s.filePath)
        .map(s => ({ sessionId: s.sessionId, filePath: s.filePath!, session: s })),
    };

    // Push to trash list
    const now = Date.now();
    const newTrash: TrashedSession[] = [
      ...trashedSessions,
      ...targets
        .filter(s => s.filePath)
        .map(s => ({ sessionId: s.sessionId, filePath: s.filePath!, session: s, deletedAt: now })),
    ];

    // Add to tombstone FIRST so any in-flight SSE update can't resurrect them
    const newTombstone = new Set(deletedSessionIds);
    for (const id of sessionIds) newTombstone.add(id);

    // Remove from store immediately
    const next = sessions.filter((s) => !toDelete.has(s.sessionId));
    set({ sessions: next, deletedSessionIds: newTombstone, undoStack: [...undoStack.slice(-19), undoEntry], trashedSessions: newTrash });
    saveTrashedSessions(newTrash);

    // If the currently-viewed session was deleted, clear the panel
    if (currentSessionId && toDelete.has(currentSessionId)) {
      set({ currentSessionId: null, currentMessages: [] });
    }

    get().applyFilter();

    // Fire DELETE requests for each session that has a filePath
    await Promise.allSettled(
      targets
        .filter(s => s.filePath)
        .map((s) =>
          fetch(`/api/sessions/${s.sessionId}`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ filePath: s.filePath }),
          })
        )
    );
  },

  setSidebarTab: (tab) => {
    set({ sidebarTab: tab });
  },

  setActiveSessions: (ids) => set({ activeSessions: ids }),
  toggleHiddenBlockType: (cat) => {
    const next = new Set(get().hiddenBlockTypes);
    if (next.has(cat)) next.delete(cat); else next.add(cat);
    set({ hiddenBlockTypes: next });
    saveHiddenBlockTypes(next);
  },
  toggleStarred: (sessionId) => {
    const next = new Set(get().starredSessionIds);
    if (next.has(sessionId)) next.delete(sessionId); else next.add(sessionId);
    set({ starredSessionIds: next });
    saveStarred(next);
    get().applyFilter();
  },
  setSelectedProject: (key) => set({ selectedProject: key }),
  setSidebarGroupBy: (mode) => {
    set({ sidebarGroupBy: mode });
    try { localStorage.setItem("sidebarGroupBy", mode); } catch { /* ignore */ }
  },
  renameSession: (sessionId, name) => {
    const next = { ...get().sessionRenames };
    if (!name.trim()) delete next[sessionId];
    else next[sessionId] = name;
    set({ sessionRenames: next });
    saveSessionRenames(next);
    get().applyFilter();
  },
  clearRename: (sessionId) => {
    const next = { ...get().sessionRenames };
    delete next[sessionId];
    set({ sessionRenames: next });
    saveSessionRenames(next);
    get().applyFilter();
  },
  restoreFromTrash: async (sessionId) => {
    const { trashedSessions, sessions, deletedSessionIds } = get();
    const item = trashedSessions.find(t => t.sessionId === sessionId);
    if (!item) return;
    const newTrash = trashedSessions.filter(t => t.sessionId !== sessionId);
    const newTombstone = new Set(deletedSessionIds);
    newTombstone.delete(sessionId);
    set({ trashedSessions: newTrash, sessions: [...sessions, item.session], deletedSessionIds: newTombstone });
    saveTrashedSessions(newTrash);
    get().applyFilter();
    await fetch(`/api/sessions/${sessionId}/restore`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filePath: item.filePath }),
    }).catch(() => {});
  },
  permanentDelete: async (sessionId) => {
    const { trashedSessions } = get();
    const item = trashedSessions.find(t => t.sessionId === sessionId);
    if (!item) return;
    const newTrash = trashedSessions.filter(t => t.sessionId !== sessionId);
    set({ trashedSessions: newTrash });
    saveTrashedSessions(newTrash);
    await fetch(`/api/sessions/${sessionId}/permanent-delete`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filePath: item.filePath }),
    }).catch(() => {});
  },
  emptyTrash: async () => {
    const { trashedSessions } = get();
    set({ trashedSessions: [] });
    saveTrashedSessions([]);
    await Promise.allSettled(
      trashedSessions.map(item =>
        fetch(`/api/sessions/${item.sessionId}/permanent-delete`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filePath: item.filePath }),
        })
      )
    );
  },
  setMsgLayout: (layout) => {
    set({ msgLayout: layout });
    try { localStorage.setItem("llm-deep-trace-msg-layout", layout); } catch { /* ignore */ }
  },
  togglePinBlock: (sessionId, block) => {
    const current = get().pinnedBlocks;
    const arr = [...(current[sessionId] || [])];
    const idx = arr.findIndex(b => b.blockId === block.blockId);
    if (idx >= 0) arr.splice(idx, 1); else arr.push(block);
    const next = { ...current, [sessionId]: arr };
    set({ pinnedBlocks: next });
    savePinnedBlocks(next);
    get().applyFilter();
  },

  initFromLocalStorage: () => {
    let groupBy: SidebarGroupBy = "project";
    try {
      const raw = localStorage.getItem("sidebarGroupBy");
      if (raw === "time" || raw === "project") groupBy = raw;
    } catch { /* ignore */ }
    let msgLayout: MsgLayout = "cards";
    try {
      const raw = localStorage.getItem("llm-deep-trace-msg-layout");
      if (raw === "bubbles" || raw === "cards" || raw === "terminal" || raw === "stream") msgLayout = raw;
    } catch { /* ignore */ }
    set({
      expandedGroups: new Set(), // always start collapsed
      settings: { ...loadSettings(), autoExpandToolCalls: false }, // blocks always collapsed by default
      blockColors: loadBlockColors(),
      sidebarWidth: loadSidebarWidth(),
      archivedSessionIds: loadArchivedIds(),
      hiddenBlockTypes: loadHiddenBlockTypes(),
      starredSessionIds: loadStarred(),
      pinnedBlocks: loadPinnedBlocks(),
      sessionRenames: loadSessionRenames(),
      trashedSessions: loadTrashedSessions(),
      sidebarGroupBy: groupBy,
      msgLayout,
    });
  },

  applyFilter: () => {
    const { sessions, searchQuery, sourceFilters } = get();
    const q = searchQuery.toLowerCase().trim();
    const filtered = sessions.filter((s) => {
      const src = s.source || "kova";
      if (sourceFilters[src] === false) return false;
      if (!q) return true;
      const label = (s.label || s.title || s.key || "").toLowerCase();
      const preview = (s.preview || "").toLowerCase();
      const key = (s.key || "").toLowerCase();
      const id = (s.sessionId || "").toLowerCase();
      return label.includes(q) || preview.includes(q) || key.includes(q) || id.includes(q);
    });
    const grouped = q ? filtered : buildGroupedSessions(filtered);
    set({ filteredSessions: grouped });
  },
}));
