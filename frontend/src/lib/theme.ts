// ── Theme: light, dark or follow the phone ───────────────────────────────────
// One set of themes for the homepage and the app. "system" follows the
// device setting. Old stored values (solarized, etc.) fall back to dark.
import { useEffect, useState } from "react";

export const THEMES = ["dark", "light", "system"] as const;
export type Theme = typeof THEMES[number];
export const THEME_LABELS: Record<Theme, string> = { dark: "Dark", light: "Light", system: "Match phone" };

export function storedTheme(): Theme {
  try {
    const v = localStorage.getItem("vp-theme");
    return v && (THEMES as readonly string[]).includes(v) ? (v as Theme) : "dark";
  } catch {
    return "dark";
  }
}

export function resolveTheme(t: Theme): "dark" | "light" {
  if (t !== "system") return t;
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(t: Theme) {
  const root = document.documentElement;
  root.classList.remove("light", "dark", "solarized", "pistachio", "midnight-espresso");
  root.classList.add(resolveTheme(t));
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(storedTheme);
  const [resolved, setResolved] = useState<"dark" | "light">(() => resolveTheme(storedTheme()));
  useEffect(() => {
    applyTheme(theme);
    setResolved(resolveTheme(theme));
    try { localStorage.setItem("vp-theme", theme); } catch { /* storage blocked */ }
    if (theme !== "system" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => { applyTheme("system"); setResolved(resolveTheme("system")); };
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, [theme]);
  const toggle = () => setTheme((t) => THEMES[(THEMES.indexOf(t) + 1) % THEMES.length]);
  return { theme, resolved, setTheme, toggle };
}
