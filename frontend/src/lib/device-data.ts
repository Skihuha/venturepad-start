// ── What a person leaves behind on a shared computer ─────────────────────────
// Some screens remember private things on the device: the M-Pesa number, runway and
// cap-table figures, a half-finished Founder DNA. They must not greet the next person.
//   • "Sign out" clears them.
//   • A different account signing in clears them too (after an idle sign-out, which keeps
//     them so the same person finds their work again).
// A programme invite being answered ("vp-join") stays: it works only for the email it was sent
// to, and signing out of the wrong account is part of answering it.
// Settings that aren't private (theme, menu layout, "tip seen") stay.
import { DNA_DRAFT_KEY, DNA_V4_DRAFT_KEY } from "@/lib/founder-dna";

const OWNER_KEY = "vp-device-owner";
const PRIVATE = [DNA_DRAFT_KEY, DNA_V4_DRAFT_KEY, "vp-dna-pending", "vp-dna-email", "vp_mpesa_phone", "vp-article-draft"];
const PRIVATE_PREFIXES = ["vp_toolbox_", "vp_sim_active"];

export function clearDeviceData() {
  for (const get of [() => localStorage, () => sessionStorage]) {
    try {
      const s = get();
      Object.keys(s).filter((k) => PRIVATE.includes(k) || PRIVATE_PREFIXES.some((p) => k.startsWith(p))).forEach((k) => s.removeItem(k));
    } catch { /* storage blocked: nothing was kept */ }
  }
  try { localStorage.removeItem(OWNER_KEY); } catch { /* same */ }
}

/** Call when someone is signed in. Clears the previous account's things, never the same person's. */
export function claimDevice(userId: string) {
  try {
    const owner = localStorage.getItem(OWNER_KEY);
    if (owner === userId) return;
    if (owner) clearDeviceData();
    localStorage.setItem(OWNER_KEY, userId);
  } catch { /* storage blocked */ }
}
