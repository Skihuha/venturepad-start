// Open funding calls for the signed-out page, soonest deadline first (Nairobi days).
import { supabase } from "@/lib/supabase";
import { callHref } from "@/lib/opportunity-link";
import { nairobiDay } from "@/lib/tz";

export interface OpenCall {
  id: string; title: string; organization: string | null; type: string | null; amount_display: string | null; description: string | null;
  deadline: string | null; is_rolling: boolean | null; application_url: string | null; source_url: string | null;
}
/** The first lines of a call, or nothing when the page's own code or menu came along with the words. */
export function cleanDescription(d: string | null): string | null {
  const t = (d ?? "").replace(/\s+/g, " ").trim();
  if (t.length < 40 || /adsbygoogle|window\.|[{}<>]|\bcomments?\b.*\b(facebook|twitter)\b|cookie|javascript/i.test(t)) return null;
  return t.length <= 260 ? t : `${t.slice(0, 260).replace(/\s+\S*$/, "")}…`;
}
export const OPEN_CALLS_KEY = ["public-open-calls"];
export async function loadOpenCalls(): Promise<OpenCall[]> {
  const today = nairobiDay();
  const { data, error } = await supabase.from("opportunities_live")
    .select("id, title, organization, type, amount_display, description, deadline, is_rolling, application_url, source_url, status")
    .eq("status", "open").order("deadline", { ascending: true, nullsFirst: false }).limit(300);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as OpenCall[])
    .filter((o) => (o.deadline ? o.deadline >= today : o.is_rolling) && callHref(o))
    // The list's own address stays on the server's side of the page.
    .map((o) => ({ id: o.id, title: o.title, organization: o.organization, type: o.type, amount_display: o.amount_display, description: cleanDescription(o.description),
      deadline: o.deadline, is_rolling: o.is_rolling, application_url: callHref(o), source_url: null }));
}
