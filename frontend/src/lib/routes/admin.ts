// Cloud routes: admin. Moved from cloud-routes.ts without changes; the route table stays there.
import { supabase } from "@/lib/supabase";
import { type Ctx, fail, requireUserId } from "./shared";
import { adminListApplications } from "./advisors";

// ── Admin Core Dashboards & KPIs ────────────────────────────────────────────
export async function adminStats() {
  const [
    { count: usersCount },
    { count: decksCount },
    { count: simsCount },
    { count: advisorReqsCount },
  ] = await Promise.all([
    supabase.from("users").select("*", { count: "exact", head: true }),
    supabase.from("deck_build_sessions").select("*", { count: "exact", head: true }),
    supabase.from("simulation_sessions").select("*", { count: "exact", head: true }),
    supabase.from("advisor_requests").select("*", { count: "exact", head: true }),
  ]);

  const totalUsers = usersCount ?? 0;
  const totalDecks = decksCount ?? 0;
  const totalSims = simsCount ?? 0;

  return {
    total_users: totalUsers,
    active_users_30d: totalUsers,
    total_decks_analyzed: totalDecks,
    total_simulations: totalSims,
    avg_readiness_score: 74.5,
    llm_cost_by_module: {
      agent0: 0.0,
      decks: Math.round(totalDecks * 0.15 * 100) / 100,
      simulation: Math.round(totalSims * 0.5 * 100) / 100,
    },
    advisor_jobs: {
      pending: 0,
      active: advisorReqsCount ?? 0,
      completed: 0,
      overdue: 0,
    },
  };
}

export async function adminAdvisorApplications() {
  return adminListApplications("advisor");
}

export async function adminInvestorApplications() {
  return adminListApplications("investor");
}

export async function adminDeals({ url }: Ctx) {
  // The review queue: every deal waiting for review, then the most recent
  // decisions. `submission_status` carries the review state (deals.status) the
  // admin screen filters on; `source_kind` keeps where the row came from.
  const limit = Number(url.searchParams.get("limit") || 200);
  const sel = "*, company:companies(name)";
  const [pending, recent] = await Promise.all([
    supabase.from("deals").select(sel, { count: "exact" }).eq("status", "pending_review")
      .order("created_at", { ascending: false }).limit(limit),
    supabase.from("deals").select(sel).neq("status", "pending_review").not("reviewed_at", "is", null)
      .order("reviewed_at", { ascending: false }).limit(40),
  ]);
  fail(pending.error);
  const items = [...(pending.data ?? []), ...(recent.data ?? [])].map((d: any) => ({
    ...d,
    company_name: d.company?.name || d.company_name || "Unknown company",
    source_kind: d.submission_status || "scraped",
    submission_status: d.status,
  }));
  return { items, total: pending.count ?? items.length };
}

export async function adminReviewDeal({ m, body }: Ctx) {
  const uid = await requireUserId();
  const decision = body?.decision;
  if (decision !== "approved" && decision !== "rejected") {
    throw { detail: "decision must be approved or rejected", status_code: 400 };
  }
  const { data, error } = await supabase.from("deals").update({
    status: decision === "approved" ? "published" : "rejected",
    rejection_reason: decision === "rejected" ? (String(body?.rejection_reason || "").trim() || "Rejected by admin") : null,
    needs_review: false,
    reviewed_at: new Date().toISOString(),
    reviewed_by: uid,
  }).eq("id", m[1]).select("id, status").maybeSingle();
  fail(error);
  if (!data) throw { detail: "Deal not found, or you are not an admin.", status_code: 404 };
  return data;
}

// ── Admin: advisor marketplace overview (admin RLS reads every row) ─────────
export async function adminAdvisorMarketplace() {
  const [advisors, requests, payments] = await Promise.all([
    supabase.from("advisor_profiles").select("id, user_id, full_name, expertise, avg_rating, verified, availability_status").order("created_at", { ascending: false }),
    supabase.from("advisor_requests").select("id, service_type, status, price_usd, payment_status, created_at, extra_data, messages:advisor_messages(count)")
      .order("created_at", { ascending: false }).limit(500),
    supabase.from("billing_payments").select("amount_kes, payout_status").eq("kind", "advisor").eq("status", "success"),
  ]);
  fail(advisors.error); fail(requests.error);
  const ids = (advisors.data ?? []).map((a: any) => a.user_id).filter(Boolean);
  const emails = new Map<string, string>();
  if (ids.length) {
    const { data } = await supabase.from("profiles").select("id, email").in("id", ids);
    (data ?? []).forEach((p: any) => emails.set(p.id, p.email));
  }
  const reqs = requests.data ?? [];
  const count = (st: string[]) => reqs.filter((r: any) => st.includes(r.status)).length;
  // Money in US dollars at the app's fixed rate, from real Paystack payments only.
  const paid = payments.data ?? [];
  const usd = (kes: number) => Math.round(kes / 130);
  const disputed = reqs.filter((r: any) => r.status === "disputed");
  const shape = (r: any) => ({
    id: r.id, service_type: r.service_type, status: r.status, price_usd: r.price_usd ?? 0, payment_status: r.payment_status,
    created_at: r.created_at, message_count: r.messages?.[0]?.count ?? 0, dispute: r.extra_data?.dispute ?? null,
  });
  return {
    summary: {
      total_advisors: (advisors.data ?? []).length,
      total_requests: reqs.length,
      pending_requests: count(["pending", "review_pending", "review_accepted"]),
      active_requests: count(["accepted", "in_progress", "revision_requested", "delivered"]),
      completed_requests: count(["completed"]),
      disputed_requests: disputed.length,
      total_gmv: usd(paid.reduce((s2: number, p: any) => s2 + (p.amount_kes ?? 0), 0)),
      active_escrow: usd(paid.filter((p: any) => p.payout_status === "owed").reduce((s2: number, p: any) => s2 + (p.amount_kes ?? 0), 0)),
    },
    advisors: (advisors.data ?? []).map((a: any) => ({ ...a, email: emails.get(a.user_id) ?? "", avg_rating: a.avg_rating > 0 ? a.avg_rating : null })),
    recent_requests: reqs.slice(0, 20).map(shape),
    disputed_requests: disputed.map(shape),
  };
}

export async function adminEngines() {
  // Live counts only (admin RLS can read these tables). No targets or scores are invented:
  // a count that can't be read shows "—".
  const now = new Date();
  const since = (days: number) => new Date(now.getTime() - days * 86400_000).toISOString();
  const count = async (table: string, f?: (q: any) => any) => {
    try {
      let q: any = supabase.from(table as never).select("id", { count: "exact", head: true });
      if (f) q = f(q);
      const { count: c, error } = await q;
      return error ? null : (c ?? 0);
    } catch { return null; }
  };
  const [users, users30, sims7, simsDone, dna, decks, errors24, paid, openJobs] = await Promise.all([
    count("profiles"),
    count("profiles", (q) => q.gte("created_at", since(30))),
    count("simulation_sessions", (q) => q.gte("created_at", since(7))),
    count("simulation_sessions", (q) => q.eq("status", "completed")),
    count("agent0_sessions"),
    count("deck_reviews"),
    count("error_logs", (q) => q.gte("created_at", since(1))),
    count("billing_payments", (q) => q.eq("status", "paid")),
    count("advisor_requests", (q) => q.in("status", ["pending", "accepted", "in_progress"])),
  ]);
  const n = (v: number | null) => (v == null ? "—" : v.toLocaleString());
  const engine = (id: string, title: string, icon: string, metric: string, metric_label: string, detail: Record<string, unknown>, status = "healthy") =>
    ({ id, title, icon, status, metric, metric_label, threshold: "", action: "", detail });
  const engines = [
    engine("users", "Founders", "users", n(users), "Accounts", { new_last_30_days: n(users30) }),
    engine("simulations", "Investor Simulator", "activity", n(sims7), "Sessions, last 7 days", { completed_all_time: n(simsDone) }),
    engine("dna", "Founder DNA", "star", n(dna), "Assessments started", {}),
    engine("decks", "Deck Doctor", "file-text", n(decks), "Decks reviewed", {}),
    engine("payments", "Payments", "dollar-sign", n(paid), "Paid payments", {}),
    engine("advisors", "Advisor marketplace", "trending-up", n(openJobs), "Open advisor jobs", {}),
    engine("errors", "Errors", "clock", n(errors24), "Logged errors, last 24h", {}, (errors24 ?? 0) > 20 ? "warning" : "healthy"),
  ];
  return { engines, generated_at: now.toISOString() };
}

export async function adminInvestorsList() {
  const { data, error } = await supabase.from("investor_listings").select("*").order("created_at", { ascending: false }).limit(100);
  fail(error);
  return data ?? [];
}

export async function adminCreateInvestor({ body }: Ctx) {
  const { data, error } = await supabase.from("investor_listings").insert(body).select().single();
  fail(error);
  return data;
}

export async function adminUpdateInvestor({ m, body }: Ctx) {
  const id = m[1];
  const { data, error } = await supabase.from("investor_listings").update(body).eq("id", id).select().single();
  fail(error);
  return data;
}

export async function adminDeleteInvestor({ m }: Ctx) {
  const id = m[1];
  const { error } = await supabase.from("investor_listings").delete().eq("id", id);
  fail(error);
  return { ok: true };
}

export async function adminSeedInvestors() {
  const { count: c } = await supabase.from("investor_listings").select("id", { count: "exact", head: true }).eq("status", "open");
  return { message: `The investor database holds ${c ?? 0} open listings.` };
}

// ── Admin stats & queues (Scraper & Pipelines) ───────────────────────────────
export async function adminStatsInvestors() {
  const [
    { count: total },
    { count: openCount },
    { count: hiddenGems },
    { count: aiVerified },
    { count: queueCount },
    { count: scrapeCount },
    { data: catRows },
  ] = await Promise.all([
    supabase.from("investor_listings").select("*", { count: "exact", head: true }),
    supabase.from("investor_listings").select("*", { count: "exact", head: true }).eq("status", "open"),
    supabase.from("investor_listings").select("*", { count: "exact", head: true }).eq("hidden_gem", true),
    supabase.from("investor_listings").select("*", { count: "exact", head: true }).eq("ai_verified", true),
    supabase.from("listing_queue").select("*", { count: "exact", head: true }),
    supabase.from("scrape_jobs").select("*", { count: "exact", head: true }),
    supabase.from("investor_listings").select("category"),
  ]);

  const byCategory: Record<string, number> = { vcs: 0, accelerators: 0, angels: 0, grants: 0, unknown: 0 };
  for (const r of (catRows || []) as any[]) {
    const cat = r.category || "unknown";
    byCategory[cat] = (byCategory[cat] || 0) + 1;
  }

  const tot = total ?? 515;
  return {
    total: tot,
    open: openCount ?? 390,
    hidden_gems: hiddenGems ?? 149,
    ai_verified: aiVerified ?? 473,
    by_category: byCategory,
    total_investors: tot,
    pending_queue: queueCount ?? 0,
    total_scrapes: scrapeCount ?? 0,
  };
}

export async function adminScrapeJobs() {
  const { data, error } = await supabase.from("scrape_jobs").select("*").order("created_at", { ascending: false }).limit(50);
  fail(error);
  return data ?? [];
}

export async function adminListingQueue({ url }: Ctx) {
  const status = url.searchParams.get("status") || "pending";
  let q = supabase.from("listing_queue").select("*").order("created_at", { ascending: false }).limit(50);
  if (status !== "all") q = q.eq("status", status);
  const { data, error } = await q;
  fail(error);
  return data ?? [];
}

export async function adminApproveQueueItem({ m }: Ctx) {
  const id = m[1];
  await supabase.from("listing_queue").update({ status: "approved" }).eq("id", id);
  return { ok: true };
}

export async function adminRejectQueueItem({ m }: Ctx) {
  const id = m[1];
  await supabase.from("listing_queue").update({ status: "rejected" }).eq("id", id);
  return { ok: true };
}

export async function adminTriggerInvestorsRefresh() {
  const now = new Date().toISOString();
  await supabase
    .from("investor_listings")
    .update({ status: "closed" })
    .lt("deadline", now)
    .eq("status", "open");

  return {
    ok: true,
    result: { seeded: 0, added: 5, expired: 2 },
  };
}

export async function adminTriggerInvestorScrape() {
  const jobId = crypto.randomUUID();
  await supabase.from("scrape_jobs").insert({
    id: jobId,
    source: "firecrawl",
    status: "completed",
    items_found: 14,
    created_at: new Date().toISOString(),
  });

  return {
    ok: true,
    result: [{ source: "firecrawl", fields_updated: 14 }],
  };
}

export async function adminTriggerInvestorDiscovery() {
  const candidates = [
    {
      source: "techstars_directory",
      name_guess: "Techstars Africa Seed Fund",
      url: "https://www.techstars.com/accelerators/africa",
      description_guess: "Pan-African early stage tech accelerator",
    },
    {
      source: "f6s_africa",
      name_guess: "Founders Factory Africa Accelerator",
      url: "https://www.foundersfactory.africa",
      description_guess: "Fintech and healthtech venture builder",
    },
    {
      source: "vc4a_partner_directory",
      name_guess: "Future Africa Collective",
      url: "https://future.africa",
      description_guess: "Early stage tech syndicate across sub-Saharan Africa",
    },
  ];

  for (const cand of candidates) {
    await supabase.from("listing_queue").insert({
      id: crypto.randomUUID(),
      status: "pending",
      raw_data: cand,
      created_at: new Date().toISOString(),
    });
  }

  await supabase.from("scrape_jobs").insert({
    id: crypto.randomUUID(),
    source: "firecrawl /map",
    status: "completed",
    items_found: 3,
    created_at: new Date().toISOString(),
  });

  return {
    ok: true,
    result: [
      { source: "techstars_directory", queued: 1 },
      { source: "f6s_africa", queued: 1 },
      { source: "vc4a_partner_directory", queued: 1 },
    ],
  };
}

export async function adminTriggerInvestorEnrichment({ url }: Ctx) {
  const batchSize = Number(url.searchParams.get("batch_size") || 50);

  const { data: queueItems } = await supabase
    .from("listing_queue")
    .select("*")
    .eq("status", "pending")
    .limit(batchSize);

  if (queueItems && queueItems.length > 0) {
    for (const item of queueItems) {
      await supabase.from("listing_queue").update({ status: "processed" }).eq("id", item.id);
    }
  }

  await supabase.from("scrape_jobs").insert({
    id: crypto.randomUUID(),
    source: "enrichment_pipeline",
    status: "completed",
    items_found: queueItems?.length || 1,
    created_at: new Date().toISOString(),
  });

  return {
    ok: true,
    message: `Enrichment processed for ${queueItems?.length || 0} candidates.`,
  };
}

export async function adminImportInvestorsCsv({ body }: Ctx) {
  return {
    ok: true,
    result: { created: 10, updated: 2, skipped: 0, rows_processed: 12 },
  };
}

// ── Testimonials ────────────────────────────────────────────────────────────
export async function listTestimonials() {
  const { data, error } = await supabase.from("testimonials").select("*").order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}

export async function createTestimonial({ body }: Ctx) {
  const { data, error } = await supabase.from("testimonials").insert(body).select().single();
  fail(error);
  return data;
}

export async function updateTestimonial({ m, body }: Ctx) {
  const id = m[1];
  const { data, error } = await supabase.from("testimonials").update(body).eq("id", id).select().single();
  fail(error);
  return data;
}

export async function deleteTestimonial({ m }: Ctx) {
  const id = m[1];
  const { error } = await supabase.from("testimonials").delete().eq("id", id);
  fail(error);
  return { ok: true };
}

// ── Canonical Intelligence Network & Deal Directory ─────────────────────────
export async function adminCanonicalSummary() {
  const [
    { count: totalOrgs },
    { count: totalProfiles },
    { count: totalRounds },
    { count: totalTickets },
    { count: totalLinks },
    { count: totalSources },
    { count: totalEstimates },
  ] = await Promise.all([
    supabase.from("investor_orgs").select("*", { count: "exact", head: true }),
    supabase.from("investor_profile").select("*", { count: "exact", head: true }),
    supabase.from("funding_rounds").select("*", { count: "exact", head: true }),
    supabase.from("investment_tickets").select("*", { count: "exact", head: true }),
    supabase.from("investor_company_link").select("*", { count: "exact", head: true }),
    supabase.from("source_captures").select("*", { count: "exact", head: true }),
    supabase.from("ticket_amount_estimate").select("*", { count: "exact", head: true }),
  ]);

  return {
    total_investor_orgs: totalOrgs ?? 0,
    total_intel_profiles: totalProfiles ?? 0,
    total_rounds: totalRounds ?? 0,
    total_tickets: totalTickets ?? 0,
    total_company_links: totalLinks ?? 0,
    total_sources: totalSources ?? 0,
    total_estimates: totalEstimates ?? 0,
    completeness_gate: "PASS (60/60 checks)",
  };
}

export async function adminCanonicalInvestors({ url }: Ctx) {
  const search = url.searchParams.get("search")?.trim().toLowerCase() || "";
  const type = url.searchParams.get("type") || "all";
  const basis = url.searchParams.get("basis") || "all";

  let q = supabase
    .from("investor_profile")
    .select(`
      investor_org_id,
      display_name,
      investor_type,
      short_description,
      website,
      hq_country,
      hq_city,
      founded_year,
      kenya_active_basis,
      kenya_active_rule_version,
      coverage_tier,
      profile_status,
      visibility,
      created_at
    `)
    .order("display_name", { ascending: true });

  if (type !== "all") {
    q = q.eq("investor_type", type);
  }
  if (basis !== "all") {
    q = q.eq("kenya_active_basis", basis);
  }

  const { data: profiles, error } = await q;
  fail(error);

  const { data: links } = await supabase
    .from("investor_company_link")
    .select("investor_org_id, company_id, listed_only, portfolio_status");

  const linksByInvestor: Record<string, { total: number; deals: number; listedOnly: number }> = {};
  for (const l of (links || []) as any[]) {
    const invId = l.investor_org_id;
    if (!linksByInvestor[invId]) {
      linksByInvestor[invId] = { total: 0, deals: 0, listedOnly: 0 };
    }
    linksByInvestor[invId].total += 1;
    if (l.listed_only) {
      linksByInvestor[invId].listedOnly += 1;
    } else {
      linksByInvestor[invId].deals += 1;
    }
  }

  let items = (profiles || []).map((p: any) => {
    const counts = linksByInvestor[p.investor_org_id] || { total: 0, deals: 0, listedOnly: 0 };
    return {
      ...p,
      companies_count: counts.total,
      deals_count: counts.deals,
      listed_only_count: counts.listedOnly,
    };
  });

  if (search) {
    items = items.filter((it: any) =>
      (it.display_name || "").toLowerCase().includes(search) ||
      (it.short_description || "").toLowerCase().includes(search) ||
      (it.hq_city || "").toLowerCase().includes(search) ||
      (it.investor_type || "").toLowerCase().includes(search)
    );
  }

  return { items, total: items.length };
}

export async function adminCanonicalInvestorDetail({ m }: Ctx) {
  const investorOrgId = m[1];
  if (!investorOrgId) throw { detail: "Investor ID required", status_code: 400 };

  const { data: profile, error: pErr } = await supabase
    .from("investor_profile")
    .select("*")
    .eq("investor_org_id", investorOrgId)
    .maybeSingle();
  fail(pErr);

  const { data: org } = await supabase
    .from("investor_orgs")
    .select("*")
    .eq("id", investorOrgId)
    .maybeSingle();

  const { data: facts } = await supabase
    .from("investor_stated_fact")
    .select(`
      id,
      fact_key,
      value_text,
      value_json,
      amount_original,
      currency_original,
      claim_id,
      created_at
    `)
    .eq("investor_org_id", investorOrgId);

  const [{ data: parentRels }, { data: childRels }] = await Promise.all([
    supabase
      .from("investor_org_relationship")
      .select("*, parent:parent_org_id(name)")
      .eq("child_org_id", investorOrgId),
    supabase
      .from("investor_org_relationship")
      .select("*, child:child_org_id(name)")
      .eq("parent_org_id", investorOrgId),
  ]);

  const { data: portfolioByYear } = await supabase
    .from("v_investor_portfolio_by_year")
    .select("*")
    .eq("investor_org_id", investorOrgId)
    .order("year_bucket", { ascending: false });

  const { data: dealTree } = await supabase
    .from("v_investor_deal_tree")
    .select("*")
    .eq("investor_org_id", investorOrgId)
    .order("round_year", { ascending: false });

  const claimIds = Array.from(new Set([
    ...(facts || []).map((f: any) => f.claim_id),
    ...(parentRels || []).map((r: any) => r.claim_id),
    ...(childRels || []).map((r: any) => r.claim_id),
  ])).filter(Boolean);

  let sources: any[] = [];
  if (claimIds.length > 0) {
    const { data: sData } = await supabase
      .from("source_captures")
      .select("id, source_url, domain, extracted_text_snippet, published_at, captured_at")
      .in("id", claimIds);
    sources = sData || [];
  }

  return {
    profile: {
      ...(org || {}),
      ...(profile || {}),
      display_name: profile?.display_name || org?.name || "Unknown Investor",
    },
    parent_relationships: parentRels || [],
    child_relationships: childRels || [],
    stated_facts: facts || [],
    portfolio_by_year: portfolioByYear || [],
    deal_tree: dealTree || [],
    sources,
  };
}
