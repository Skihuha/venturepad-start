// ── G: who the character is ───────────────────────────────────────────────────
// G (said "Gee") is the giraffe from the VenturePrep logo, given a job: the
// fundraising scout. G guides; VenturePrep's tools do the work and the founder
// decides. Dialogue lives in content/g-copy.ts, never inside components.
//
// G is always "G". Not "V" and not Vee: Vee is the separate chat assistant.

export const G_PERSONA = {
  name: "G",
  pronunciation: "Gee",
  role: "Fundraising Scout",
  personality: ["observant", "intelligent", "direct", "patient", "resourceful", "quietly confident"],
  tagline: "See further. Prepare better. Move smarter.",
  principle: "G is the guide. VenturePrep is the intelligence.",
} as const;

/** Rules every line of G's copy follows. Kept here so reviewers can check copy against them. */
export const G_VOICE_RULES = [
  "Conversational professional English.",
  "Short sentences.",
  "Explain fundraising terms plainly.",
  "Encourage only with evidence from the founder's own results.",
  "Name weaknesses directly.",
  "No generic motivational lines.",
  "Never promise investment or a raise.",
  "Never invent investor information.",
  "Never claim an action that did not happen.",
  "Don't interrupt: G speaks when asked, or once at the start of a task.",
] as const;
