// ── Simulator characters ─────────────────────────────────────────────────────
// The simulator never role-plays a real person. Each investor listing becomes an
// invented character: a fictional name and a plain description of the kind of fund
// ("Partner at a pan-African seed fund"). The real fund only shapes the thesis
// (sectors, stages, geography), and the lobby says so openly.
// Kept identical to frontend/src/lib/persona-character.ts (tested on both sides).

const NAMES = [
  "Amani Kariuki", "Tobi Adeyemi", "Lindiwe Dube", "Youssef Haddad", "Wanjiru Njoroge", "Kwame Asante",
  "Nadia Benali", "Chinedu Eze", "Zawadi Mushi", "Sipho Ndlovu", "Fatou Sow", "Daniel Otieno",
  "Aisha Bello", "Kofi Boateng", "Leila Mansour", "Tendai Moyo", "Grace Achieng", "Moussa Diop",
  "Ruth Nambi", "Samir Khalil", "Ebun Coker", "Thabo Mokoena", "Halima Juma", "Yaw Owusu",
];

/** Same listing → same character, every time. */
export function characterName(id: string): string {
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return NAMES[h % NAMES.length];
}

const AFRICA = /africa|pan-?african|sub-?saharan/i;
const REGION = /^(east|west|southern|north|central) africa$/i;

/** "a pan-African seed fund", "an impact-focused Kenya early-stage fund" … */
export function fundDescriptor(f: { stages?: string[]; geography?: string[]; is_impact?: boolean }): string {
  const geos = (f.geography ?? []).map((g) => String(g).trim()).filter(Boolean);
  const geo = geos.find((g) => REGION.test(g)) ?? (geos.some((g) => AFRICA.test(g)) ? "pan-African" : geos[0] && geos[0].length <= 20 ? geos[0] : "");
  const st = (f.stages ?? []).join(" ").toLowerCase();
  const stage = /pre-?seed|seed/.test(st) && !/series b|growth/.test(st) ? "seed" : /series b|growth|late/.test(st) ? "growth" : "early-stage";
  const words = [f.is_impact ? "impact-focused" : "", geo, stage, "fund"].filter(Boolean).join(" ");
  return `${/^[aeiou]/i.test(words) ? "an" : "a"} ${words}`;
}

/** Remove the real fund's (and person's) name from a description. */
export function scrubNames(text: string, names: (string | null | undefined)[]): string {
  let t = text;
  for (const n of names) {
    const s = (n ?? "").trim();
    if (s.length < 3) continue;
    t = t.replace(new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "the fund");
  }
  return t.replace(/\bthe fund's?\s+the fund\b/gi, "the fund");
}
