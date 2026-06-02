"use client";

import { useEffect } from "react";

const STORAGE_KEY = "jju.preferences";

type Preferences = {
  siteTheme?: "dark" | "warm" | "light";
  readerTheme?: "dark" | "paper" | "light";
  readerSize?: "small" | "medium" | "large";
  readerWidth?: "focused" | "wide";
};

function readPreferences(): Preferences {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function applyPreferences() {
  const preferences = readPreferences();
  document.documentElement.dataset.siteTheme = preferences.siteTheme || "dark";
}

export default function PreferencesProvider() {
  useEffect(() => {
    applyPreferences();
    window.addEventListener("jju-preferences", applyPreferences);
    window.addEventListener("storage", applyPreferences);

    return () => {
      window.removeEventListener("jju-preferences", applyPreferences);
      window.removeEventListener("storage", applyPreferences);
    };
  }, []);

  return null;
}
