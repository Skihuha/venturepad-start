// ── gee handlers: Circle with MyGee (every query scoped to ctx.uid) ────────────
// The founder circles part of any page in the extension (a LinkedIn profile, a
// fund's team page, a funding call). capture/read says what it is, checked
// against the circled text (_shared/gee/capture.ts), and whether the firm is an
// investor in VenturePrep's records (rounds in the last two years, fit with the
// founder, already in their tracker). capture/track adds the person or fund to
// the Investor tracker. Neither takes a MyGee use; reads are limited per day.
import { ApiError, audit, type Ctx, dbFail, type Row, track, usage } from "../http.ts";
import * as S from "../schemas.ts";
import { CaptureSchema, captureMessages, cleanCapture, cleanExplain, ExplainSchema, explainMessages } from "../../_shared/gee/capture.ts";
import { factsForPrompt } from "../../_shared/gee/vault.ts";
import { hostOf } from "../../_shared/gee/funder.ts";
import { runJson } from "../../_shared/gee/ai-workflows.ts";
import { allow, daily } from "../../_shared/rate-limit.ts";
import { domainCandidates } from "./investors.ts";
import { aiFailure, loadFacts, parse, SITE } from "./shared.ts";

const INVESTOR_COLS = "id,slug,name,investor_type,website,countries_focus,sectors_focus,stages_focus,ticket_display";
const like = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

async function matchInvestor(ctx: Ctx, firm: string | null, pageUrl: string): Promise<Row | null> {
  if (firm) {
    const { data, error } = await ctx.admin.from("investors").select(INVESTOR_COLS).ilike("name", like(firm)).eq("is_active", true).limit(2);
    dbFail(ctx, "capture.investor", error);
    if (data?.length === 1) return data[0];
  }
  const host = hostOf(pageUrl);
  if (host && !/linkedin\.com$|twitter\.com$|x\.com$|facebook\.com$|crunchbase\.com$/.test(host)) {
    const { data } = await ctx.admin.from("investors").select(INVESTOR_COLS).in("domain", domainCandidates(host)).eq("is_active", true).limit(2);
    if (data?.length === 1 && (!firm || String(data[0].name).toLowerCase().includes(firm.toLowerCase().split(" ")[0]))) return data[0];
  }
  return null;
}

async function recentRounds(ctx: Ctx, investorId: string) {
  const year = new Date().getUTCFullYear();
  const { data } = await ctx.admin.from("investor_stats").select("rounds,rounds_led").eq("investor_id", investorId).gte("year", year - 1);
  return (data ?? []).reduce((a: { rounds: number; led: number }, r: Row) => ({ rounds: a.rounds + (r.rounds ?? 0), led: a.led + (r.rounds_led ?? 0) }), { rounds: 0, led: 0 });
}

async function founderProfile(ctx: Ctx): Promise<Row | null> {
  const { data } = await ctx.admin.from("founder_profiles").select("id,sector,stage,country").eq("user_id", ctx.uid).maybeSingle();
  return data ?? null;
}

const has = (list: string[] | null | undefined, v: string | null | undefined) =>
  !!v && (list ?? []).some((x) => x.toLowerCase().includes(v.toLowerCase()) || v.toLowerCase().includes(x.toLowerCase()));

/** What did the founder circle? No MyGee use; 60 a day. */
export async function captureRead(ctx: Ctx) {
  const b = parse(S.CaptureReadBody, ctx.body);
  if (!(await allow(ctx.admin, daily("gee_capture", ctx.uid, 60)))) throw new ApiError(429, "rate_limited", "That's a lot of circling for one day. Try again tomorrow.");
  let run;
  try {
    run = await runJson(CaptureSchema, captureMessages({ text: b.text, page_url: b.page_url, page_title: b.page_title }), "gee-capture-v1", { maxTokens: 400, temperature: 0.1, timeoutMs: 15_000 });
  } catch (e) {
    await usage(ctx, { operation: "capture_read", status: "failed" });
    throw aiFailure(e);
  }
  await usage(ctx, { operation: "capture_read", units: 0, status: "ok", model: run.model, prompt_version: run.prompt_version, tokens_in_est: run.tokens_in_est, tokens_out_est: run.tokens_out_est, latency_ms: run.latency_ms });
  const c = cleanCapture(run.data, b.text, b.page_url, b.links);
  const inv = c.kind === "other" || c.kind === "opportunity" ? null : await matchInvestor(ctx, c.firm, b.page_url);
  const prof = await founderProfile(ctx);
  let inTracker = false;
  if (prof && (c.firm || c.person)) {
    let q = ctx.admin.from("crm_investor_entries").select("id", { count: "exact", head: true }).eq("founder_id", prof.id);
    q = c.person ? q.ilike("name", like(c.person.name)) : q.ilike("organization", like(inv?.name ?? c.firm!));
    const { count } = await q;
    inTracker = (count ?? 0) > 0;
  }
  const fit = inv && prof ? {
    sector: inv.sectors_focus?.length ? has(inv.sectors_focus, prof.sector) : null,
    stage: inv.stages_focus?.length ? has(inv.stages_focus, prof.stage) : null,
    country: inv.countries_focus?.length ? has(inv.countries_focus, prof.country) || has(inv.countries_focus, "africa") : null,
  } : null;
  await track(ctx, "gee_capture", { kind: c.kind, matched: !!inv });
  return {
    captured: c,
    investor: inv ? { ...inv, profile_url: `${SITE()}/market-intelligence/investor?slug=${encodeURIComponent(inv.slug)}`, ...(await recentRounds(ctx, inv.id)) } : null,
    fit, in_tracker: inTracker, can_track: !!prof && (c.kind === "person" || c.kind === "fund" || (c.kind === "company" && c.is_investor === true)),
  };
}

/** Adds what was circled to the Investor tracker (once). Free. */
export async function captureTrack(ctx: Ctx) {
  const b = parse(S.CaptureTrackBody, ctx.body);
  const prof = await founderProfile(ctx);
  if (!prof) throw new ApiError(409, "profile_required", "Finish your founder profile on VenturePrep first, then add investors to your tracker.");
  let org = b.firm ?? null;
  let website = b.website ?? null;
  if (b.investor_id) {
    const { data } = await ctx.admin.from("investors").select("id,name,website").eq("id", b.investor_id).eq("is_active", true).maybeSingle();
    if (data) { org = data.name; website = website ?? data.website ?? null; }
  }
  const name = b.person_name || org;
  if (!name) throw new ApiError(400, "invalid_request", "Circle a person or a fund to add.");
  let q = ctx.admin.from("crm_investor_entries").select("id").eq("founder_id", prof.id).ilike("name", like(name));
  if (org) q = q.ilike("organization", like(org));
  const { data: existing } = await q.limit(1);
  if (existing?.length) return { ok: true, id: existing[0].id, already: true };
  const host = hostOf(b.page_url ?? "") ?? "a web page";
  const contact = b.person_name ? { name: b.person_name, title: b.person_title ?? null, email: b.email ?? null, linkedin: b.linkedin_url ?? null } : null;
  const { data, error } = await ctx.admin.from("crm_investor_entries").insert({
    founder_id: prof.id, name, organization: org, stage_id: "lead", email: b.email ?? null, website,
    primary_contact: contact, notes: `Added with MyGee from ${host}.`, verification_status: "unverified",
  }).select("id").single();
  dbFail(ctx, "capture.track", error);
  await audit(ctx, "capture_track", "crm", data!.id, { host });
  await track(ctx, "gee_capture_tracked", { person: !!b.person_name, matched: !!b.investor_id });
  return { ok: true, id: data!.id, already: false };
}

/** Ask MyGee about this: selected text in plain words, and what it means for the founder. No MyGee use; 40 a day. */
export async function explain(ctx: Ctx) {
  const b = parse(S.ExplainBody, ctx.body);
  if (!(await allow(ctx.admin, daily("gee_explain", ctx.uid, 40)))) throw new ApiError(429, "rate_limited", "That's a lot of questions for one day. Try again tomorrow.");
  const facts = factsForPrompt(await loadFacts(ctx)).slice(0, 4000);
  let run;
  try {
    run = await runJson(ExplainSchema, explainMessages({ text: b.text, page_url: b.page_url, page_title: b.page_title, question: b.question, facts }), "gee-explain-v1", { maxTokens: 600, temperature: 0.2, timeoutMs: 20_000 });
  } catch (e) {
    await usage(ctx, { operation: "explain", status: "failed" });
    throw aiFailure(e);
  }
  await usage(ctx, { operation: "explain", units: 0, status: "ok", model: run.model, prompt_version: run.prompt_version, tokens_in_est: run.tokens_in_est, tokens_out_est: run.tokens_out_est, latency_ms: run.latency_ms });
  const out = cleanExplain(run.data, b.text, facts);
  await track(ctx, "gee_explain", { ok: !!out });
  if (!out) return { status: "unclear", message: "MyGee couldn't explain that part reliably. Select a little more of the text and try again." };
  return { status: "ready", ...out };
}
