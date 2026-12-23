// ── MyGee on the website ───────────────────────────────────────────────────────
// The Application helper (/gee/helper) uses the same `gee` API as the Chrome
// extension, signed in as "VenturePrep website": answers come from the founder's
// own Vault, use the same free uses or package, and land in the same saved answers.
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";

export const GEE_STORE_URL: string = (import.meta.env.VITE_GEE_STORE_URL as string | undefined) ?? "";
const SESSION_KEY = "gee.web.session";

export class GeeWebError extends Error {
  constructor(message: string, public code: string, public status: number) { super(message); }
}

export interface GeeEntitlement {
  state: "suspended" | "no_subscription" | "expired" | "no_entitlement" | "allowance_used" | "free" | "active";
  uses: { allowance: number; used: number; remaining: number } | null;
  free?: { allowance: number; used: number; remaining: number } | null;
  message: string | null;
}
export interface GeeSuggestion {
  question: string; type: string;
  direct: { key: string; label: string; values: Array<{ value: string; from: string }> } | null;
  saved: { id: string; question: string; answer: string; similarity: number } | null;
  can_draft: boolean; missing: string[]; gaps: string[];
}
export interface GeeDraft {
  status: "ready" | "insufficient_information";
  answer_id?: string; kind?: "generated" | "reused"; generated_answer?: string; language?: string;
  character_count?: number; word_count?: number; within_limit?: boolean;
  character_limit?: number | null; word_limit?: number | null;
  missing_information?: Array<string | { key: string; label: string }>;
  verification_warnings?: Array<{ message?: string; sentence?: string } | string>;
  message?: string;
}

async function raw(method: string, path: string, body?: unknown, session?: string): Promise<any> {
  const { data: { session: auth } } = await supabase.auth.getSession();
  if (!auth) throw new GeeWebError("Sign in to use MyGee.", "auth_required", 401);
  const headers: Record<string, string> = { ...functionRegionHeaders(), "x-client-info": "gee-web/1.0.0" };
  if (session) headers["x-gee-session"] = session;
  if (method !== "GET") headers["idempotency-key"] = crypto.randomUUID();
  const { data, error } = await supabase.functions.invoke(`gee/v1${path}`, { method: method as "GET" | "POST", headers, body: body as Record<string, unknown> | undefined });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let parsed: { error?: string; code?: string } = {};
    try { parsed = ctx ? await ctx.json() : {}; } catch { /* not JSON */ }
    throw new GeeWebError(parsed.error ?? "MyGee couldn't be reached. Try again.", parsed.code ?? "network", ctx?.status ?? 0);
  }
  return data;
}

/** One MyGee sign-in per website sign-in, kept for this tab. */
async function session(): Promise<string> {
  const { data: { session: auth } } = await supabase.auth.getSession();
  const key = `${SESSION_KEY}:${auth?.user.id ?? ""}`;
  const known = sessionStorage.getItem(key);
  if (known) return known;
  const r = await raw("POST", "/auth/session", { device_label: "VenturePrep website" });
  sessionStorage.setItem(key, r.session_id);
  return r.session_id;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  try {
    return await raw(method, path, body, await session());
  } catch (e) {
    // the website sign-in changed (new token session): register again once
    if (e instanceof GeeWebError && ["session_required", "session_mismatch", "session_revoked"].includes(e.code)) {
      for (let i = sessionStorage.length - 1; i >= 0; i--) { const k = sessionStorage.key(i); if (k?.startsWith(SESSION_KEY)) sessionStorage.removeItem(k); }
      return await raw(method, path, body, await session());
    }
    throw e;
  }
}

export const geeWeb = {
  entitlements: () => call<GeeEntitlement>("GET", "/entitlements"),
  suggest: (question: string) => call<GeeSuggestion>("POST", "/applications/suggest", { question }),
  draft: (question: string, opts: { reuse_memory_id?: string; tone?: string; char_limit?: number | null; word_limit?: number | null } = {}) =>
    call<GeeDraft>("POST", "/applications/generate-answer", {
      question, tone: opts.tone ?? "plain", reuse_memory_id: opts.reuse_memory_id,
      field: { tag: "textarea", char_limit: opts.char_limit ?? null, word_limit: opts.word_limit ?? null },
    }),
  save: (question: string, answer: string, answer_id?: string) => call<{ id: string }>("POST", "/memory/save-answer", { question, answer, answer_id }),
};

/** Questions pasted from a form: one per line or numbered; short labels kept, blank lines dropped. */
export function splitQuestions(text: string): string[] {
  const lines = (text ?? "").split(/\r?\n/).map((l) => l.replace(/^\s*(\d+[.)]|[-*•])\s*/, "").trim()).filter((l) => l.length >= 3);
  return [...new Set(lines)].slice(0, 30);
}

/** "(max 200 words)" / "500 characters" in the question itself. */
export function limitsIn(question: string): { char_limit: number | null; word_limit: number | null } {
  const w = question.match(/(\d{2,5})\s*words?/i);
  const c = question.match(/(\d{2,6})\s*(characters?|chars?)/i);
  return { word_limit: w ? Number(w[1]) : null, char_limit: c ? Number(c[1]) : null };
}
