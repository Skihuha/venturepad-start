// ── Request tracing and structured logs ──────────────────────────────────────
// serve() wraps every Edge Function. Each request gets one id, carried through the
// whole call (AsyncLocalStorage) so its log lines, its error_logs rows and the
// x-request-id header a person can quote all match. One JSON line is written per
// request that failed or was slow; healthy fast ones are already in Supabase's own
// request log. Lines hold no request bodies, tokens, query strings or personal data.
// Find a request: Supabase → Logs → Edge Functions → search the request id.
import { AsyncLocalStorage } from "node:async_hooks";
import { currentAgent, setUserSource } from "./ai-usage.ts";

const store = new AsyncLocalStorage<{ id: string; user: string | null }>();
// Model calls are logged under the person whose request they belong to (ai_calls.user_id).
setUserSource(() => store.getStore()?.user ?? null);
const SLOW_MS = 10_000;
const ID = /^[A-Za-z0-9._-]{8,64}$/;

/** The id of the request being handled, or null outside one. */
export function requestId(): string | null {
  return store.getStore()?.id ?? null;
}

/** The account id in the caller's token, for the usage log only: never an access check (functions
 *  verify the token themselves before any model call). Null for visitors, keys and cron jobs. */
export function callerId(authHeader: string | null): string | null {
  try {
    const part = (authHeader ?? "").replace(/^Bearer\s+/i, "").split(".")[1] ?? "";
    const p = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=")));
    return p?.role === "authenticated" && /^[0-9a-f-]{36}$/i.test(String(p.sub)) ? String(p.sub) : null;
  } catch { return null; }
}

/** The gateway's id first, then the caller's (when well formed), else a new one. */
export function pickRequestId(h: Headers): string {
  for (const k of ["sb-request-id", "x-request-id"]) {
    const v = h.get(k);
    if (v && ID.test(v)) return v;
  }
  return crypto.randomUUID();
}

export type Level = "info" | "warn" | "error";

/** One JSON log line. Pass codes, counts and ids only: never bodies, emails or tokens. */
export function log(level: Level, event: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({ level, event, fn: currentAgent(), request_id: requestId(), ...fields });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

type Handler<A extends unknown[]> = (req: Request, ...rest: A) => Response | Promise<Response>;

/** Gives a handler an id, a log line when it fails or is slow, and a JSON 500 if it throws. */
export function traced<A extends unknown[]>(handler: Handler<A>, slowMs = SLOW_MS): (req: Request, ...rest: A) => Promise<Response> {
  return (req, ...rest) => {
    const id = pickRequestId(req.headers);
    return store.run({ id, user: callerId(req.headers.get("authorization")) }, async () => {
      const t0 = Date.now();
      let res: Response;
      try {
        res = await handler(req, ...rest);
      } catch (e) {
        log("error", "unhandled", { method: req.method, path: new URL(req.url).pathname, message: String((e as Error)?.message ?? e).slice(0, 300) });
        res = new Response(JSON.stringify({ error: "Something went wrong. Please try again.", code: "server_error", request_id: id }), {
          status: 500,
          headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" },
        });
      }
      const ms = Date.now() - t0;
      if (res.status >= 500 || ms >= slowMs) {
        log(res.status >= 500 ? "error" : "warn", res.status >= 500 ? "request_failed" : "request_slow", {
          method: req.method, path: new URL(req.url).pathname, status: res.status, ms,
        });
      }
      return withId(res, id);
    });
  };
}

function withId(res: Response, id: string): Response {
  if (res.headers.has("x-request-id")) return res; // the function sets its own (gee)
  const headers = new Headers(res.headers);
  headers.set("x-request-id", id);
  if (headers.has("Access-Control-Allow-Origin") && !headers.has("Access-Control-Expose-Headers")) {
    headers.set("Access-Control-Expose-Headers", "x-request-id");
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

/** Deno.serve with tracing. */
export const serve = (handler: Handler<[Deno.ServeHandlerInfo]>) => Deno.serve(traced(handler));
