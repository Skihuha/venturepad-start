// ── MyGee's tasks (client) ───────────────────────────────────────────────────
// Things MyGee prepared and does once the person says yes (Edge Function gee-tasks).
import { callFunction } from "@/lib/routes/shared";

export interface GeeTask {
  id: string; kind: string; title: string; reason: string; draft: string | null; yes_label: string; status: "open" | "done" | "dismissed" | "expired";
  action: { type: string; link?: string; to?: string | null; subject?: string; on?: string; local?: string; title?: string };
  due_on: string | null; result: string | null; startup_id?: string | null; created_at: string; done_at?: string | null;
}
async function call<T>(body: Record<string, unknown>): Promise<T> {
  try { return await callFunction<T>("gee-tasks", body, "I couldn't do that just now. Try again in a moment."); }
  catch (e) { const x = e as { detail?: string; status_code?: number; code?: string }; throw Object.assign(new Error(x.detail ?? "Something went wrong. Try again."), { status: x.status_code, code: x.code }); }
}
export const geeTasks = {
  list: () => call<{ tasks: GeeTask[] }>({ action: "list" }).then((r) => r.tasks),
  staff: (cohort_id: string) => call<{ tasks: GeeTask[] }>({ action: "staff", cohort_id }).then((r) => r.tasks),
  decide: (task_id: string, yes: boolean, edit: Record<string, string> = {}) => call<{ task: GeeTask }>({ action: "decide", task_id, yes, edit }).then((r) => r.task),
  reword: (task_id: string, text: string, wish: string) => call<{ text: string; changed: boolean }>({ action: "reword", task_id, text, wish }),
};
/** Opens the founder's own email app with the draft in it: MyGee never emails an investor. */
export function mailto(t: Pick<GeeTask, "action">, text: string): string {
  return `mailto:${t.action.to ? encodeURIComponent(t.action.to).replace(/%40/g, "@") : ""}?subject=${encodeURIComponent(t.action.subject ?? "")}&body=${encodeURIComponent(text)}`;
}
/** Which field a yes needs: the text, a date, or a date and time. */
export const needs = (t: Pick<GeeTask, "action" | "draft">) => ({ text: !!t.draft && t.action.type !== "open", date: t.action.type === "follow_up_on" || t.action.type === "follow_up_sent", local: t.action.type === "session" });
