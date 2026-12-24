// ── gee-tasks: MyGee does the work, with the person's yes ────────────────────
// POST {action, …} with the user's token:
//   list    {cohort_id?}                 → {tasks}: a founder's open tasks and what came of recent ones
//   staff   {cohort_id}                  → {tasks}: the same for a programme's team
//   decide  {task_id, yes, edit?}        → {task}: yes does it as that person (gee_task_decide), no closes it
//   reword  {task_id, text, wish?}       → {text, changed}: the draft in better words, or unchanged when
//                                          the new version adds anything (20 a day)
// Rules pick the tasks (_shared/cohort-core.ts); nothing is sent, saved or shared before a yes.
import { serveWithCors } from "../_shared/cors.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { aiChain, chainFromEnv } from "../_shared/ai.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
import { BodyError, readJson } from "../_shared/body.ts";
import { call, HttpError, needTwoStep } from "../_shared/cohort-access.ts";
import { rewordIsSafe, rewordMessages } from "../_shared/cohort-core.ts";
import { logError } from "../_shared/error-log.ts";
import { refreshFounder, refreshStaff } from "../_shared/gee-tasks.ts";
import { allow, daily } from "../_shared/rate-limit.ts";
import { withErrorCode } from "../_shared/respond.ts";
setAiAgent("gee-tasks");

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHAIN = () => chainFromEnv("GEE_TASK_CHAIN", ["groq:openai/gpt-oss-120b", "groq:openai/gpt-oss-20b"]);

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const auth = req.headers.get("Authorization") ?? "";
  const { data: { user } } = await createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } }).auth.getUser();
  if (!user) return json({ error: "Your session has ended — sign in again", code: "auth_required" }, 401);
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  try {
    // deno-lint-ignore no-explicit-any
    const b: any = await readJson(req, 32_000);
    if (!(await allow(admin, { key: `min:gee-tasks:${user.id}`, limit: 40, windowS: 60 }))) throw new HttpError(429, "Slow down a little and try again in a minute.", "rate_limited");
    if (b.action === "list") return json({ tasks: await refreshFounder(admin, user.id) });
    if (b.action === "staff") {
      if (!UUID.test(String(b.cohort_id))) throw new HttpError(400, "Which programme?");
      await needTwoStep(admin, user.id, auth);
      try { return json({ tasks: (await refreshStaff(admin, user.id, b.cohort_id)).tasks }); }
      catch (e) { if ((e as { code?: string }).code === "42501" || (e as { code?: string }).code === "P0002") throw new HttpError(404, "Programme not found"); throw e; }
    }
    if (!UUID.test(String(b.task_id))) throw new HttpError(400, "Which task?");
    const { data: t } = await admin.from("gee_tasks").select("id, audience, title, draft").eq("id", b.task_id).eq("user_id", user.id).maybeSingle();
    if (!t) throw new HttpError(404, "That one is gone. Refresh to see what's next.");
    if (t.audience === "staff") await needTwoStep(admin, user.id, auth);
    if (b.action === "decide") {
      const edit: Record<string, string> = {};
      for (const k of ["text", "date", "local"]) if (typeof b.edit?.[k] === "string") edit[k] = b.edit[k].slice(0, 4000);
      return json({ task: await call(admin, "gee_task_decide", { _actor: user.id, _task: t.id, _yes: b.yes === true, _edit: edit }) });
    }
    if (b.action === "reword") {
      const text = String(b.text ?? t.draft ?? "").trim().slice(0, 3000), wish = String(b.wish ?? "").trim().slice(0, 200);
      if (text.length < 5) throw new HttpError(400, "Write something first");
      if (!(await allow(admin, daily("gee-reword", user.id, 20)))) throw new HttpError(429, "That's 20 rewrites today. More tomorrow.", "rate_limited");
      try {
        const r = await aiChain(CHAIN(), rewordMessages(text, wish, t.title), { user: user.id, maxTokens: 500, temperature: 0.4, timeoutMs: 15_000, maxWaitS: 3 });
        const out = (r.text ?? "").trim().replace(/^["“]+|["”]+$/g, "").trim();
        if (rewordIsSafe(text, out, wish)) return json({ text: out, changed: true });
      } catch (e) { console.warn("[gee-tasks] reword", (e as Error).message); }
      return json({ text, changed: false });
    }
    throw new HttpError(400, "Unknown action");
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
    if (e instanceof BodyError) return json({ error: e.message, code: e.code }, e.status);
    await logError("gee-tasks", (e as Error).message, null, user.id);
    return json({ error: "Something went wrong. Try again." }, 500);
  }
});
