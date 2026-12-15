// ── investor-agent: the nightly data drive ──
import { type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { readInvestorSite } from "./deep-dive.ts";

// ── Data drive: fill directory gaps from investors' own sites ──────────────
export async function dataDrive(admin: SupabaseClient, limit: number) {
  const started = Date.now();
  const { data: queue, error } = await admin.rpc("investor_data_queue", { _limit: Math.min(Math.max(limit, 1), 60) });
  if (error) throw new Error(`queue: ${error.message}`);
  let read = 0, filled = 0, failed = 0;
  for (const q of (queue ?? []) as { id: string; name: string; website: string }[]) {
    if (Date.now() - started > 120_000) break;          // stay inside the function's time limit
    const x = await readInvestorSite(admin, q.id, q.name, q.website);
    const now = new Date().toISOString();
    if (!x.ok) { failed++; await admin.from("investors").update({ site_facts_at: now }).eq("id", q.id); continue; }
    read++;
    // Only fill what's empty, and only from what their own site says.
    const { data: inv } = await admin.from("investors").select("ticket_min_usd, ticket_max_usd, stages_focus, application_url").eq("id", q.id).maybeSingle();
    const patch: Record<string, unknown> = { site_facts_at: now };
    if (inv && inv.ticket_min_usd == null && inv.ticket_max_usd == null && (x.facts.ticket_min_usd || x.facts.ticket_max_usd)) {
      patch.ticket_min_usd = x.facts.ticket_min_usd; patch.ticket_max_usd = x.facts.ticket_max_usd;
    }
    if (inv && !(inv.stages_focus ?? []).length && x.facts.stages.length) patch.stages_focus = x.facts.stages;
    if (inv && !inv.application_url && x.facts.apply_url) patch.application_url = x.facts.apply_url;
    if (Object.keys(patch).length > 1) filled++;
    await admin.from("investors").update(patch).eq("id", q.id);
    if (x.facts.emails.length) {
      const { data: known } = await admin.from("investor_contacts").select("email").eq("investor_id", q.id);
      const have = new Set(((known ?? []) as { email: string | null }[]).map((k) => (k.email ?? "").toLowerCase()));
      const add = x.facts.emails.filter((e) => !have.has(e)).map((email) => ({ investor_id: q.id, contact_name: "Public email", email, source: x.facts.sources[0] ?? q.website }));
      if (add.length) await admin.from("investor_contacts").insert(add);
    }
  }
  return { queued: (queue ?? []).length, read, filled, failed, seconds: Math.round((Date.now() - started) / 1000) };
}
