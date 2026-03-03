"use client";

import { useStore } from "@/lib/store";
import { BlockColors, DEFAULT_BLOCK_COLORS } from "@/lib/types";

const BLOCK_COLOR_ENTRIES: { key: keyof BlockColors; label: string }[] = [
  { key: "exec", label: "Exec / Bash" },
  { key: "file", label: "File ops" },
  { key: "web", label: "Web search/fetch" },
  { key: "browser", label: "Browser" },
  { key: "msg", label: "Message" },
  { key: "agent", label: "Agent / Task" },
  { key: "thinking", label: "Thinking" },
];

const CloseIcon = () => (
  <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
    <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export default function SettingsPanel() {
  const blockColors = useStore((s) => s.blockColors);
  const setBlockColor = useStore((s) => s.setBlockColor);
  const resetBlockColor = useStore((s) => s.resetBlockColor);
  const settings = useStore((s) => s.settings);
  const setSetting = useStore((s) => s.setSetting);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);

  return (
    <div className="settings-panel">
      <div className="settings-header">
        <span className="settings-title">Settings</span>
        <button className="settings-close" onClick={() => setSettingsOpen(false)} title="Close">
          <CloseIcon />
        </button>
      </div>

      <div className="settings-body scroller">
        {/* Block colors section */}
        <div className="settings-section">
          <div className="settings-section-title">Block colors</div>
          <div className="settings-colors-list">
            {BLOCK_COLOR_ENTRIES.map(({ key, label }) => (
              <div key={key} className="settings-color-row">
                <span className="settings-color-label">{label}</span>
                <div
                  className="settings-color-swatch"
                  style={{ background: blockColors[key] }}
                />
                <input
                  type="color"
                  value={blockColors[key]}
                  onChange={(e) => setBlockColor(key, e.target.value)}
                  className="settings-color-input"
                />
                {blockColors[key] !== DEFAULT_BLOCK_COLORS[key] && (
                  <button
                    className="settings-color-reset"
                    onClick={() => resetBlockColor(key)}
                    title="Reset to default"
                  >
                    reset
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Display section */}
        <div className="settings-section">
          <div className="settings-section-title">Display</div>
          <label className="settings-toggle-row">
            <input
              type="checkbox"
              checked={settings.showTimestamps}
              onChange={(e) => setSetting("showTimestamps", e.target.checked)}
            />
            <span className="settings-toggle-label">Show timestamps</span>
          </label>
          <label className="settings-toggle-row">
            <input
              type="checkbox"
              checked={settings.autoExpandToolCalls}
              onChange={(e) => setSetting("autoExpandToolCalls", e.target.checked)}
            />
            <span className="settings-toggle-label">Auto-expand tool calls</span>
          </label>
          <label className="settings-toggle-row">
            <input
              type="checkbox"
              checked={settings.skipPreamble}
              onChange={(e) => setSetting("skipPreamble", e.target.checked)}
            />
            <span className="settings-toggle-label">Skip preamble (hide system messages before first user message)</span>
          </label>
        </div>
      </div>
    </div>
  );
}
