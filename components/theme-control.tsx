"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { themeKey, type Theme } from "@/lib/theme";

const themeChanged = "prabu-theme-change";

function readTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function readInitialTheme() {
  return null;
}

function subscribe(listener: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === themeKey || event.key === null) {
      document.documentElement.dataset.theme = event.newValue === "dark" ? "dark" : "light";
      listener();
    }
  }

  window.addEventListener(themeChanged, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(themeChanged, listener);
    window.removeEventListener("storage", onStorage);
  };
}

function selectTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(themeKey, theme);
  } catch {
    // The choice still applies to the current page when storage is unavailable.
  }
  window.dispatchEvent(new Event(themeChanged));
}

export function ThemeControl({ showLabel = false }: { showLabel?: boolean }) {
  const theme = useSyncExternalStore<Theme | null>(subscribe, readTheme, readInitialTheme);

  return (
    <label className="button button-secondary theme-control" title="Tema">
      <Sun className="theme-icon-light" size={18} aria-hidden="true" />
      <Moon className="theme-icon-dark" size={18} aria-hidden="true" />
      {showLabel && <span>Tema</span>}
      <select aria-label="Tema" disabled={theme === null} value={theme ?? "light"} onChange={(event) => selectTheme(event.target.value === "dark" ? "dark" : "light")}>
        <option value="light">Terang</option>
        <option value="dark">Gelap</option>
      </select>
    </label>
  );
}
