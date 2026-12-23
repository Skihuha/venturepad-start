// ── MyGee's colour: the founder's pick for MyGee's ring, outline and accents ──────
// A small, personal touch from onboarding (and the Ask MyGee panel). Sets --g-tint
// on the page; styles/g.css uses it for MyGee's avatar ring, the outline MyGee draws
// round a part and the accents in MyGee's artwork. Kept on this device only
// (localStorage). The coat itself never changes: MyGee is the logo giraffe.
export interface GeeColour { key: string; name: string; hsl: string }

export const GEE_COLOURS: GeeColour[] = [
  { key: "green", name: "Green", hsl: "96 66% 58%" },
  { key: "sky", name: "Sky", hsl: "205 85% 58%" },
  { key: "sunset", name: "Sunset", hsl: "24 92% 58%" },
  { key: "gold", name: "Gold", hsl: "45 92% 55%" },
  { key: "violet", name: "Violet", hsl: "265 75% 66%" },
  { key: "rose", name: "Rose", hsl: "335 80% 64%" },
];
export const DEFAULT_GEE_COLOUR = "green";
const KEY = "vp-gee-colour";
export const GEE_COLOUR_EVENT = "vp:gee-colour";

/** Pure: a stored key, or the default when missing or unknown. */
export function colourFor(key: string | null | undefined): GeeColour {
  return GEE_COLOURS.find((c) => c.key === key) ?? GEE_COLOURS[0];
}

export function geeColour(): GeeColour {
  try { return colourFor(localStorage.getItem(KEY)); } catch { return GEE_COLOURS[0]; }
}

function apply(c: GeeColour) {
  if (typeof document === "undefined") return;
  if (c.key === DEFAULT_GEE_COLOUR) document.documentElement.style.removeProperty("--g-tint");
  else document.documentElement.style.setProperty("--g-tint", c.hsl);
}

export function setGeeColour(key: string) {
  const c = colourFor(key);
  try { localStorage.setItem(KEY, c.key); } catch { /* private mode: this visit only */ }
  apply(c);
  window.dispatchEvent(new CustomEvent(GEE_COLOUR_EVENT, { detail: c.key }));
}

/** Called once at start-up (main.tsx); follows changes made in other tabs. */
export function initGeeColour() {
  apply(geeColour());
  window.addEventListener("storage", (e) => { if (e.key === KEY) apply(colourFor(e.newValue)); });
}
