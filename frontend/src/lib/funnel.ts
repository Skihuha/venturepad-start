// ── Funnel events ────────────────────────────────────────────────────────────
// Small, named steps (signup_step, dna_done, tool_open, paywall_seen,
// checkout_started, paid…) written through the track_event RPC, so the admin
// funnel can show where people stop. Never blocks the page; never throws.
import { supabase } from "@/lib/supabase";

const SESSION_KEY = "vp_session_token";

export function getSessionToken(): string {
  try {
    let token = sessionStorage.getItem(SESSION_KEY);
    if (!token) {
      token = crypto.randomUUID();
      sessionStorage.setItem(SESSION_KEY, token);
    }
    return token;
  } catch {
    return "";
  }
}

export type FunnelEvent =
  | "signup_step" | "signup_done" | "login_done"
  | "welcome_need" | "dna_started" | "dna_done"
  | "tool_open" | "first_result" | "paywall_seen" | "checkout_started" | "paid"
  | "tool_feedback" | "search_used" | "sample_viewed" | "install_prompt" | "home_visit"
  | "report_emailed" | "dna_guest_emailed" | "weekly_optin" | "google_prompt"
  | "match_cta"
  | "welcome_open" | "welcome_begin" | "welcome_choice" | "welcome_skip"
  | "onboard_step" | "onboard_skip" | "goal_set" | "practice_slot" | "thesis_drafted" | "gee_point" | "gee_walk" | "gee_voice" | "gee_draw" | "gee_follow" | "gee_colour" | "onboard_voice"
  | "gee_page_view" | "gee_install_click" | "gee_uninstalled" | "gee_web_draft"
  | "gee_task" | "cohort_joined"
  | "review_link_made" | "shared_review_view" | "shared_review_signup" | "shared_review_download"
  | "market_explore" | "market_pulse" | "market_leads" | "market_coinvestors" | "market_focus" | "market_round" | "market_export" | "market_save" | "market_ask" | "market_public_view" | "market_coinvest"
  | "dna_context_done" | "dna_chapter_done" | "dna_story_done" | "dna_gate_shown" | "dna_report_viewed" | "dna_is_this_you" | "dna_counter_clicked";

// ── Real visitors only ───────────────────────────────────────────────────────
// Scripts and test browsers made most of the early funnel (sign-up steps 2 s apart).
// Nothing is recorded from an automated browser, and events wait for the first real
// tap, key, scroll or wheel in this tab; events from a tab nobody touched are dropped.
const BOT_UA = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|phantom|puppeteer|playwright|selenium/i;

export function isAutomated(): boolean {
  try {
    if (typeof navigator === "undefined") return true;
    return navigator.webdriver === true || BOT_UA.test(navigator.userAgent || "");
  } catch { return false; }
}

let human = false;
const waiting: Array<() => void> = [];
function markHuman(e: Event) {
  if (!e.isTrusted || human) return;
  human = true;
  for (const ev of ["pointerdown", "keydown", "touchstart", "scroll", "wheel"]) window.removeEventListener(ev, markHuman, true);
  waiting.splice(0).forEach((f) => f());
}
if (typeof window !== "undefined") {
  for (const ev of ["pointerdown", "keydown", "touchstart", "scroll", "wheel"]) window.addEventListener(ev, markHuman, { capture: true, passive: true });
}

/** Runs `send` once a real person has used this tab; never for automated browsers. */
export function whenHuman(send: () => void): void {
  if (isAutomated()) return;
  if (human) { send(); return; }
  if (waiting.length < 50) waiting.push(send);
}

export function trackEvent(event: FunnelEvent, props: Record<string, string | number | boolean | null> = {}): void {
  whenHuman(() => {
    const token = getSessionToken();
    void Promise.resolve(
      supabase.rpc("track_event" as any, { _token: token.length >= 16 ? token : null, _event: event, _props: props }),
    ).catch(() => { /* analytics never breaks the page */ });
  });
}

/** Fire once per browser for a key (e.g. the first time a tool is opened). */
export function trackOnce(key: string, event: FunnelEvent, props: Record<string, string | number | boolean | null> = {}): void {
  try {
    const k = `vp-ev:${key}`;
    if (localStorage.getItem(k)) return;
    localStorage.setItem(k, "1");
  } catch { /* storage blocked: still record */ }
  trackEvent(event, props);
}

/** The first real result a founder gets, from any tool (once per browser). */
export const trackFirstResult = (tool: string) => trackOnce("first-result", "first_result", { tool });

/** Once per browser session (a tab's lifetime), e.g. a homepage visit. */
export function trackPerSession(key: string, event: FunnelEvent, props: Record<string, string | number | boolean | null> = {}): void {
  try {
    const k = `vp-sev:${key}`;
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
  } catch { /* storage blocked: still record */ }
  trackEvent(event, props);
}
