"use client";

import React, { lazy, Suspense } from "react";
import { SessionInfo } from "@/lib/types";

const SessionGraph = lazy(() => import("./SessionGraph"));

// SessionTree is now a thin wrapper — tree components live in Sidebar.
// This only exists for backward compatibility if imported elsewhere.

interface SessionTreeProps {
  highlightSessionId?: string;
  allSessions: SessionInfo[];
  activeSessions?: Set<string>;
  selectedProject?: string | null;
  onNavigateSession: (keyOrId: string) => void;
  onClose: () => void;
}

export default function SessionTree({
  allSessions, activeSessions, highlightSessionId, selectedProject,
  onNavigateSession, onClose,
}: SessionTreeProps) {
  return (
    <Suspense fallback={<div className="loading-state"><div className="spinner" />Loading&hellip;</div>}>
      <SessionGraph
        allSessions={allSessions}
        activeSessions={activeSessions}
        highlightSessionId={highlightSessionId}
        selectedProject={selectedProject}
        onNavigateSession={onNavigateSession}
        onClose={onClose}
      />
    </Suspense>
  );
}
