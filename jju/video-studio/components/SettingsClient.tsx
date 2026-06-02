"use client";

import { useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "jju.preferences";
const PROGRESS_KEY = "jju.readerProgress";
const READ_KEY = "jju.readBooks";

type Preferences = {
  siteTheme: "dark" | "warm" | "light";
  readerTheme: "dark" | "paper" | "light";
  readerSize: "small" | "medium" | "large";
  readerWidth: "focused" | "wide";
  saveProgress: boolean;
};

const DEFAULTS: Preferences = {
  siteTheme: "dark",
  readerTheme: "dark",
  readerSize: "medium",
  readerWidth: "focused",
  saveProgress: true,
};

function readPreferences(): Preferences {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") };
  } catch {
    return DEFAULTS;
  }
}

function savePreferences(preferences: Preferences) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  window.dispatchEvent(new Event("jju-preferences"));
}

export default function SettingsClient() {
  const [preferences, setPreferences] = useState<Preferences>(DEFAULTS);
  const [readCount, setReadCount] = useState(0);
  const [progressCount, setProgressCount] = useState(0);

  useEffect(() => {
    setPreferences(readPreferences());

    try {
      setReadCount(JSON.parse(localStorage.getItem(READ_KEY) || "[]").length);
      setProgressCount(Object.keys(JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}")).length);
    } catch {
      setReadCount(0);
      setProgressCount(0);
    }
  }, []);

  const themeOptions = useMemo(() => [
    { value: "dark", label: "Dark" },
    { value: "warm", label: "Warm" },
    { value: "light", label: "Light" },
  ], []);

  function patch(patch: Partial<Preferences>) {
    const next = { ...preferences, ...patch };
    setPreferences(next);
    savePreferences(next);
  }

  function clearReadingData() {
    localStorage.removeItem(PROGRESS_KEY);
    localStorage.removeItem(READ_KEY);
    setReadCount(0);
    setProgressCount(0);
  }

  return (
    <main className="page settingsPage">
      <section className="settingsHero">
        <p className="kicker">Settings</p>
        <h1>Your reading room</h1>
        <p>Small preferences for the site and reader. Account syncing can sit on top of these later without throwing this away.</p>
      </section>

      <section className="settingsGrid">
        <div className="settingsPanel">
          <h2>Site</h2>
          <div className="segmentedControl" aria-label="Site theme">
            {themeOptions.map(option => (
              <button
                className={preferences.siteTheme === option.value ? "active" : ""}
                key={option.value}
                onClick={() => patch({ siteTheme: option.value as Preferences["siteTheme"] })}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="settingsPanel">
          <h2>Reader</h2>
          <label>
            <span>Theme</span>
            <select className="select" value={preferences.readerTheme} onChange={event => patch({ readerTheme: event.target.value as Preferences["readerTheme"] })}>
              <option value="dark">Dark</option>
              <option value="paper">Paper</option>
              <option value="light">Light</option>
            </select>
          </label>

          <label>
            <span>Text size</span>
            <select className="select" value={preferences.readerSize} onChange={event => patch({ readerSize: event.target.value as Preferences["readerSize"] })}>
              <option value="small">Small</option>
              <option value="medium">Medium</option>
              <option value="large">Large</option>
            </select>
          </label>

          <label>
            <span>Page width</span>
            <select className="select" value={preferences.readerWidth} onChange={event => patch({ readerWidth: event.target.value as Preferences["readerWidth"] })}>
              <option value="focused">Focused</option>
              <option value="wide">Wide</option>
            </select>
          </label>

          <label className="toggleLine">
            <input type="checkbox" checked={preferences.saveProgress} onChange={event => patch({ saveProgress: event.target.checked })} />
            Save reading progress on this device
          </label>
        </div>

        <div className="settingsPanel">
          <h2>Reading Data</h2>
          <div className="settingsStats">
            <div><strong>{progressCount}</strong><span>saved books</span></div>
            <div><strong>{readCount}</strong><span>read books</span></div>
          </div>
          <button className="resetBtn" onClick={clearReadingData}>Clear Reading Data</button>
        </div>
      </section>
    </main>
  );
}
