import { SessionInfo } from "./types";

// ── Agent colors ─────────────────────────────────────────────────────────────

export const agentColors: Record<string, string> = {
  kova: "#9B72EF", claude: "#9B72EF", codex: "#22C55E",
  kimi: "#F59E0B", gemini: "#3B82F6", opencode: "#14B8A6",
  aider: "#EC4899", continue: "#8B5CF6", cursor: "#6366F1", copilot: "#64748B",
};

export const agentColor = (src?: string) => agentColors[src || "kova"] ?? "#9B72EF";

// ── Trivial session filter ───────────────────────────────────────────────────

export const TRIVIAL_THRESHOLD = 2;
export const isTrivial = (s: SessionInfo) => (s.messageCount || 0) <= TRIVIAL_THRESHOLD;

// ── Project key ──────────────────────────────────────────────────────────────

export function projectKey(s: SessionInfo): string {
  if (s.cwd) {
    const parts = s.cwd.split("/").filter(Boolean);
    return parts[parts.length - 1] || "workspace";
  }
  if (s.source && s.source !== "claude") return s.source;
  return "other";
}

// ── Build children map + roots + project groups ──────────────────────────────

export function buildChildrenMap(sessions: SessionInfo[]) {
  const byId = new Map(sessions.map(s => [s.sessionId, s]));
  const childrenMap = new Map<string, SessionInfo[]>();

  for (const s of sessions) {
    if (s.parentSessionId && byId.has(s.parentSessionId)) {
      const arr = childrenMap.get(s.parentSessionId) ?? [];
      arr.push(s);
      childrenMap.set(s.parentSessionId, arr);
    }
  }

  // Deduplicate + sort children by startedAt
  for (const [, ch] of childrenMap) {
    const seen = new Set<string>();
    const deduped = ch.filter(s => {
      if (seen.has(s.sessionId)) return false;
      seen.add(s.sessionId);
      return true;
    });
    deduped.sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));
    childrenMap.set(ch[0]?.parentSessionId || "", deduped);
  }

  // Fix: re-set with correct parent key
  const fixed = new Map<string, SessionInfo[]>();
  for (const s of sessions) {
    if (s.parentSessionId && byId.has(s.parentSessionId)) {
      if (!fixed.has(s.parentSessionId)) fixed.set(s.parentSessionId, []);
    }
  }
  for (const s of sessions) {
    if (s.parentSessionId && fixed.has(s.parentSessionId)) {
      const arr = fixed.get(s.parentSessionId)!;
      if (!arr.some(x => x.sessionId === s.sessionId)) arr.push(s);
    }
  }
  for (const [, arr] of fixed) {
    arr.sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));
  }

  // Root sessions (no parent or parent not in dataset)
  const seenRoots = new Set<string>();
  const rootSessions: SessionInfo[] = [];
  for (const s of sessions) {
    if (!s.parentSessionId || !byId.has(s.parentSessionId)) {
      if (!seenRoots.has(s.sessionId)) {
        seenRoots.add(s.sessionId);
        rootSessions.push(s);
      }
    }
  }

  // Group by project
  const pMap = new Map<string, SessionInfo[]>();
  for (const s of rootSessions) {
    const key = projectKey(s);
    const arr = pMap.get(key) ?? [];
    arr.push(s);
    pMap.set(key, arr);
  }
  const projectGroups = [...pMap.entries()].sort((a, b) => {
    const aLast = Math.max(...a[1].map(s => s.lastUpdated));
    const bLast = Math.max(...b[1].map(s => s.lastUpdated));
    return bLast - aLast;
  });
  for (const [, r] of projectGroups) r.sort((a, b) => b.lastUpdated - a.lastUpdated);

  return { childrenMap: fixed, rootSessions, projectGroups };
}
