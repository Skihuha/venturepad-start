// ── Welcome email for one user (used by send-email and the email-sweep cron) ──
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { welcomeEmail, type WelcomeGift } from "./email.ts";
import { sendLogged, type SendResult } from "./mailer.ts";

const UNITS: [string, string, string][] = [
  ["deck", "deck review", "deck reviews"], ["meeting", "pitch practice", "pitch practices"],
  ["investor", "investor profile", "investor profiles"], ["termsheet", "term sheet read", "term sheet reads"],
  ["practice", "negotiation practice", "negotiation practices"], ["dna", "Founder DNA retake", "Founder DNA retakes"],
  ["gee", "application with MyGee", "applications with MyGee"],
];
/** "1 deck review", "2 investor profiles"… in a fixed order. Pure, tested. */
export function allowanceItems(a: Record<string, number> | null | undefined): string[] {
  return UNITS.filter(([k]) => (a?.[k] ?? 0) > 0).map(([k, one, many]) => `${a![k]} ${a![k] === 1 ? one : many}`);
}

export async function sendWelcome(admin: SupabaseClient, userId: string, email: string): Promise<SendResult> {
  const [{ data: profile }, { data: role }, { data: pass }] = await Promise.all([
    admin.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
    admin.rpc("current_app_role", { _user_id: userId }),
    admin.from("billing_passes").select("allowances, ends_at").eq("user_id", userId).eq("product_id", "welcome")
      .gt("ends_at", new Date().toISOString()).order("ends_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const { data: u } = await admin.auth.admin.getUserById(userId);
  const meta = u?.user?.user_metadata ?? {};
  const firstName = String(profile?.full_name || meta.full_name || meta.name || "").split(" ")[0];
  const r = typeof role === "string" ? role : "founder";
  const gift: WelcomeGift | null = pass ? { items: allowanceItems(pass.allowances), endsAt: null } : null;
  return sendLogged(admin, { to: email, userId, template: "welcome", category: "essential", email: welcomeEmail(firstName, r, gift) });
}
