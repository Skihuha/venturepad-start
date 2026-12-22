// ── AI circuit breaker ──────────────────────────────────────────────────────
// A hard-down or billing-exhausted provider should not make every request pay a
// full timeout before the chain falls through to the backup. This keeps a tiny
// per-entry ("groq:openai/gpt-oss-120b") record of recent failures: once an entry
// trips, runChain skips it for a cooldown and goes straight to the next model,
// so one dead provider doesn't slow every agent (review 2026-12 / Audit 01, F).
//
// What trips it:
//   • a terminal error at once — 401/403 (auth/policy), 402 (credits used up),
//     404 (model retired): retrying these inside the cooldown cannot help.
//   • repeated transient failures — 5xx or a timeout (504), once FAIL_THRESHOLD
//     in a row is reached. A single blip does not trip it.
// What never trips it: 429 (busy) — that is normal load; the chain's own short
// wait-and-move handles it, and the breaker leaves the entry available.
// Any success clears the entry immediately.
//
// State lives in the function instance's memory (per isolate). That is enough:
// a tripped entry is skipped by every request this isolate serves during the
// cooldown, which is where the latency saving is. It is not shared across
// isolates and does not need to be.

const COOLDOWN_MS = Number(Deno.env.get("AI_BREAKER_COOLDOWN_MS") ?? 60_000);
const FAIL_THRESHOLD = Number(Deno.env.get("AI_BREAKER_FAILS") ?? 3);

interface Entry { openUntil: number; fails: number }
const state = new Map<string, Entry>();

function isTerminal(status: number): boolean {
  return status === 401 || status === 402 || status === 403 || status === 404;
}
function isTransientFail(status: number): boolean {
  // 504 is our timeout; 5xx is a provider fault. 429 (busy) is deliberately excluded.
  return status === 504 || (status >= 500 && status <= 599);
}

/** True while `entry` is tripped: runChain should skip it without calling the provider. */
export function breakerOpen(entry: string, now: number = Date.now()): boolean {
  const e = state.get(entry);
  return !!e && e.openUntil > now;
}

/** Record a failure. Trips the entry on a terminal status, or after FAIL_THRESHOLD transient ones. */
export function breakerTrip(entry: string, status: number, now: number = Date.now()): void {
  if (status === 429) return; // busy is not a fault
  const e = state.get(entry) ?? { openUntil: 0, fails: 0 };
  e.fails += 1;
  if (isTerminal(status) || (isTransientFail(status) && e.fails >= FAIL_THRESHOLD)) {
    e.openUntil = now + COOLDOWN_MS;
    e.fails = 0; // start the next window fresh once it reopens
  }
  state.set(entry, e);
}

/** A good call clears the entry so it is fully trusted again. */
export function breakerReset(entry: string): void {
  state.delete(entry);
}

/** Tests only: wipe all breaker state. */
export function __resetBreakers(): void {
  state.clear();
}
