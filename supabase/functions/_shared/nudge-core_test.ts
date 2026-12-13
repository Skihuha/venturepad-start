import { assert, assertEquals } from "jsr:@std/assert@1";
import { FOOTER_SLOT } from "./email.ts";
import { dueNudge, followUpDue, followUpEmail, nudgeEmail, replyCheckEmail } from "./nudge-core.ts";

const now = new Date("2026-12-20T09:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();

Deno.test("day2: new founder without Founder DNA, once", () => {
  assertEquals(dueNudge({ created_at: daysAgo(2.5), last_seen: daysAgo(2.5), dna_done: false, last_nudges: {} }, now), "day2");
  assertEquals(dueNudge({ created_at: daysAgo(2.5), last_seen: null, dna_done: true, last_nudges: {} }, now), null);
  assertEquals(dueNudge({ created_at: daysAgo(3), last_seen: null, dna_done: false, last_nudges: { day2: daysAgo(1) } }, now), null);
  assertEquals(dueNudge({ created_at: daysAgo(1), last_seen: null, dna_done: false, last_nudges: {} }, now), null);
});

Deno.test("dormant: 14–60 days quiet, at most every 30 days", () => {
  assertEquals(dueNudge({ created_at: daysAgo(100), last_seen: daysAgo(20), dna_done: true, last_nudges: {} }, now), "dormant");
  assertEquals(dueNudge({ created_at: daysAgo(100), last_seen: daysAgo(5), dna_done: true, last_nudges: {} }, now), null);
  assertEquals(dueNudge({ created_at: daysAgo(100), last_seen: daysAgo(90), dna_done: true, last_nudges: {} }, now), null);
  assertEquals(dueNudge({ created_at: daysAgo(100), last_seen: daysAgo(20), dna_done: true, last_nudges: { dormant: daysAgo(10) } }, now), null);
  assertEquals(dueNudge({ created_at: daysAgo(100), last_seen: daysAgo(40), dna_done: true, last_nudges: { dormant: daysAgo(31) } }, now), "dormant");
});

Deno.test("follow-ups: once per date", () => {
  assert(followUpDue("2026-12-20", null, "2026-12-20"));
  assert(followUpDue("2026-12-18", null, "2026-12-20"));
  assert(!followUpDue("2026-12-21", null, "2026-12-20"));
  assert(!followUpDue("2026-12-20", "2026-12-20", "2026-12-20"));
  assert(followUpDue("2026-12-20", "2026-12-01", "2026-12-20"));
  assert(!followUpDue(null, null, "2026-12-20"));
});

Deno.test("emails escape names and leave room for the mailer's stop-these footer", () => {
  const n = nudgeEmail("<b>Ann", "day2", { label: "Know where you stand", href: "/agent0" });
  assert(n.html.includes("&lt;b&gt;Ann"));
  assert(n.html.includes(FOOTER_SLOT)); // sendLogged puts the "Stop reminders" + settings links here
  const f = followUpEmail("Ann", [{ name: "Joe", organization: "Fund & Co", due: "2026-12-20" }]);
  assertEquals(f.subject, "Follow up with Fund & Co today");
  assert(f.html.includes("Fund &amp; Co"));
});

Deno.test("reply check email names the investors and links to the list", () => {
  const one = replyCheckEmail("Amina", [{ name: "Quiet <Angels>", run_id: "abc" }]);
  assertEquals(one.subject, "Did Quiet <Angels> reply?");
  assert(one.html.includes("Quiet &lt;Angels&gt;"));
  assert(one.text.includes(encodeURIComponent("/investor-agent?run=abc")));
  const two = replyCheckEmail("", [{ name: "A", run_id: null }, { name: "B", run_id: null }]);
  assertEquals(two.subject, "Did these 2 investors reply?");
  assert(two.text.includes(encodeURIComponent("/investor-agent")));
});
