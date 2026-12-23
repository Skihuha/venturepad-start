// ── Advisor panel: the advisor's own dashboard, built from their real jobs ────
// Used by the advisor-panel Edge Function. Pure functions so they can be tested.

export interface PanelJob {
  id: string;
  advisor_id: string | null;
  status: string | null;
  payment_status?: string | null;
  service_type?: string | null;
  description?: string | null;
  price_usd?: number | null;
  turnaround_tier?: string | null;
  deadline?: string | null;
  created_at?: string | null;
  revision_count?: number | null;
  unread_messages?: number;
  deliverables_count?: number;
}

export const NEW_STATUSES = ["pending", "review_pending", "review_accepted"];
export const ACTIVE_STATUSES = ["accepted", "in_progress", "revision_requested"];
export const DONE_STATUSES = ["delivered", "completed"];
export const ALLOWED_STATUSES = [
  "review_pending", "review_accepted", "accepted", "declined", "in_progress", "delivered", "completed", "revision_requested", "cancelled",
];
export const AVAILABILITY = ["available", "busy", "on_leave", "accepting_express_only"];
const PAID = ["held", "released", "transferred"];
const DAY = 86_400_000;

const daysUntil = (deadline: string | null | undefined, now: number) =>
  deadline ? Math.floor((new Date(deadline).getTime() - now) / DAY) : null;

export function jobBadges(j: PanelJob, now: number): string[] {
  const badges: string[] = [];
  if ((j.price_usd ?? 0) >= 400) badges.push("High Value");
  if (j.turnaround_tier === "express") badges.push("Express");
  else if (j.turnaround_tier === "fast") badges.push("Fast Track");
  const d = daysUntil(j.deadline, now);
  if (d !== null && d <= 2) badges.push("Urgent");
  return badges;
}

function serialize(j: PanelJob, now: number) {
  return {
    id: j.id,
    service_type: j.service_type || "Review",
    description: j.description || "",
    status: j.status,
    payment_status: j.payment_status ?? null,
    price_usd: j.price_usd ?? 0,
    turnaround_tier: j.turnaround_tier || "standard",
    deadline: j.deadline ?? null,
    created_at: j.created_at ?? null,
    badges: jobBadges(j, now),
    revision_count: j.revision_count ?? 0,
    unread_messages: j.unread_messages ?? 0,
    deliverables_count: j.deliverables_count ?? 0,
    days_until_deadline: daysUntil(j.deadline, now),
    unassigned: !j.advisor_id,
  };
}

// deno-lint-ignore no-explicit-any
export function buildPanel(advisor: Record<string, any> | null, jobs: PanelJob[], now = Date.now()) {
  if (!advisor) {
    return {
      // The page reads advisor.* fields, so an empty profile rather than null.
      advisor: { id: "", full_name: "", bio: "", expertise: [], availability_status: "available", avg_rating: null, has_profile: false },
      today_focus: { high_value_count: 0, urgent_count: 0, pending_new: 0, overdue_count: 0 },
      job_counts: { new: 0, active: 0, delivered: 0 },
      jobs: { new: [], active: [], delivered: [], deals_of_month: [] },
      performance: { response_rate: null, delivery_rate: null, total_completed: 0, overdue_count: 0 },
      earnings: { total_earned: 0, pending_payout: 0, projected: 0 },
      workload: { active_count: 0, can_take_more: true, capacity_pct: 0, max_active_jobs: 5 },
      reputation: { total_completed: 0, badges: [], avg_rating: null, repeat_client_rate: null },
      suggestions: [{ type: "tip", text: "You don't have an advisor profile yet. Apply as an advisor to get one." }],
    };
  }
  const byStatus = (list: string[]) => jobs.filter((j) => list.includes(j.status ?? ""));
  const fresh = byStatus(NEW_STATUSES);
  const active = byStatus(ACTIVE_STATUSES);
  const done = byStatus(DONE_STATUSES);
  // Rates are only shown once there is something to measure.
  const mine = jobs.filter((j) => j.advisor_id);
  const answered = mine.filter((j) => !["pending", "review_pending"].includes(j.status ?? ""));
  const responseRate = mine.length ? Math.round((answered.length / mine.length) * 100) : null;
  const deliveryBase = done.length + active.length;
  const deliveryRate = deliveryBase ? Math.round((done.length / deliveryBase) * 100) : null;
  // Money: only jobs a founder has actually paid for.
  const paid = (j: PanelJob) => PAID.includes(j.payment_status ?? "");
  const earned = done.filter(paid).reduce((s, j) => s + (j.price_usd ?? 0), 0);
  const owed = active.filter(paid).reduce((s, j) => s + (j.price_usd ?? 0), 0);
  const overdue = active.filter((j) => j.deadline && new Date(j.deadline).getTime() < now);
  const urgentNew = fresh.filter((j) => { const d = daysUntil(j.deadline, now); return d !== null && d <= 3; });
  const highValueNew = fresh.filter((j) => (j.price_usd ?? 0) >= 400);
  const maxActive = advisor.max_active_jobs || 5;

  const suggestions: { type: string; text: string }[] = [];
  if (responseRate !== null && responseRate < 80) {
    suggestions.push({ type: "warning", text: `You've answered ${responseRate}% of requests. Accept or decline new ones quickly.` });
  }
  if (overdue.length) {
    suggestions.push({ type: "warning", text: `${overdue.length} job${overdue.length === 1 ? " is" : "s are"} past the deadline. Message the founder with a new date.` });
  }
  if (!fresh.length && !active.length) {
    suggestions.push({ type: "tip", text: "No requests right now. A clear bio, packages and a photo help founders choose you." });
  }
  if (!advisor.avatar_url) suggestions.push({ type: "tip", text: "Add a profile photo so founders can see who they're working with." });

  const badges: { name: string; icon: string; color: string }[] = [];
  if (mine.length >= 5 && (responseRate ?? 0) >= 90) badges.push({ name: "Quick to respond", icon: "zap", color: "green" });
  if (done.length >= 10) badges.push({ name: "Seasoned advisor", icon: "award", color: "purple" });
  if (done.length >= 3 && overdue.length === 0) badges.push({ name: "Nothing overdue", icon: "shield", color: "teal" });

  const extra = (advisor.extra_data && typeof advisor.extra_data === "object") ? advisor.extra_data : {};
  const deals = [...fresh, ...active].sort((a, b) => (b.price_usd ?? 0) - (a.price_usd ?? 0)).slice(0, 5);
  const round2 = (n: number) => Math.round(n * 100) / 100;
  return {
    advisor: {
      id: advisor.id,
      full_name: advisor.full_name || "Advisor",
      bio: advisor.bio || "",
      expertise: advisor.expertise || [],
      availability_status: advisor.availability_status || "available",
      avg_rating: advisor.avg_rating > 0 ? advisor.avg_rating : null,
      jobs_completed: advisor.jobs_completed || 0,
      avatar_url: advisor.avatar_url || "",
      linkedin_url: advisor.linkedin_url || "",
      portfolio_url: advisor.portfolio_url || "",
      calendar_link: advisor.calendar_link || "",
      years_experience: advisor.years_experience || 0,
      sector_focus: advisor.sector_focus || [],
      stage_focus: advisor.stage_focus || [],
      geography: advisor.geography || [],
      key_win: advisor.key_win || "",
      advising_style: advisor.advising_style || "",
      notable_alumni: advisor.notable_alumni || [],
      min_founder_score: advisor.min_founder_score || 0,
      packages: advisor.packages || [],
      pricing: advisor.pricing || null,
      vetting_sweet_spot: advisor.vetting_sweet_spot || "",
      vetting_experience: advisor.vetting_experience || "",
      vetting_milestone: advisor.vetting_milestone || "",
      vetting_philosophy: advisor.vetting_philosophy || "",
      extra_data: extra,
      video_intro_url: extra.video_intro_url || "",
      hidden: advisor.availability_status === "hidden",
      has_profile: true,
    },
    today_focus: {
      high_value_count: highValueNew.length,
      urgent_count: urgentNew.length,
      pending_new: fresh.length,
      overdue_count: overdue.length,
    },
    job_counts: { new: fresh.length, active: active.length, delivered: done.length },
    jobs: {
      new: fresh.map((j) => serialize(j, now)),
      active: active.map((j) => serialize(j, now)),
      delivered: done.map((j) => serialize(j, now)),
      deals_of_month: deals.map((j) => serialize(j, now)),
    },
    performance: {
      response_rate: responseRate,
      delivery_rate: deliveryRate,
      total_completed: done.length,
      overdue_count: overdue.length,
    },
    earnings: {
      total_earned: round2(earned),
      pending_payout: round2(owed),
      projected: round2(earned + owed),
    },
    workload: {
      active_count: active.length,
      can_take_more: active.length < maxActive,
      capacity_pct: Math.min(Math.round((active.length / maxActive) * 100), 100),
      max_active_jobs: maxActive,
    },
    reputation: {
      total_completed: done.length,
      badges,
      avg_rating: advisor.avg_rating > 0 ? advisor.avg_rating : null,
      repeat_client_rate: null,
    },
    suggestions,
  };
}

export type StatusDecision = { ok: true; assign: boolean } | { ok: false; status: number; error: string };

/**
 * Who may move a job to a new status (same rules as the old Python API, except that
 * declining an unassigned job is not allowed: it would hide it from every advisor).
 */
export function canChangeStatus(
  job: { advisor_id: string | null; founder_id: string | null; user_id?: string | null; status: string | null; payment_status?: string | null },
  newStatus: string,
  who: { userId: string; founderIds: string[]; advisorId: string | null; isAdmin?: boolean },
): StatusDecision {
  if (!ALLOWED_STATUSES.includes(newStatus)) return { ok: false, status: 400, error: "That status isn't allowed." };
  const isFounder = (job.founder_id !== null && who.founderIds.includes(job.founder_id)) || (job.user_id ?? null) === who.userId;
  const isAssigned = !!who.advisorId && job.advisor_id === who.advisorId;
  const isClaiming = !!who.advisorId && !job.advisor_id && job.status === "pending" && ["accepted", "review_accepted"].includes(newStatus);
  if (!(isFounder || isAssigned || isClaiming || who.isAdmin)) return { ok: false, status: 403, error: "You can't change this job." };
  // Withdrawing is the founder's, and only while nobody has said yes and nothing is paid.
  if (newStatus === "cancelled") {
    if (!isFounder && !who.isAdmin) return { ok: false, status: 403, error: "Only the founder can withdraw a request." };
    if (!["pending", "review_pending"].includes(job.status ?? "") || PAID.includes(job.payment_status ?? "")) {
      return { ok: false, status: 409, error: "The advisor has already accepted. Message them in the workspace." };
    }
  }
  // A founder can't accept a job on the advisor's behalf, or mark their own job delivered.
  if (isFounder && !isAssigned && !who.isAdmin && ["accepted", "review_accepted", "declined", "delivered", "in_progress"].includes(newStatus)) {
    return { ok: false, status: 403, error: "Only the advisor can do that." };
  }
  return { ok: true, assign: isClaiming };
}

export function statusNotice(newStatus: string, advisorName: string, service: string): { title: string; message: string } | null {
  const s = service || "your request";
  switch (newStatus) {
    case "accepted":
    case "review_accepted":
      return { title: `${advisorName} accepted your request`, message: `Open your requests to start "${s}".` };
    case "declined":
      return { title: `${advisorName} can't take your request`, message: `"${s}" was declined. You can ask another advisor.` };
    case "in_progress":
      return { title: `${advisorName} started work`, message: `Work on "${s}" has started.` };
    case "delivered":
      return { title: `${advisorName} delivered your work`, message: `"${s}" is ready. Review it and accept or ask for changes.` };
    default:
      return null;
  }
}
