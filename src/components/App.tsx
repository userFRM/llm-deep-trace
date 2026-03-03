"use client";

import { useEffect, useCallback, useRef, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { sessionLabel } from "@/lib/client-utils";
import { useSSE } from "@/lib/useSSE";
import AppBar from "./AppBar";
import Sidebar from "./Sidebar";
import MainPanel from "./MainPanel";
import AnalyticsDashboard from "./AnalyticsDashboard";
import SettingsPanel from "./SettingsPanel";
import SetupView from "./SetupView";
import ToastContainer from "./Toast";

export default function App() {
  const setSessions = useStore((s) => s.setSessions);
  const setCurrentSession = useStore((s) => s.setCurrentSession);
  const currentSessionId = useStore((s) => s.currentSessionId);
  const sessions = useStore((s) => s.sessions);
  const setTheme = useStore((s) => s.setTheme);
  const initFromLocalStorage = useStore((s) => s.initFromLocalStorage);
  const setScrollTargetIndex = useStore((s) => s.setScrollTargetIndex);
  const activeSessions = useStore((s) => s.activeSessions);
  const setMessages = useStore((s) => s.setMessages);
  const sidebarTab = useStore((s) => s.sidebarTab);
  const settingsOpen = useStore((s) => s.settingsOpen);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const sessionRenames = useStore((s) => s.sessionRenames);

  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [showSetup, setShowSetup] = useState<boolean | null>(null);

  useEffect(() => {
    const forceSetup = new URLSearchParams(window.location.search).get("setup") === "1";
    const done = localStorage.getItem("llm-deep-trace-setup-done");
    const isReturningUser = !!localStorage.getItem("llm-deep-trace-settings")
      || !!localStorage.getItem("llm-deep-trace-block-colors");
    if (isReturningUser && !done) {
      localStorage.setItem("llm-deep-trace-setup-done", "1");
    }
    setShowSetup(forceSetup || (!done && !isReturningUser));
  }, []);

  useEffect(() => {
    initFromLocalStorage();
    try {
      const saved = localStorage.getItem("deep-trace-theme") || "system";
      setTheme(saved);
    } catch {
      setTheme("system");
    }

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => {
      const theme = useStore.getState().theme;
      if (theme === "system") {
        const root = document.documentElement;
        root.classList.remove("theme-dim", "theme-light");
        if (!mq.matches) root.classList.add("theme-light");
      }
    };
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [setTheme, initFromLocalStorage]);

  const didInitRef = useRef(false);
  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    fetch("/api/all-sessions")
      .then((r) => r.json())
      .then((data) => {
        setSessions(data);
        const cur = useStore.getState().currentSessionId;
        if (!cur && data.length) {
          const main = data.find((s: { key: string }) => s.key === "agent:main:main");
          setCurrentSession(main ? main.sessionId : data[0].sessionId);
        }
      })
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useSSE();

  // Live tail polling for active sessions
  useEffect(() => {
    if (pollTimerRef.current) clearInterval(pollTimerRef.current);

    if (currentSessionId && activeSessions.has(currentSessionId)) {
      const sess = sessions.find(s => s.sessionId === currentSessionId);
      const source = sess?.source || "kova";

      pollTimerRef.current = setInterval(() => {
        fetch(`/api/sessions/${currentSessionId}/messages?source=${source}`)
          .then((r) => r.json())
          .then((entries) => {
            if (Array.isArray(entries)) setMessages(entries);
          })
          .catch(() => {});
      }, 3000);
    }

    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [currentSessionId, activeSessions, sessions, setMessages]);

  const handleScrollToMessage = useCallback(
    (messageIndex: number) => {
      setScrollTargetIndex(messageIndex);
    },
    [setScrollTargetIndex]
  );

  const handleNavigateSession = useCallback(
    (keyOrId: string) => {
      if (!keyOrId) return;
      const target = sessions.find(
        (s) =>
          s.sessionId === keyOrId ||
          s.key === keyOrId ||
          s.sessionId.startsWith(keyOrId) ||
          s.sessionId.includes(keyOrId) ||
          s.key.endsWith("/" + keyOrId.slice(0, 8)) ||
          ("agent-" + keyOrId) === s.sessionId
      );
      if (target) setCurrentSession(target.sessionId);
    },
    [sessions, setCurrentSession]
  );

  // Keyboard: Escape to close settings
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && useStore.getState().settingsOpen) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [setSettingsOpen]);

  if (showSetup === null) return null;
  if (showSetup) return <SetupView onDone={() => setShowSetup(false)} />;

  return (
    <div className="app-shell">
      <AppBar />
      <div className="app-body">
        <Sidebar />
        {sidebarTab === "analytics"
          ? <div className="analytics-dashboard"><AnalyticsDashboard /></div>
          : <MainPanel />}
      </div>
      {settingsOpen && (
        <>
          <div className="overlay-backdrop" onClick={() => setSettingsOpen(false)} />
          <div className="overlay-panel">
            <SettingsPanel />
          </div>
        </>
      )}
      <ToastContainer />
    </div>
  );
}
