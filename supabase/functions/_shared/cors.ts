// ── CORS: which browser origins may read our functions' answers ─────────────
// Every call is still checked by its bearer token; this only stops other websites'
// scripts from reading responses in a visitor's browser. Allowed: our own sites, the
// Lovable and Vercel addresses of this project, local development, and browser
// extensions (MyGee; its Web Store id isn't known before publishing). Add more with the
// ALLOWED_ORIGINS environment variable (comma-separated, exact origins).
// Requests without an Origin header (cron jobs, server tools) are unaffected.

import { traced } from "./trace.ts";

const RULES: RegExp[] = [
  /^https:\/\/(www\.)?ventureprepservices\.com$/,
  /^https:\/\/(www\.)?ventureprep\.app$/,
  /^https:\/\/venture-?prep[a-z0-9-]*\.lovable\.app$/,
  /^https:\/\/[a-z0-9-]+\.lovableproject\.com$/,
  // Vercel: the production names, and previews in our own team only (…-skihuha-2554s-projects.vercel.app);
  // anyone can name a Vercel project "venturepad-…", so a bare prefix isn't enough (review 2026-12, B6).
  /^https:\/\/venture-?(pad|prep)(-start)?\.vercel\.app$/,
  /^https:\/\/venture-?(pad|prep)[a-z0-9-]*-skihuha-2554s-projects\.vercel\.app$/,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
];

// MyGee's Chrome extension. Until it has a Web Store id every extension origin passes (each call
// still needs the founder's token); set EXTENSION_IDS (comma-separated ids) to allow only those.
const EXTENSION = /^chrome-extension:\/\/([a-p]{32})$/;
function extensionAllowed(origin: string): boolean {
  const m = origin.match(EXTENSION);
  if (!m) return false;
  const ids = (Deno.env.get("EXTENSION_IDS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return !ids.length || ids.includes(m[1]);
}

export function originAllowed(origin: string | null, extra = Deno.env.get("ALLOWED_ORIGINS") ?? ""): boolean {
  if (!origin) return false;
  if (extra.split(",").map((s) => s.trim()).filter(Boolean).includes(origin)) return true;
  return RULES.some((r) => r.test(origin)) || extensionAllowed(origin);
}

/** Rewrites Access-Control-Allow-Origin on every response: the caller's origin when allowed, none otherwise. */
export function withCors(handler: (req: Request) => Response | Promise<Response>): (req: Request) => Promise<Response> {
  return async (req) => {
    const res = await handler(req);
    const origin = req.headers.get("origin");
    if (!origin) return res; // not a browser cross-origin call: leave as is
    const headers = new Headers(res.headers);
    if (originAllowed(origin)) headers.set("Access-Control-Allow-Origin", origin);
    else headers.delete("Access-Control-Allow-Origin");
    const vary = headers.get("Vary");
    headers.set("Vary", vary ? (/\borigin\b/i.test(vary) ? vary : `${vary}, Origin`) : "Origin");
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  };
}

/** Deno.serve with the origin rule above, a request id and structured logs (trace.ts). */
export const serveWithCors = (handler: (req: Request) => Response | Promise<Response>) => Deno.serve(withCors(traced(handler)));
