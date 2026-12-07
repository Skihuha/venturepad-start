import { assertEquals, assert } from "jsr:@std/assert@1";
import { daysLeft, dueReminder, reminderEmail } from "./reminder-core.ts";

const base = { save_id: "s", status: "open", reminded_7d_at: null, reminded_1d_at: null };

Deno.test("daysLeft counts whole days", () => {
  assertEquals(daysLeft("2026-12-14", "2026-12-07"), 7);
  assertEquals(daysLeft("2026-12-07", "2026-12-07"), 0);
  assertEquals(daysLeft("2026-12-06", "2026-12-07"), -1);
});

Deno.test("dueReminder picks the right window once", () => {
  const today = "2026-12-07";
  assertEquals(dueReminder({ ...base, deadline: "2026-12-20" }, today), null);
  assertEquals(dueReminder({ ...base, deadline: "2026-12-14" }, today), "7d");
  assertEquals(dueReminder({ ...base, deadline: "2026-12-10" }, today), "7d");
  assertEquals(dueReminder({ ...base, deadline: "2026-12-10", reminded_7d_at: "x" }, today), null);
  assertEquals(dueReminder({ ...base, deadline: "2026-12-08", reminded_7d_at: "x" }, today), "1d");
  assertEquals(dueReminder({ ...base, deadline: "2026-12-07" }, today), "1d");
  assertEquals(dueReminder({ ...base, deadline: "2026-12-08", reminded_1d_at: "x" }, today), null);
  assertEquals(dueReminder({ ...base, deadline: "2026-12-06" }, today), null);
  assertEquals(dueReminder({ ...base, deadline: null }, today), null);
  assertEquals(dueReminder({ ...base, deadline: "2026-12-10", status: "closed" }, today), null);
});

Deno.test("reminderEmail escapes and lists every call", () => {
  const e = reminderEmail("Amina", "7d", [
    { title: "Grant <A>", organization: "Org & Co", deadline: "2026-12-14", link: "https://a.example" },
    { title: "Accelerator B", organization: null, deadline: "2026-12-12", link: null },
  ]);
  assert(e.subject.startsWith("2 funding calls"));
  assert(e.html.includes("Grant &lt;A&gt;") && e.html.includes("Org &amp; Co"));
  assert(e.text.includes("Accelerator B") && e.text.includes("https://a.example"));
  assertEquals(reminderEmail("", "1d", [{ title: "X", organization: null, deadline: "2026-12-08", link: null }]).subject, "Last day: X");
});
