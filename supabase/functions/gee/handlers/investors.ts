// ── gee handlers: investor outreach mode (every query scoped to ctx.uid) ─────
// On a fund's own website, MyGee shows what Investor Match knows about the fund
// (focus, cheque, deal team with source links), drafts a first email from the
// founder's Vault facts, and adds the fund to the founder's Investor tracker.
import { ApiError, audit, type Ctx, dbFail, Reply, type Row, track, usage, uuidParam } from "../http.ts";
import * as S from "../schemas.ts";
import { factsForPrompt } from "../../_shared/gee/vault.ts";
import { hostOf, isFormHost } from "../../_shared/gee/funder.ts";
import { OutreachSchema, outreachMessages, PROMPT_VERSIONS, runJson } from "../../_shared/gee/ai-workflows.ts";
import { allow, daily } from "../../_shared/rate-limit.ts";
import { coInvestors, type FundRecord, roundSize } from "../../_shared/gee/record.ts";
import { aiFailure, loadFacts, parse, refund, take } from "./shared.ts";

const LEVEL_ORDER = ["partner", "leader", "principal", "venture_partner", "associate", "analyst", "scout", "other"];
const INVESTOR_COLS = "id,slug,name,investor_type,description,website,countries_focus,sectors_focus,stages_focus,ticket_display,application_url,verification_status";

/** Shared hosting where many unrelated sites live under one parent domain. */
const SHARED = /(^|\.)(notion\.site|medium\.com|substack\.com|wixsite\.com|webflow\.io|github\.io|linktr\.ee|google\.com|carrd\.co|framer\.website|wordpress\.com|blogspot\.com|squarespace\.com|vercel\.app|netlify\.app|lovable\.app)$/;

/** "apply.fund.example.com" → itself, "fund.example.com", "example.com"; never a public suffix
    like "co.ke", and never the parent of shared hosting. */
export function domainCandidates(host: string): string[] {
  const h = host.toLowerCase().replace(/^www\./, "");
  const parts = h.split(".");
  const out = [h];
  if (!SHARED.test(h)) {
    for (let i = 1; i <= parts.length - 2; i++) out.push(parts.slice(i).join("."));
  }
  return [...new Set(out)].filter((d) => d.includes(".") && !/^(co|com|org|ac|or|ne|gov|edu)\.[a-z]{2}$/.test(d));
}

async function investorById(ctx: Ctx, id: string): Promise<Row> {
  const { data, error } = await ctx.admin.from("investors").select(INVESTOR_COLS).eq("id", uuidParam(id, "That investor")).eq("is_active", true).maybeSingle();
  dbFail(ctx, "investor.get", error);
  if (!data) throw new ApiError(404, "not_found", "That investor isn't in VenturePrep's records.");
  return data;
}

async function team(ctx: Ctx, investorId: string) {
  const { data } = await ctx.admin.from("investor_team").select("name,title,level,email,linkedin,evidence").eq("investor_id", investorId).limit(40);
  return (data ?? [])
    .sort((a: Row, b: Row) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level))
    .slice(0, 4)
    .map((p: Row) => ({ name: p.name, title: p.title, level: p.level, email: p.email ?? null, linkedin: p.linkedin ?? null, source: (p.evidence ?? [])[0]?.url ?? null }));
}

/** The fund's record in VenturePrep's rounds (same numbers as the web profile). Never fails the card. */
async function fundRecord(ctx: Ctx, investorId: string): Promise<FundRecord | null> {
  try {
    const [rel, rounds] = await Promise.all([
      ctx.admin.from("investor_relationships").select("rounds,led_other_joined,other_led_joined,last_on,investors!investor_relationships_other_id_fkey(slug,name,is_active)")
        .eq("investor_id", investorId).order("rounds", { ascending: false }).limit(12),
      ctx.admin.from("company_rounds").select("amount_usd").contains("investor_ids", [investorId]).not("amount_usd", "is", null).limit(1000),
    ]);
    if (rel.error || rounds.error) return null;
    // deno-lint-ignore no-explicit-any
    const rec = { co_investors: coInvestors((rel.data ?? []) as any), round_size: roundSize((rounds.data ?? []).map((r: Row) => r.amount_usd)) };
    return rec.co_investors.length || rec.round_size ? rec : null;
  } catch { return null; }
}

async function founderProfile(ctx: Ctx): Promise<Row | null> {
  const { data } = await ctx.admin.from("founder_profiles").select("id,sector,stage,country").eq("user_id", ctx.uid).maybeSingle();
  return data ?? null;
}

const has = (list: string[] | null | undefined, v: string | null | undefined) =>
  !!v && (list ?? []).some((x) => x.toLowerCase().includes(v.toLowerCase()) || v.toLowerCase().includes(x.toLowerCase()));

/** Is the page a fund in VenturePrep's records? Free; no AI. */
export async function investorAtPage(ctx: Ctx) {
  const b = parse(S.InvestorAtPageBody, ctx.body);
  const host = hostOf(b.page_url);
  if (!host || isFormHost(host)) return { investor: null };
  const { data, error } = await ctx.admin.from("investors").select(INVESTOR_COLS).in("domain", domainCandidates(host)).eq("is_active", true).limit(2);
  dbFail(ctx, "investor.at", error);
  // two funds on one domain: don't guess
  if (!data || data.length !== 1) return { investor: null };
  const inv = data[0];
  const prof = await founderProfile(ctx);
  let inTracker = false;
  if (prof) {
    const { count } = await ctx.admin.from("crm_investor_entries").select("id", { count: "exact", head: true }).eq("founder_id", prof.id).ilike("organization", inv.name);
    inTracker = (count ?? 0) > 0;
  }
  const fit = prof ? {
    sector: inv.sectors_focus?.length ? has(inv.sectors_focus, prof.sector) : null,
    stage: inv.stages_focus?.length ? has(inv.stages_focus, prof.stage) : null,
    country: inv.countries_focus?.length ? has(inv.countries_focus, prof.country) || has(inv.countries_focus, "africa") : null,
  } : null;
  return {
    investor: { ...inv, description: (inv.description ?? "").slice(0, 400), profile_url: `${(Deno.env.get("SITE_URL") ?? "https://ventureprepservices.com").replace(/\/+$/, "")}/market-intelligence/investor?slug=${encodeURIComponent(inv.slug)}` },
    team: await team(ctx, inv.id),
    record: await fundRecord(ctx, inv.id),
    fit, in_tracker: inTracker,
  };
}

/** A first email to this fund, from the founder's Vault facts. One MyGee use. */
export async function investorOutreach(ctx: Ctx) {
  const b = parse(S.OutreachBody, ctx.body);
  const inv = await investorById(ctx, b.investor_id);
  if (!(await allow(ctx.admin, daily("gee_outreach", ctx.uid, 30)))) throw new ApiError(429, "rate_limited", "That's a lot of investor emails for one day. Try again tomorrow.");
  const facts = await loadFacts(ctx);
  if (!facts.some((f) => !["company_name", "country", "sector", "stage"].includes(f.key))) {
    return new Reply(200, { status: "insufficient_information", message: "Your Vault doesn't say enough about your company yet. Add your pitch deck and MyGee can write this email." });
  }
  const notes = [
    `${inv.name} (${inv.investor_type})`, inv.description ? String(inv.description).slice(0, 600) : "",
    inv.sectors_focus?.length ? `Sectors: ${inv.sectors_focus.join(", ")}` : "", inv.stages_focus?.length ? `Stages: ${inv.stages_focus.join(", ")}` : "",
    inv.countries_focus?.length ? `Countries: ${inv.countries_focus.join(", ")}` : "", inv.ticket_display ? `Cheque: ${inv.ticket_display}` : "",
  ].filter(Boolean).join("\n");
  const passId = await take(ctx, "gee_answer");
  let run;
  try {
    run = await runJson(OutreachSchema, outreachMessages({ investor: notes, facts: factsForPrompt(facts), to: b.to ?? "", tone: b.tone }), PROMPT_VERSIONS.outreach, { maxTokens: 900, temperature: 0.4 });
  } catch (e) {
    await refund(ctx, "gee_answer", "ai_failed");
    await usage(ctx, { operation: "investor_outreach", status: "refunded", pass_id: passId });
    throw aiFailure(e);
  }
  await usage(ctx, { operation: "investor_outreach", units: 1, status: "ok", pass_id: passId, model: run.model, prompt_version: run.prompt_version, tokens_in_est: run.tokens_in_est, tokens_out_est: run.tokens_out_est, latency_ms: run.latency_ms });
  await audit(ctx, "investor_outreach", "investor", inv.id);
  await track(ctx, "gee_outreach_drafted", {});
  return { status: "ready", investor_id: inv.id, subject: run.data.subject, body: run.data.body, missing: run.data.missing, requires_founder_review: true };
}

/** Adds the fund to the founder's Investor tracker (once). Free. */
export async function investorTrack(ctx: Ctx) {
  const b = parse(S.InvestorTrackBody, ctx.body);
  const inv = await investorById(ctx, b.investor_id);
  const prof = await founderProfile(ctx);
  if (!prof) throw new ApiError(409, "profile_required", "Finish your founder profile on VenturePrep first, then add investors to your tracker.");
  const { data: existing } = await ctx.admin.from("crm_investor_entries").select("id").eq("founder_id", prof.id).ilike("organization", inv.name).limit(1);
  if (existing?.length) return { ok: true, id: existing[0].id, already: true };
  const { data, error } = await ctx.admin.from("crm_investor_entries").insert({
    founder_id: prof.id, name: b.contact || inv.name, organization: inv.name, stage_id: "lead",
    email: b.email ?? null, website: inv.website ?? null, notes: "Added from MyGee on the fund's website.",
    verification_status: inv.verification_status === "verified" ? "verified" : "unverified",
  }).select("id").single();
  dbFail(ctx, "investor.track", error);
  await audit(ctx, "investor_track", "investor", inv.id);
  return { ok: true, id: data!.id, already: false };
}
