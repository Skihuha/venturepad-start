// ── MyGee's tasks: loading the rows, offering, listing ───────────────────────
// The rules are in cohort-core.ts, the doing is in SQL (gee_task_decide). This file
// reads what the rules need and saves what they offer. Used by the gee-tasks and
// cohort-jobs functions and by MyGee's chat.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { type FounderInput, founderTasks, staffTasks, type TaskDraft, type TrackerRow } from "./cohort-core.ts";
import { nairobiDay } from "./tz.ts";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

/** The cohorts this person is in now (cohort_mine), live ones first. */
export async function myCohorts(admin: SupabaseClient, uid: string): Promise<Row[]> {
  const { data, error } = await admin.rpc("cohort_mine", { _actor: uid });
  if (error) throw new Error(`cohort_mine: ${error.message}`);
  return (data ?? []) as Row[];
}

export async function founderInput(admin: SupabaseClient, uid: string, cohortId?: string | null): Promise<FounderInput> {
  const mine = await myCohorts(admin, uid);
  const c = mine.find((x) => x.role === "founder" && x.status === "live" && (!cohortId || x.id === cohortId));
  const [home, profile, deck] = await Promise.all([
    c ? admin.rpc("cohort_home", { _actor: uid, _cohort: c.id }) : Promise.resolve({ data: null, error: null }),
    admin.from("founder_profiles").select("id, startup_name, full_name").eq("user_id", uid).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("deck_reviews").select("id, health, created_at, result").eq("user_id", uid).eq("status", "done").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (home.error) throw new Error(`cohort_home: ${home.error.message}`);
  const fid = (profile.data as Row | null)?.id;
  const { data: tracker } = fid
    ? await admin.from("crm_investor_entries").select("id, name, organization, stage_id, email, last_contact, next_follow_up, updated_at").eq("founder_id", fid).order("updated_at", { ascending: false }).limit(200)
    : { data: [] };
  const { data: prof } = await admin.from("profiles").select("full_name").eq("id", uid).maybeSingle();
  const d = deck.data as Row | null;
  const changes = Array.isArray(d?.result?.deck?.top_changes) ? d!.result.deck.top_changes.map((x: Row) => String(x?.change ?? "")).filter(Boolean).slice(0, 3) : [];
  return {
    uid, name: prof?.full_name ?? (profile.data as Row | null)?.full_name ?? null, startup: (profile.data as Row | null)?.startup_name || c?.startup || null,
    today: (home.data as Row | null)?.cohort?.today ?? nairobiDay(), home: home.data as Row | null, tracker: (tracker ?? []) as TrackerRow[],
    deck: d ? { id: d.id, health: d.health, created_at: d.created_at, changes } : null,
  };
}

export async function putTask(admin: SupabaseClient, uid: string, t: TaskDraft): Promise<string | null> {
  const { data, error } = await admin.rpc("gee_task_put", { _user: uid, _t: t });
  if (error) { console.warn("[gee-tasks] put", error.message); return null; }
  return (data as string | null) ?? null;
}

/** Settles what got done, offers what fits now, and returns the list. */
export async function refreshFounder(admin: SupabaseClient, uid: string, input?: FounderInput): Promise<Row[]> {
  const i = input ?? await founderInput(admin, uid);
  await admin.rpc("gee_tasks_settle", { _user: uid });
  for (const t of founderTasks(i)) await putTask(admin, uid, t);
  const { data } = await admin.rpc("gee_tasks_list", { _user: uid, _audience: "founder", _cohort: null });
  return (data ?? []) as Row[];
}

export async function refreshStaff(admin: SupabaseClient, uid: string, cohortId: string, overview?: Row): Promise<{ tasks: Row[]; overview: Row }> {
  let v = overview;
  if (!v) {
    const { data, error } = await admin.rpc("cohort_overview", { _actor: uid, _cohort: cohortId });
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    v = data as Row;
  }
  if (v.cohort.status === "live") {
    const { data: p } = await admin.from("profiles").select("full_name").eq("id", uid).maybeSingle();
    for (const t of staffTasks({ uid, me: p?.full_name ?? null, overview: v, today: v.cohort.today })) await putTask(admin, uid, t);
    // a check-in whose reason is gone isn't worth sending any more
    const keys = new Set((v.attention ?? []).map((a: Row) => `${a.startup_id}:message_${a.rule}`));
    const { data: open } = await admin.from("gee_tasks").select("id, startup_id, kind").eq("user_id", uid).eq("cohort_id", cohortId).eq("audience", "staff").eq("status", "open").like("kind", "message_%");
    const stale = (open ?? []).filter((t: Row) => !keys.has(`${t.startup_id}:${t.kind}`)).map((t: Row) => t.id);
    if (stale.length) await admin.from("gee_tasks").update({ status: "expired" }).in("id", stale);
  }
  const { data } = await admin.rpc("gee_tasks_list", { _user: uid, _audience: "staff", _cohort: cohortId });
  return { tasks: (data ?? []) as Row[], overview: v };
}
