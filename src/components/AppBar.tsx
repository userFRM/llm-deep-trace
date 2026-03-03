"use client";

import { useRef, useEffect, useCallback, useState } from "react";
import { useStore } from "@/lib/store";
import { sessionLabel } from "@/lib/client-utils";
import { SessionInfo } from "@/lib/types";

const sourceColors: Record<string, string> = {
  kova: "#9B72EF", claude: "#3B82F6", codex: "#F59E0B", kimi: "#06B6D4",
  gemini: "#22C55E", copilot: "#52525B", factory: "#F97316", opencode: "#14B8A6",
  aider: "#EC4899", continue: "#8B5CF6", cursor: "#6366F1",
};

const SearchIcon = () => (
  <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
    <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.5" />
    <line x1="11" y1="11" x2="14.5" y2="14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const FilterIcon = () => (
  <svg width="10" height="10" viewBox="0 0 16 16" fill="none">
    <path d="M4 7l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const GearIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
    <path d="M12 15a3 3 0 100-6 3 3 0 000 6z" stroke="currentColor" strokeWidth="1.8"/>
    <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09a1.65 1.65 0 00-1.08-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09a1.65 1.65 0 001.51-1.08 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

const AnalyticsIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
    <rect x="2" y="8" width="3" height="6" rx="0.5" stroke="currentColor" strokeWidth="1.2" />
    <rect x="6.5" y="5" width="3" height="9" rx="0.5" stroke="currentColor" strokeWidth="1.2" />
    <rect x="11" y="2" width="3" height="12" rx="0.5" stroke="currentColor" strokeWidth="1.2" />
  </svg>
);

// Theme cycle icons
const SystemIcon = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
    <rect x="1" y="2" width="14" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
    <path d="M5 14h6M8 12v2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

const MoonIcon = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
    <path d="M13.5 10.5A6 6 0 115.5 2.5a5 5 0 008 8z" fill="currentColor" />
  </svg>
);

const SunIcon = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
    <circle cx="8" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.4" />
    <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.7 3.7l1.4 1.4M10.9 10.9l1.4 1.4M3.7 12.3l1.4-1.4M10.9 5.1l1.4-1.4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
  </svg>
);

export default function AppBar() {
  const sessions = useStore((s) => s.sessions);
  const searchQuery = useStore((s) => s.searchQuery);
  const sourceFilters = useStore((s) => s.sourceFilters);
  const settingsOpen = useStore((s) => s.settingsOpen);
  const sidebarTab = useStore((s) => s.sidebarTab);
  const theme = useStore((s) => s.theme);
  const sessionRenames = useStore((s) => s.sessionRenames);

  const setSearchQuery = useStore((s) => s.setSearchQuery);
  const toggleSourceFilter = useStore((s) => s.toggleSourceFilter);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const setSidebarTab = useStore((s) => s.setSidebarTab);
  const setCurrentSession = useStore((s) => s.setCurrentSession);
  const setTheme = useStore((s) => s.setTheme);

  const searchRef = useRef<HTMLInputElement>(null);
  const [localSearch, setLocalSearch] = useState(searchQuery);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const ftSearchRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [ftResults, setFtResults] = useState<{ session: SessionInfo; snippet: string }[]>([]);
  const [ftLoading, setFtLoading] = useState(false);
  const [ftActive, setFtActive] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);

  // Close filter dropdown on outside click
  useEffect(() => {
    if (!filterOpen) return;
    const handler = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) setFilterOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [filterOpen]);

  // Close full-text results on outside click
  const ftRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ftActive) return;
    const handler = (e: MouseEvent) => {
      if (ftRef.current && !ftRef.current.contains(e.target as Node) &&
          searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setFtActive(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [ftActive]);

  const handleSearchChange = useCallback(
    (value: string) => {
      setLocalSearch(value);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        setSearchQuery(value);
      }, 120);

      if (ftSearchRef.current) clearTimeout(ftSearchRef.current);
      if (value.length >= 2) {
        ftSearchRef.current = setTimeout(() => {
          setFtLoading(true);
          setFtActive(true);
          fetch("/api/search", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ query: value }),
          })
            .then((r) => r.json())
            .then((data) => {
              if (Array.isArray(data)) setFtResults(data);
              setFtLoading(false);
            })
            .catch(() => { setFtLoading(false); });
        }, 300);
      } else {
        setFtResults([]);
        setFtActive(false);
      }
    },
    [setSearchQuery]
  );

  // Keyboard: Cmd+K focuses search
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, []);

  const activeSources = new Set<string>();
  for (const s of sessions) activeSources.add(s.source || "kova");
  const hasActiveFilter = Array.from(activeSources).some(src => sourceFilters[src] === false);

  const cycleTheme = useCallback(() => {
    const order = ["system", "dark", "light"];
    const idx = order.indexOf(theme);
    setTheme(order[(idx + 1) % order.length]);
  }, [theme, setTheme]);

  const themeIcon = theme === "dark" ? <MoonIcon /> : theme === "light" ? <SunIcon /> : <SystemIcon />;
  const themeTitle = theme === "dark" ? "Dark" : theme === "light" ? "Light" : "System";

  return (
    <div className="app-bar">
      <div className="app-bar-search" ref={ftRef}>
        <div className="search-wrap">
          <span className="search-icon"><SearchIcon /></span>
          <input
            ref={searchRef}
            type="text"
            placeholder="Search sessions..."
            autoComplete="off"
            spellCheck={false}
            value={localSearch}
            onChange={(e) => handleSearchChange(e.target.value)}
            onFocus={() => { if (localSearch.length >= 2 && ftResults.length > 0) setFtActive(true); }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setLocalSearch("");
                setSearchQuery("");
                setFtResults([]);
                setFtActive(false);
                if (debounceRef.current) clearTimeout(debounceRef.current);
                if (ftSearchRef.current) clearTimeout(ftSearchRef.current);
                searchRef.current?.blur();
              }
            }}
            className="search-input"
          />
          <span className="search-kbd">&#8984;K</span>
          <div className="app-bar-filter-wrap" ref={filterRef}>
            <button
              className={`app-bar-filter-btn${hasActiveFilter ? " active" : ""}${filterOpen ? " open" : ""}`}
              onClick={() => setFilterOpen(!filterOpen)}
              title="Show search options"
            >
              <FilterIcon />
            </button>
            {filterOpen && (
              <div className="app-bar-filter-dropdown">
                {Array.from(activeSources).sort().map(src => {
                  const isActive = sourceFilters[src] !== false;
                  return (
                    <label key={src} className="filter-option">
                      <input
                        type="checkbox"
                        checked={isActive}
                        onChange={() => toggleSourceFilter(src)}
                      />
                      <span
                        className="filter-dot"
                        style={{ background: sourceColors[src] || "var(--text-3)" }}
                      />
                      {src}
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Full-text search results dropdown */}
        {ftActive && (
          <div className="app-bar-search-results">
            {ftLoading ? (
              <div className="app-bar-search-loading">
                <div className="spinner" style={{ width: 12, height: 12 }} /> Searching&hellip;
              </div>
            ) : ftResults.length === 0 ? (
              <div className="app-bar-search-empty">No matches</div>
            ) : (
              ftResults.slice(0, 8).map(({ session: s }) => (
                <div
                  key={s.sessionId}
                  className="app-bar-search-item"
                  onClick={() => {
                    setCurrentSession(s.sessionId);
                    setFtActive(false);
                  }}
                >
                  <span
                    className="app-bar-search-dot"
                    style={{ background: sourceColors[s.source || "kova"] || "var(--text-3)" }}
                  />
                  <span className="app-bar-search-label">{sessionLabel(s, sessionRenames)}</span>
                  <span className="app-bar-search-source">{s.source || "kova"}</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      <div className="app-bar-actions">
        <button
          className={`panel-icon-btn${sidebarTab === "analytics" ? " active" : ""}`}
          onClick={() => setSidebarTab(sidebarTab === "analytics" ? "browse" : "analytics")}
          title="Analytics"
        >
          <AnalyticsIcon />
        </button>
        <button
          className="panel-icon-btn"
          onClick={cycleTheme}
          title={`Theme: ${themeTitle}`}
        >
          {themeIcon}
        </button>
        <button
          className={`panel-icon-btn${settingsOpen ? " active" : ""}`}
          onClick={() => setSettingsOpen(!settingsOpen)}
          title="Settings"
        >
          <GearIcon />
        </button>
      </div>
    </div>
  );
}
