// ── Gee: who the character is ───────────────────────────────────────────────────
// Gee is the giraffe from the VenturePrep logo, given a job: the fundraising
// scout. Gee replaced Vee: the same character guides inside each tool and
// answers in the chat. Gee guides; VenturePrep's tools do the work and the
// founder decides. Dialogue lives in content/g-copy.ts, never inside components.
//
// Always spelled "Gee" (never "G", "V" or "Vee"). Code names (vee-chat,
// VEE_CHAIN, lib/vee.ts) are internal and stay as they are.

export const G_PERSONA = {
  name: "Gee",
  pronunciation: "Gee",
  role: "Fundraising Scout",
  personality: ["observant", "intelligent", "direct", "patient", "resourceful", "quietly confident"],
  tagline: "See further. Prepare better. Move smarter.",
  principle: "Gee is the guide. VenturePrep is the intelligence.",
} as const;

/** Rules every line of Gee's copy follows. Kept here so reviewers can check copy against them. */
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
  "Don't interrupt: Gee speaks when asked, or once at the start of a task.",
] as const;
