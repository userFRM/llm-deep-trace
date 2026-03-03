"use client";

import React, { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { useStore, BlockCategory, PinnedBlock, MsgLayout } from "@/lib/store";
import { BlockColors, NormalizedMessage, SessionInfo } from "@/lib/types";
import { sessionLabel, relativeTime, copyToClipboard, extractText, extractResultText, buildResumeCommand } from "@/lib/client-utils";
import MessageRenderer from "./MessageRenderer";

/* ── In-message search bar ── */
function MsgSearchBar({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Element[]>([]);
  const [currentIdx, setCurrentIdx] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const messagesEl = useRef<HTMLElement | null>(null);

  useEffect(() => {
    messagesEl.current = document.getElementById("messages-container");
  }, []);

  const clearHighlights = useCallback(() => {
    const el = messagesEl.current;
    if (!el) return;
    el.querySelectorAll("mark.search-hl").forEach((mark) => {
      const parent = mark.parentNode;
      if (parent) {
        parent.replaceChild(document.createTextNode(mark.textContent || ""), mark);
        parent.normalize();
      }
    });
  }, []);

  const doSearch = useCallback(() => {
    clearHighlights();
    const el = messagesEl.current;
    if (!el || !query.trim()) {
      setMatches([]);
      setCurrentIdx(-1);
      return;
    }

    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "gi");
    const newMatches: Element[] = [];

    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    const nodesToProcess: Text[] = [];
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      if (node.parentElement?.closest("script,button")) continue;
      if (regex.test(node.textContent || "")) nodesToProcess.push(node);
      regex.lastIndex = 0;
    }

    for (const node of nodesToProcess) {
      const parent = node.parentNode;
      if (!parent) continue;
      const frag = document.createDocumentFragment();
      let lastIdx = 0;
      let match;
      regex.lastIndex = 0;
      const text = node.textContent || "";
      while ((match = regex.exec(text)) !== null) {
        if (match.index > lastIdx) frag.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
        const mark = document.createElement("mark");
        mark.className = "search-hl";
        mark.textContent = match[0];
        newMatches.push(mark);
        frag.appendChild(mark);
        lastIdx = regex.lastIndex;
      }
      if (lastIdx < text.length) frag.appendChild(document.createTextNode(text.slice(lastIdx)));
      parent.replaceChild(frag, node);
    }

    setMatches(newMatches);
    if (newMatches.length > 0) {
      setCurrentIdx(0);
      newMatches[0].classList.add("current");
      newMatches[0].scrollIntoView({ behavior: "smooth", block: "center" });
    } else {
      setCurrentIdx(-1);
    }
  }, [query, clearHighlights]);

  useEffect(() => {
    const timer = setTimeout(doSearch, 200);
    return () => clearTimeout(timer);
  }, [query, doSearch]);

  const navigate = useCallback(
    (dir: number) => {
      if (!matches.length) return;
      matches.forEach((m) => m.classList.remove("current"));
      const newIdx = (currentIdx + dir + matches.length) % matches.length;
      setCurrentIdx(newIdx);
      matches[newIdx].classList.add("current");
      matches[newIdx].scrollIntoView({ behavior: "smooth", block: "center" });
    },
    [matches, currentIdx]
  );

  const handleClose = useCallback(() => {
    clearHighlights();
    setQuery("");
    setMatches([]);
    setCurrentIdx(-1);
    onClose();
  }, [clearHighlights, onClose]);

  if (!visible) return null;

  return (
    <div className="msg-search-bar">
      <input
        ref={inputRef}
        type="text"
        placeholder="Search in session..."
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.shiftKey ? navigate(-1) : navigate(1); e.preventDefault(); }
          if (e.key === "Escape") { handleClose(); e.preventDefault(); }
        }}
        className="msg-search-input"
        autoFocus
      />
      <span className="msg-search-count">
        {currentIdx >= 0 ? currentIdx + 1 : 0} / {matches.length}
      </span>
      <button onClick={() => navigate(-1)} title="Previous" className="msg-search-btn">
        <svg width="10" height="10" viewBox="0 0 16 16" fill="none"><path d="M4 10l4-4 4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <button onClick={() => navigate(1)} title="Next" className="msg-search-btn">
        <svg width="10" height="10" viewBox="0 0 16 16" fill="none"><path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <button onClick={handleClose} title="Close (Esc)" className="msg-search-btn">
        <svg width="10" height="10" viewBox="0 0 16 16" fill="none"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      </button>
    </div>
  );
}

/* ── Block filter dropdown ── */
const BLOCK_TYPES: { category: BlockCategory; label: string }[] = [
  { category: "user-msg", label: "User messages" },
  { category: "asst-text", label: "Assistant text" },
  { category: "thinking", label: "Thinking" },
  { category: "exec", label: "Exec / Bash" },
  { category: "file", label: "File ops" },
  { category: "web", label: "Web" },
  { category: "browser", label: "Browser" },
  { category: "msg", label: "Messages" },
  { category: "agent", label: "Tasks" },
];

const BLOCK_PREVIEWS: Record<string, { desc: string; example: string[] }> = {
  "user-msg":  { desc: "Messages you send to the assistant", example: ["Fix the login flow so it redirects..."] },
  "asst-text": { desc: "Text responses from the assistant", example: ["I'll update the auth module to handle..."] },
  "thinking":  { desc: "Internal reasoning before responding", example: ["Let me analyze the login flow..."] },
  "exec":      { desc: "Shell commands and their output", example: ["$ npm test", "PASS src/auth.test.ts"] },
  "file":      { desc: "File read, write, and edit operations", example: ["Read src/auth.ts", "Edit src/auth.ts"] },
  "web":       { desc: "Web search and fetch results", example: ["Search: react auth best practices"] },
  "browser":   { desc: "Browser navigation and actions", example: ["navigate https://docs.example.com"] },
  "msg":       { desc: "Inter-agent messages and broadcasts", example: ["To researcher: Check the auth module"] },
  "agent":     { desc: "Task creation and agent dispatches", example: ["TaskCreate: Fix failing tests"] },
};

function BlockFilterDropdown({
  hiddenBlockTypes,
  onToggle,
  blockColors,
}: {
  hiddenBlockTypes: Set<BlockCategory>;
  onToggle: (cat: BlockCategory) => void;
  blockColors: BlockColors;
}) {
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState<BlockCategory | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const hiddenCount = hiddenBlockTypes.size;
  const preview = hovered ? BLOCK_PREVIEWS[hovered] : null;
  const previewColor = hovered ? (blockColors[hovered] || "#888") : "#888";

  return (
    <div className="dropdown-wrap" ref={ref}>
      <button
        className={`panel-icon-btn${hiddenCount > 0 ? " active" : ""}`}
        onClick={() => setOpen(!open)}
        title="Filter blocks"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
          <path d="M2 3h12L9 9v4l-2 1V9L2 3z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        </svg>
        {hiddenCount > 0 && <span className="icon-badge">{hiddenCount}</span>}
      </button>
      {open && (
        <div className="block-filter-dropdown">
          {BLOCK_TYPES.map(({ category, label }) => (
            <label
              key={category}
              className="filter-option"
              onMouseEnter={() => setHovered(category)}
              onMouseLeave={() => setHovered(null)}
            >
              <input
                type="checkbox"
                checked={!hiddenBlockTypes.has(category)}
                onChange={() => onToggle(category)}
              />
              <span className="filter-dot" style={{ background: blockColors[category] || "#888" }} />
              {label}
            </label>
          ))}
          {preview && (
            <div className="block-preview-tooltip">
              <div className="block-preview-header">
                <span className="block-preview-dot" style={{ background: previewColor }} />
                <span className="block-preview-title">{BLOCK_TYPES.find(b => b.category === hovered)?.label}</span>
              </div>
              <div className="block-preview-desc">{preview.desc}</div>
              <div className="block-preview-body">
                {preview.example.map((line, i) => (
                  <div key={i} className="block-preview-line">{line}</div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ── More menu dropdown ── */
function MoreMenu({
  sess,
  messages,
  undoStack,
  errors,
  hiddenBlockTypes,
  onUndo,
  onExportMd,
  onExportJson,
  onExportText,
  onDownload,
}: {
  sess: SessionInfo | undefined;
  messages: NormalizedMessage[];
  undoStack: unknown[];
  errors: { index: number; toolName: string }[];
  hiddenBlockTypes: Set<BlockCategory>;
  onUndo: () => void;
  onExportMd: () => void;
  onExportJson: () => void;
  onExportText: () => void;
  onDownload: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  return (
    <div className="dropdown-wrap" ref={ref}>
      <button className="panel-icon-btn" onClick={() => setOpen(!open)} title="More options">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
          <circle cx="8" cy="3" r="1.2" fill="currentColor" />
          <circle cx="8" cy="8" r="1.2" fill="currentColor" />
          <circle cx="8" cy="13" r="1.2" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div className="more-menu">
          {sess?.sessionId && (
            <button className="more-menu-item" onClick={() => { copyToClipboard(sess.sessionId, "Session ID copied"); setOpen(false); }}>
              Copy session ID
            </button>
          )}
          {sess?.filePath && (
            <button className="more-menu-item" onClick={() => { copyToClipboard(sess.filePath!, "Path copied"); setOpen(false); }}>
              Copy file path
            </button>
          )}
          {sess && (() => {
            const resume = buildResumeCommand(sess.source || "kova", sess.sessionId, sess.cwd);
            if (!resume.supported) return null;
            return (
              <>
                <div className="more-menu-sep" />
                <button className="more-menu-item" onClick={() => { copyToClipboard(resume.command, "Resume command copied"); setOpen(false); }}>
                  Resume in terminal
                </button>
                {(sess.source === "claude" || sess.source === "kova") && (
                  <>
                    <button className="more-menu-item" onClick={() => {
                      const cmd = buildResumeCommand(sess.source || "kova", sess.sessionId, sess.cwd, { skipPermissions: true });
                      copyToClipboard(cmd.command, "Resume command copied"); setOpen(false);
                    }}>
                      Resume (skip permissions)
                    </button>
                    <button className="more-menu-item" onClick={() => {
                      const cmd = buildResumeCommand(sess.source || "kova", sess.sessionId, sess.cwd, { forkSession: true });
                      copyToClipboard(cmd.command, "Fork command copied"); setOpen(false);
                    }}>
                      Fork session
                    </button>
                  </>
                )}
              </>
            );
          })()}
          {sess?.compactionCount ? (
            <div className="more-menu-info">{sess.compactionCount} compaction{sess.compactionCount !== 1 ? "s" : ""}</div>
          ) : null}
          {errors.length > 0 && (
            <div className="more-menu-info more-menu-warn">{errors.length} error{errors.length !== 1 ? "s" : ""}</div>
          )}
          <div className="more-menu-sep" />
          <button className="more-menu-item" onClick={() => { onExportMd(); setOpen(false); }}>Copy as Markdown</button>
          <button className="more-menu-item" onClick={() => { onExportText(); setOpen(false); }}>Copy as plain text</button>
          <button className="more-menu-item" onClick={() => { onExportJson(); setOpen(false); }}>Copy as JSON</button>
          <button className="more-menu-item" onClick={() => { onDownload(); setOpen(false); }}>Download as .md</button>
          {undoStack.length > 0 && (
            <>
              <div className="more-menu-sep" />
              <button className="more-menu-item" onClick={() => { onUndo(); setOpen(false); }}>Undo last delete</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ── Export helpers ── */
function entryToMarkdown(entry: NormalizedMessage, hiddenBlockTypes: Set<BlockCategory>): string {
  const msg = entry.message;
  if (!msg) return "";
  const role = msg.role;
  const content = msg.content;

  if (role === "user") {
    if (hiddenBlockTypes.has("user-msg")) return "";
    const text = typeof content === "string" ? content
      : Array.isArray(content) ? (content as unknown as Record<string, unknown>[])
          .filter(b => b.type === "text").map(b => b.text as string).join("\n")
      : "";
    return `**User**\n\n${text}\n\n`;
  }

  if (role === "assistant") {
    const lines: string[] = [];
    if (Array.isArray(content)) {
      for (const block of content as unknown as Record<string, unknown>[]) {
        if (block.type === "thinking" && block.thinking) {
          if (!hiddenBlockTypes.has("thinking")) {
            lines.push(`> *thinking*\n>\n> ${String(block.thinking).replace(/\n/g, "\n> ")}\n`);
          }
        } else if (block.type === "text" && block.text) {
          if (!hiddenBlockTypes.has("asst-text")) lines.push(String(block.text));
        } else if (block.type === "tool_use" || block.type === "toolCall") {
          const inputStr = JSON.stringify(block.input || {}, null, 2);
          lines.push(`**Tool:** \`${block.name}\`\n\`\`\`json\n${inputStr}\n\`\`\``);
        }
      }
    } else if (typeof content === "string") {
      if (!hiddenBlockTypes.has("asst-text")) lines.push(content);
    }
    if (!lines.length) return "";
    return `**Assistant**\n\n${lines.join("\n\n")}\n\n`;
  }

  if (role === "toolResult") {
    const text = typeof content === "string" ? content
      : Array.isArray(content) ? (content as unknown as Record<string, unknown>[])
          .filter(b => b.type === "text").map(b => b.text as string).join("\n")
      : "";
    return `> **Result** (${msg.toolName || "tool"})\n>\n> ${text.slice(0, 500).replace(/\n/g, "\n> ")}${text.length > 500 ? "\n> *[truncated]*" : ""}\n\n`;
  }

  return "";
}

function exportSession(messages: NormalizedMessage[], hiddenBlockTypes: Set<BlockCategory>, format: "markdown" | "json" | "text") {
  if (format === "json") {
    return JSON.stringify(messages, null, 2);
  }
  const parts: string[] = [];
  for (const entry of messages) {
    if (entry.type === "compaction") { parts.push("---\n*[context compacted]*\n---\n\n"); continue; }
    if (entry.type === "model_change") { parts.push(`---\n*[model: ${entry.modelId}]*\n\n`); continue; }
    if (entry.type !== "message") continue;
    const line = entryToMarkdown(entry, hiddenBlockTypes);
    if (line) parts.push(line);
  }
  const md = parts.join("");
  if (format === "text") {
    return md
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/\*\*(.*?)\*\*/g, "$1")
      .replace(/\*(.*?)\*/g, "$1")
      .replace(/`{1,3}[^`]*`{1,3}/g, (m) => m.replace(/`/g, ""))
      .replace(/^>\s*/gm, "  ")
      .trim();
  }
  return md;
}

function formatSessionMarkdown(messages: NormalizedMessage[], sess: SessionInfo | undefined, renames?: Record<string, string>): string {
  const lines: string[] = [];
  const title = sess ? sessionLabel(sess, renames) : "Session";
  const provider = sess?.source || "unknown";
  const date = sess?.lastUpdated ? new Date(sess.lastUpdated).toLocaleDateString() : "unknown";

  lines.push(`# Session: ${title}`);
  lines.push(`Provider: ${provider} | Date: ${date}`);
  lines.push("");
  lines.push("---");
  lines.push("");

  for (const m of messages) {
    if (m.type === "compaction") { lines.push("*[context compacted]*"); lines.push(""); continue; }
    if (m.type !== "message" || !m.message) continue;
    const role = m.message.role;
    if (role === "user") {
      const text = extractText(m.message.content);
      if (text) { lines.push(`**User:** ${text}`); lines.push(""); }
    } else if (role === "assistant") {
      const text = extractText(m.message.content);
      if (text) { lines.push(`**Assistant:** ${text}`); lines.push(""); }
    } else if (role === "toolResult") {
      const text = extractResultText(m.message.content);
      const preview = text.slice(0, 200).replace(/\n/g, "\n> ");
      lines.push(`> **${m.message.toolName || "tool"} result:**`);
      if (preview) lines.push(`> ${preview}`);
      lines.push("");
    }
    lines.push("---");
    lines.push("");
  }

  return lines.join("\n");
}

/* ── Error detection ── */
function useErrorInfo(messages: NormalizedMessage[]) {
  return useMemo(() => {
    const errors: { index: number; toolName: string }[] = [];
    for (let i = 0; i < messages.length; i++) {
      const m = messages[i];
      if (m.message?.role === "toolResult" && m.message.isError) {
        errors.push({ index: i, toolName: m.message.toolName || "tool" });
      }
    }
    return errors;
  }, [messages]);
}

/* ── Main Panel ── */
export default function MainPanel() {
  const currentSessionId = useStore((s) => s.currentSessionId);
  const sessions = useStore((s) => s.sessions);
  const currentMessages = useStore((s) => s.currentMessages);
  const loading = useStore((s) => s.loading);
  const allThinkingExpanded = useStore((s) => s.allThinkingExpanded);
  const blockExpansion = useStore((s) => s.blockExpansion);
  const toggleBlockExpansion = useStore((s) => s.toggleBlockExpansion);
  const setCurrentSession = useStore((s) => s.setCurrentSession);
  const navBack = useStore((s) => s.navBack);
  const navForward = useStore((s) => s.navForward);
  const navHistory = useStore((s) => s.navHistory);
  const navIndex = useStore((s) => s.navIndex);
  const undoLast = useStore((s) => s.undoLast);
  const undoStack = useStore((s) => s.undoStack);
  const setMessages = useStore((s) => s.setMessages);
  const setLoading = useStore((s) => s.setLoading);
  const blockColors = useStore((s) => s.blockColors);
  const appSettings = useStore((s) => s.settings);
  const scrollTargetIndex = useStore((s) => s.scrollTargetIndex);
  const setScrollTargetIndex = useStore((s) => s.setScrollTargetIndex);
  const activeSessions = useStore((s) => s.activeSessions);
  const hiddenBlockTypes = useStore((s) => s.hiddenBlockTypes);
  const toggleHiddenBlockType = useStore((s) => s.toggleHiddenBlockType);
  const pinnedBlocks = useStore((s) => s.pinnedBlocks);
  const togglePinBlock = useStore((s) => s.togglePinBlock);
  const sessionRenames = useStore((s) => s.sessionRenames);
  const msgLayout = useStore((s) => s.msgLayout);
  const setMsgLayout = useStore((s) => s.setMsgLayout);

  const pinnedBlockIds = useMemo(
    () => new Set((currentSessionId ? (pinnedBlocks[currentSessionId] || []) : []).map(b => b.blockId)),
    [pinnedBlocks, currentSessionId]
  );

  const handlePinBlock = useCallback((blockId: string, blockType: string, preview: string) => {
    if (!currentSessionId) return;
    const parts = blockId.split("-");
    const msgIndex = parseInt(parts[1] ?? "0", 10) || 0;
    togglePinBlock(currentSessionId, { blockId, msgIndex, blockType, preview });
  }, [currentSessionId, togglePinBlock]);

  const messagesRef = useRef<HTMLDivElement>(null);
  const [searchVisible, setSearchVisible] = useState(false);
  const [displayCount, setDisplayCount] = useState(100);
  const loadingMoreRef = useRef(false);
  const [fontSize, setFontSize] = useState<number>(() => {
    if (typeof window === "undefined") return 13;
    return parseInt(localStorage.getItem("llm-deep-trace-font-size") || "13", 10);
  });

  const sess = sessions.find((s) => s.sessionId === currentSessionId);
  const errors = useErrorInfo(currentMessages);
  const isLive = currentSessionId ? activeSessions.has(currentSessionId) : false;

  const displayMessages = useMemo(() => {
    if (!appSettings.skipPreamble) return currentMessages;
    let firstUserIdx = -1;
    for (let i = 0; i < currentMessages.length; i++) {
      if (currentMessages[i].message?.role === "user") { firstUserIdx = i; break; }
    }
    if (firstUserIdx <= 0) return currentMessages;
    return currentMessages.slice(firstUserIdx);
  }, [currentMessages, appSettings.skipPreamble]);

  const toolInputsMap = useMemo(() => {
    const map = new Map<string, Record<string, unknown>>();
    for (const msg of currentMessages) {
      if (msg.message?.role === "assistant" && Array.isArray(msg.message.content)) {
        for (const block of msg.message.content as unknown as Record<string, unknown>[]) {
          if ((block.type === "tool_use" || block.type === "toolCall") && block.id) {
            map.set(block.id as string, (block.input || block.arguments || {}) as Record<string, unknown>);
          }
        }
      }
    }
    return map;
  }, [currentMessages]);

  const handleNavigateToSession = useCallback(
    (keyOrId: string) => {
      if (!keyOrId) return;
      const target = sessions.find(
        (s) => s.sessionId === keyOrId || s.key === keyOrId || s.sessionId.startsWith(keyOrId)
      );
      if (target) setCurrentSession(target.sessionId);
    },
    [sessions, setCurrentSession]
  );

  // Load messages when session changes
  useEffect(() => {
    if (!currentSessionId) return;
    setLoading(true);
    setDisplayCount(100);
    const source = sess?.source || "kova";
    fetch(`/api/sessions/${currentSessionId}/messages?source=${source}`)
      .then((res) => res.json())
      .then((entries) => {
        if (!Array.isArray(entries)) setMessages([]);
        else setMessages(entries);
        setLoading(false);
        setTimeout(() => {
          if (messagesRef.current) messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
        }, 50);
      })
      .catch(() => { setMessages([]); setLoading(false); });
  }, [currentSessionId, sess?.source, setMessages, setLoading]);

  // Infinite scroll
  const handleScroll = useCallback(() => {
    const el = messagesRef.current;
    if (!el || loadingMoreRef.current) return;
    const total = currentMessages.length;
    const startIdx = Math.max(0, total - displayCount);
    if (el.scrollTop <= 10 && startIdx > 0) {
      loadingMoreRef.current = true;
      const prevScrollHeight = el.scrollHeight;
      setDisplayCount((prev) => prev + 50);
      requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight - prevScrollHeight;
        loadingMoreRef.current = false;
      });
    }
  }, [currentMessages.length, displayCount]);

  useEffect(() => {
    const el = messagesRef.current;
    if (!el) return;
    el.addEventListener("scroll", handleScroll, { passive: true });
    return () => el.removeEventListener("scroll", handleScroll);
  }, [handleScroll]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === "f" && currentSessionId) { e.preventDefault(); setSearchVisible(true); }
      if (e.key === "Escape" && searchVisible) setSearchVisible(false);
      if (mod && e.key === "[") { e.preventDefault(); navBack(); }
      if (mod && e.key === "]") { e.preventDefault(); navForward(); }
      if (mod && !e.shiftKey && e.key === "z") { e.preventDefault(); undoLast(); }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSessionId, searchVisible, navBack, navForward, undoLast]);

  // Arrow key navigation between sessions
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod) return;
      const active = document.activeElement;
      if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const curr = useStore.getState().filteredSessions;
        let idx = curr.findIndex((s) => s.sessionId === useStore.getState().currentSessionId);
        idx += e.key === "ArrowDown" ? 1 : -1;
        if (idx < 0) idx = 0;
        if (idx >= curr.length) idx = curr.length - 1;
        if (curr[idx]) setCurrentSession(curr[idx].sessionId);
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [setCurrentSession]);

  // Scroll to message from tree panel
  useEffect(() => {
    if (scrollTargetIndex === null) return;
    const total = currentMessages.length;
    const needed = total - scrollTargetIndex;
    if (needed > displayCount) setDisplayCount(needed + 10);
    requestAnimationFrame(() => {
      const container = messagesRef.current;
      if (!container) return;
      const el = container.querySelector(`[data-msg-index="${scrollTargetIndex}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("msg-scroll-highlight");
        setTimeout(() => el.classList.remove("msg-scroll-highlight"), 1500);
      }
    });
    setScrollTargetIndex(null);
  }, [scrollTargetIndex, currentMessages.length, displayCount, setScrollTargetIndex]);

  // Export helpers
  const doExport = useCallback((format: "markdown" | "json" | "text") => {
    const text = exportSession(currentMessages, hiddenBlockTypes, format);
    navigator.clipboard.writeText(text).catch(() => {});
  }, [currentMessages, hiddenBlockTypes]);

  const doDownload = useCallback(() => {
    const md = formatSessionMarkdown(currentMessages, sess, sessionRenames);
    const filename = `session-${sess?.sessionId?.slice(-8) || "export"}-${new Date().toISOString().slice(0, 10)}.md`;
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }, [currentMessages, sess]);

  if (!currentSessionId) {
    return (
      <div className="empty-state" style={{ background: "var(--bg)" }}>
        <div className="empty-icon">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <rect x="8" y="2" width="8" height="4" rx="1" stroke="currentColor" strokeWidth="1.5" />
            <rect x="4" y="5" width="16" height="17" rx="2" stroke="currentColor" strokeWidth="1.5" />
            <line x1="8" y1="12" x2="16" y2="12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="8" y1="16" x2="13" y2="16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </div>
        <div className="empty-title">No session selected</div>
        <div className="empty-hint">Use &uarr;&darr; to navigate &middot; &#8984;K to search</div>
      </div>
    );
  }

  const label = sess ? sessionLabel(sess, sessionRenames) : currentSessionId.slice(0, 14) + "\u2026";
  const total = displayMessages.length;
  const startIdx = Math.max(0, total - displayCount);
  const visible = displayMessages.slice(startIdx);
  const pinnedCount = pinnedBlocks[currentSessionId]?.length ?? 0;

  return (
    <div className="main-panel">
      {/* Header — single compact row */}
      <div className="main-header">
        <div className="main-header-left">
          <button className="panel-icon-btn" onClick={navBack} disabled={navIndex <= 0} title="Back">
            <svg width="12" height="12" viewBox="0 0 14 14" fill="none">
              <path d="M9 2L4 7l5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
          <button className="panel-icon-btn" onClick={navForward} disabled={navIndex >= navHistory.length - 1} title="Forward">
            <svg width="12" height="12" viewBox="0 0 14 14" fill="none">
              <path d="M5 2l5 5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
          <span className="main-session-label">{label}</span>
          {isLive && <span className="live-dot-inline" />}
        </div>
        <div className="main-header-right">
          <div className="layout-toggle">
            <button
              className={`panel-icon-btn${msgLayout === "bubbles" ? " active" : ""}`}
              onClick={() => setMsgLayout("bubbles")}
              title="Bubble layout"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <path d="M2 3a2 2 0 012-2h8a2 2 0 012 2v6a2 2 0 01-2 2H6l-3 3V11a2 2 0 01-1-1.7V3z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
              </svg>
            </button>
            <button
              className={`panel-icon-btn${msgLayout === "cards" ? " active" : ""}`}
              onClick={() => setMsgLayout("cards")}
              title="Card layout"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <rect x="1.5" y="1.5" width="13" height="5" rx="1.5" stroke="currentColor" strokeWidth="1.3"/>
                <rect x="1.5" y="9.5" width="13" height="5" rx="1.5" stroke="currentColor" strokeWidth="1.3"/>
              </svg>
            </button>
            <button
              className={`panel-icon-btn${msgLayout === "terminal" ? " active" : ""}`}
              onClick={() => setMsgLayout("terminal")}
              title="Terminal layout"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <path d="M3 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                <line x1="9" y1="12" x2="14" y2="12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
            </button>
            <button
              className={`panel-icon-btn${msgLayout === "stream" ? " active" : ""}`}
              onClick={() => setMsgLayout("stream")}
              title="Stream layout"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <rect x="1" y="1" width="14" height="4" rx="1" fill="currentColor" opacity="0.2"/>
                <rect x="1" y="6" width="14" height="4" rx="1" fill="currentColor" opacity="0.08"/>
                <rect x="1" y="11" width="14" height="4" rx="1" fill="currentColor" opacity="0.2"/>
              </svg>
            </button>
          </div>
          <button className="panel-icon-btn" onClick={() => setSearchVisible(!searchVisible)} title="Search (&#8984;F)">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
              <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.5" />
              <line x1="11" y1="11" x2="14.5" y2="14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
          <BlockFilterDropdown hiddenBlockTypes={hiddenBlockTypes} onToggle={toggleHiddenBlockType} blockColors={blockColors} />
          <MoreMenu
            sess={sess}
            messages={currentMessages}
            undoStack={undoStack}
            errors={errors}
            hiddenBlockTypes={hiddenBlockTypes}
            onUndo={undoLast}
            onExportMd={() => doExport("markdown")}
            onExportJson={() => doExport("json")}
            onExportText={() => doExport("text")}
            onDownload={doDownload}
          />
        </div>
      </div>

      {/* Pinned indicator */}
      {pinnedCount > 0 && (
        <div className="pinned-indicator">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none">
            <path d="M6 3h12a1 1 0 011 1v17l-7-4-7 4V4a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
          {pinnedCount} pinned block{pinnedCount !== 1 ? "s" : ""}
        </div>
      )}

      {/* Search bar */}
      <MsgSearchBar visible={searchVisible} onClose={() => setSearchVisible(false)} />

      {/* Messages */}
      <div
        id="messages-container"
        ref={messagesRef}
        className={`messages-thread scroller layout-${msgLayout}`}
        style={{ "--msg-font-size": `${fontSize}px` } as React.CSSProperties}
      >
        <div className="messages-inner">
          {loading ? (
            <div className="loading-state">
              <div className="spinner" />
              Loading&hellip;
            </div>
          ) : currentMessages.length === 0 ? (
            <div className="loading-state">No messages</div>
          ) : (
            visible.map((entry, i) => {
              const absIdx = startIdx + i;
              return (
                <div key={absIdx} data-msg-index={absIdx} className="msg-wrap">
                  <MessageRenderer
                    entry={entry}
                    allThinkingExpanded={allThinkingExpanded}
                    blockExpansion={blockExpansion}
                    blockColors={blockColors}
                    settings={appSettings}
                    toolInputsMap={toolInputsMap}
                    onNavigateSession={handleNavigateToSession}
                    msgIndex={absIdx}
                    pinnedBlockIds={pinnedBlockIds}
                    onPinBlock={handlePinBlock}
                    hiddenBlockTypes={hiddenBlockTypes}
                    isSubagentSession={sess?.isSubagent}
                  />
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
