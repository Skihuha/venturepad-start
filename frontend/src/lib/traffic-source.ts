// ── Where a visit came from ──────────────────────────────────────────────────
// Only the kind of place ("chatgpt", "google"), never the address or the search words. One
// "landed" event per visit; signup_done carries the first source seen on this device.
import { trackPerSession } from "@/lib/funnel";

const HOSTS: [RegExp, string][] = [
  [/(^|\.)(chatgpt\.com|chat\.openai\.com)$/, "chatgpt"], [/(^|\.)perplexity\.ai$/, "perplexity"], [/(^|\.)claude\.ai$/, "claude"],
  [/^(gemini|bard)\.google\.com$/, "gemini"], [/^copilot\.microsoft\.com$/, "copilot"],
  [/(^|\.)google\.[a-z.]+$/, "google"], [/(^|\.)bing\.com$/, "bing"], [/(^|\.)(duckduckgo\.com|search\.yahoo\.com|ecosia\.org|yandex\.[a-z]+)$/, "other_search"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "linkedin"], [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"], [/(^|\.)(instagram|facebook|fb)\.com$/, "meta"],
  [/(^|\.)(twitter\.com|x\.com|t\.co)$/, "x"], [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"], [/(^|\.)reddit\.com$/, "reddit"],
];
const host = (u: string) => { try { return new URL(u.includes("://") ? u : `https://${u}`).hostname.toLowerCase(); } catch { return ""; } };

export function sourceOf(referrer: string, search: string, own = "ventureprepservices.com"): string {
  const q = new URLSearchParams(search);
  if (q.has("wa")) return "whatsapp";
  const utm = (q.get("utm_source") ?? "").toLowerCase().trim();
  if (utm) {
    const known = HOSTS.find(([re]) => re.test(host(utm)))?.[1] ?? HOSTS.find(([, name]) => name === utm)?.[1];
    return known ?? (/^[a-z0-9_-]{2,24}$/.test(utm) ? `utm_${utm}` : "other");
  }
  const h = host(referrer);
  if (!referrer || !h || h === own || h.endsWith(`.${own}`)) return "direct";
  return HOSTS.find(([re]) => re.test(h))?.[1] ?? "other_site";
}

const KEY = "vp-first-source";
export function firstSource(): string { try { return localStorage.getItem(KEY) ?? "unknown"; } catch { return "unknown"; } }
export function trackLanding(): void {
  const source = sourceOf(document.referrer, window.location.search, window.location.hostname.replace(/^www\./, ""));
  try {
    const before = localStorage.getItem(KEY);
    // A later visit from a named place says more than a first one typed in.
    if (!before || (before === "direct" && source !== "direct")) localStorage.setItem(KEY, source);
  } catch { /* storage blocked */ }
  // Shared links carry a private token in the address: only the first part is kept.
  const page = window.location.pathname.replace(/^\/(r|dataroom)\/.*/, "/$1");
  trackPerSession("landed", "landed", { source, page: page.slice(0, 120) });
}

const LABELS: Record<string, string> = {
  chatgpt: "ChatGPT", perplexity: "Perplexity", claude: "Claude", gemini: "Gemini", copilot: "Copilot", google: "Google", bing: "Bing", other_search: "Other search engines",
  linkedin: "LinkedIn", whatsapp: "WhatsApp", meta: "Facebook or Instagram", x: "X", youtube: "YouTube", reddit: "Reddit", direct: "Direct", other_site: "Another website", other: "Other", unknown: "Not recorded",
};
export const sourceLabel = (s: string) => LABELS[s] ?? s.replace(/^utm_/, "Link tag: ");
