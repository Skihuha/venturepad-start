// ── investor-agent: past lists ──
import { type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { type Criteria } from "../_shared/investor-match.ts";
import { HttpError, UUID, delivered } from "../_shared/investor-search.ts";
import { type Any, type Result } from "./common.ts";
import { sectorMap } from "./search.ts";
import { withEnrichment } from "./deep-dive.ts";

// ── list / get ─────────────────────────────────────────────────────────────
export async function list(admin: SupabaseClient, uid: string) {
  const { data } = await admin.from("investor_agent_runs").select("id, criteria, charged, created_at, results").eq("user_id", uid).order("created_at", { ascending: false }).limit(30);
  return { runs: ((data ?? []) as Any[]).map((r) => ({ id: r.id, criteria: r.criteria, charged: r.charged, created_at: r.created_at, names: ((r.results ?? []) as Result[]).map((x) => x.name) })) };
}

export async function getRun(admin: SupabaseClient, uid: string, id: string) {
  if (!UUID.test(id)) throw new HttpError(404, "We couldn't find that list.");
  const { data: run } = await admin.from("investor_agent_runs").select("id, user_id, criteria, results, charged, created_at").eq("id", id).maybeSingle();
  if (!run || run.user_id !== uid) throw new HttpError(404, "We couldn't find that list.");
  const cr = run.criteria as Criteria;
  const [results, map] = await Promise.all([
    withEnrichment(admin, run.results as Result[], cr),
    cr?.sector ? sectorMap(admin, cr, new Set(await delivered(admin, uid))) : Promise.resolve([]),
  ]);
  return { id: run.id, criteria: run.criteria, created_at: run.created_at, delivered: run.charged, results, sector_map: map };
}
