// ═══════════════════════════════════════════════════════════════════
// FILE: simulation/simulationConstants.ts
// PURPOSE: Static option arrays and pure helper functions shared across
//          SimulationLobby, SimulationRoom, and SimulationPage
// KEY SECTIONS:
//   • stageOptions — 4 funding stage configs (value, label, colors)
//   • difficultyOptions — 4 difficulty level configs (with Lucide icon refs)
//   • formatTime — mm:ss formatter for session timer
//   • getTempLabel — maps temperature string → {label, color, emoji}
// EXTERNAL DEPS: @/components/icons (Smile, Meh, Flame)
// ═══════════════════════════════════════════════════════════════════

import { Smile, Meh, Flame } from "@/components/icons";

// ── SECTION: Stage Options ────────────────────────────────────────────────────
export const stageOptions = [
  {
    value: "pre_seed",
    label: "Pre-Seed",
    description: "Idea to first users",
    color: "text-violet-500",
    bg: "bg-violet-500/10 border-violet-500/30",
    activeBg: "border-violet-500 bg-violet-500/15",
  },
  {
    value: "seed",
    label: "Seed",
    description: "PMF & early revenue",
    color: "text-blue-500",
    bg: "bg-blue-500/10 border-blue-500/30",
    activeBg: "border-blue-500 bg-blue-500/15",
  },
  {
    value: "series_a",
    label: "Series A",
    description: "Growth & unit economics",
    color: "text-emerald-500",
    bg: "bg-emerald-500/10 border-emerald-500/30",
    activeBg: "border-emerald-500 bg-emerald-500/15",
  },
  {
    value: "series_b",
    label: "Series B",
    description: "Scale & market dominance",
    color: "text-brand-500",
    bg: "bg-brand-500/10 border-brand-500/30",
    activeBg: "border-brand-500 bg-brand-500/15",
  },
];

// ── SECTION: Difficulty Options ───────────────────────────────────────────────
export const difficultyOptions = [
  {
    value: "easy",
    label: "Warm-Up",
    icon: Smile,
    description: "Supportive investor — ideal for first run",
    color: "text-green-500",
    bg: "bg-green-500/10 border-green-500/30",
    activeBg: "border-green-500 bg-green-500/15",
  },
  {
    value: "medium",
    label: "Standard",
    icon: Meh,
    description: "Typical VC meeting cadence",
    color: "text-brand-500",
    bg: "bg-brand-500/10 border-brand-500/30",
    activeBg: "border-brand-500 bg-brand-500/15",
  },
  {
    value: "hard",
    label: "Demanding",
    icon: Flame,
    description: "Requires specific metrics — no hand-waving",
    color: "text-orange-500",
    bg: "bg-orange-500/10 border-orange-500/30",
    activeBg: "border-orange-500 bg-orange-500/15",
  },
  {
    value: "brutal",
    label: "Brutal",
    icon: Flame,
    description: "Hostile partner meeting — maximum pressure",
    color: "text-red-500",
    bg: "bg-red-500/10 border-red-500/30",
    activeBg: "border-red-600 bg-red-500/15",
  },
];

// ── SECTION: Pure Helpers ─────────────────────────────────────────────────────
export const formatTime = (secs: number): string => {
  const m = Math.floor(secs / 60).toString().padStart(2, "0");
  const s = (secs % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
};

export const getTempLabel = (t: string): { label: string; color: string; emoji: string } => {
  const map: Record<string, { label: string; color: string; emoji: string }> = {
    "engaged":      { label: "Engaged",      color: "text-emerald-500", emoji: "⚡" },
    "curious":      { label: "Curious",       color: "text-blue-500",   emoji: "🔍" },
    "neutral":      { label: "Neutral",       color: "text-brand-500",  emoji: "😐" },
    "skeptical":    { label: "Skeptical",     color: "text-orange-500", emoji: "🤨" },
    "checking_out": { label: "Checking Out",  color: "text-red-500",    emoji: "❌" },
  };
  return map[t] || map["neutral"];
};
