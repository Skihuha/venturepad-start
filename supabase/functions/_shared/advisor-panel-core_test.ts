import { assertEquals } from "jsr:@std/assert@1";
import { buildPanel, canChangeStatus, jobBadges, statusNotice } from "./advisor-panel-core.ts";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const advisor = { id: "adv1", full_name: "A. Advisor", max_active_jobs: 2, avg_rating: 0, avatar_url: "" };

Deno.test("panel counts only paid jobs as earnings and groups by status", () => {
  const p = buildPanel(advisor, [
    { id: "1", advisor_id: "adv1", status: "pending", price_usd: 500, deadline: "2026-12-11T12:00:00Z" },
    { id: "2", advisor_id: "adv1", status: "in_progress", price_usd: 100, payment_status: "held", deadline: "2026-12-01T00:00:00Z" },
    { id: "3", advisor_id: "adv1", status: "completed", price_usd: 200, payment_status: "transferred" },
    { id: "4", advisor_id: "adv1", status: "delivered", price_usd: 300, payment_status: "pending" },
    { id: "5", advisor_id: null, status: "pending", price_usd: 50 },
  ], NOW);
  assertEquals(p.job_counts, { new: 2, active: 1, delivered: 2 });
  assertEquals(p.earnings, { total_earned: 200, pending_payout: 100, projected: 300 });
  assertEquals(p.today_focus, { high_value_count: 1, urgent_count: 1, pending_new: 2, overdue_count: 1 });
  assertEquals(p.performance.response_rate, 75); // 3 of 4 assigned jobs answered
  assertEquals(p.workload.capacity_pct, 50);
  assertEquals(p.advisor?.avg_rating, null);
  assertEquals(p.jobs.new.find((j) => j.id === "5")?.unassigned, true);
});

Deno.test("panel with no jobs has no invented rates", () => {
  const p = buildPanel(advisor, [], NOW);
  assertEquals(p.performance.response_rate, null);
  assertEquals(p.performance.delivery_rate, null);
  assertEquals(p.reputation.badges, []);
  assertEquals(buildPanel(null, [], NOW).advisor.has_profile, false);
});

Deno.test("badges", () => {
  assertEquals(jobBadges({ id: "x", advisor_id: null, status: "pending", price_usd: 400, turnaround_tier: "express", deadline: "2026-12-12T00:00:00Z" }, NOW),
    ["High Value", "Express", "Urgent"]);
});

Deno.test("status permissions", () => {
  const who = { userId: "u1", founderIds: ["f1"], advisorId: "adv1" };
  assertEquals(canChangeStatus({ advisor_id: null, founder_id: "f2", status: "pending" }, "accepted", who), { ok: true, assign: true });
  assertEquals(canChangeStatus({ advisor_id: null, founder_id: "f2", status: "pending" }, "declined", who).ok, false);
  assertEquals(canChangeStatus({ advisor_id: "adv1", founder_id: "f2", status: "accepted" }, "delivered", who), { ok: true, assign: false });
  assertEquals(canChangeStatus({ advisor_id: "adv2", founder_id: "f2", status: "accepted" }, "delivered", who).ok, false);
  assertEquals(canChangeStatus({ advisor_id: "adv2", founder_id: "f1", status: "delivered" }, "completed", who).ok, true);
  assertEquals(canChangeStatus({ advisor_id: "adv2", founder_id: "f1", status: "pending" }, "accepted", who).ok, false);
  assertEquals(canChangeStatus({ advisor_id: "adv1", founder_id: "f2", status: "accepted" }, "hacked", who).ok, false);
  // Withdrawing: the founder only, before anyone accepts or pays
  assertEquals(canChangeStatus({ advisor_id: "adv2", founder_id: "f1", status: "pending" }, "cancelled", who).ok, true);
  assertEquals(canChangeStatus({ advisor_id: "adv2", founder_id: "f1", status: "accepted" }, "cancelled", who).ok, false);
  assertEquals(canChangeStatus({ advisor_id: "adv2", founder_id: "f1", status: "pending", payment_status: "held" }, "cancelled", who).ok, false);
  assertEquals(canChangeStatus({ advisor_id: "adv1", founder_id: "f2", status: "pending" }, "cancelled", who).ok, false);
  assertEquals(statusNotice("completed", "A", "Deck"), null);
  assertEquals(statusNotice("declined", "A", "Deck")?.title, "A can't take your request");
});
