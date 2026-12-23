// ── MyGee: account state and what each kind of request may do ─────────────────
// The database reports facts (gee_account_state); this turns them into one state
// and a yes/no per request kind. The browser's idea of the plan is never used.

export type AccountState =
  | "suspended"            // banned or deleted
  | "no_subscription"      // never had a package
  | "expired"              // had packages, none active now
  | "no_entitlement"       // an active package that doesn't include MyGee
  | "allowance_used"       // an active MyGee package with no uses left
  | "free"                 // no MyGee package, free uses left
  | "active";              // an active MyGee package with uses left

export interface DbAccountState {
  exists: boolean;
  suspended?: boolean;
  has_any_pass?: boolean;
  has_active_pass?: boolean;
  gee_pass?: { id: string; product_id: string; product_name: string | null; ends_at: string; allowance: number; used: number; remaining: number } | null;
  last_gee_pass_ended_at?: string | null;
  free?: { allowance: number; used: number; remaining: number } | null;
}

export function accountState(db: DbAccountState): AccountState {
  if (!db.exists || db.suspended) return "suspended";
  if (db.gee_pass && db.gee_pass.remaining > 0) return "active";
  if ((db.free?.remaining ?? 0) > 0) return "free";
  if (db.gee_pass) return "allowance_used";
  if (db.has_active_pass) return db.last_gee_pass_ended_at ? "expired" : "no_entitlement";
  if (db.has_any_pass) return "expired";
  return "no_subscription";
}

/**
 * open:    reading your own history, deleting, status changes, revoking links. Never
 *          blocked by billing, so a lapsed founder keeps their records and can always
 *          turn a shared link off.
 * premium: new work without AI cost (detection, validation, document matching,
 *          creating rooms and links, saving to memory). Free for every signed-in founder.
 * metered: AI calls. Need free uses left or a MyGee package with uses left; each takes one use.
 */
export type Access = "open" | "premium" | "metered";

export interface Decision { allowed: boolean; status: number; code?: string; message?: string }

const MESSAGES: Record<Exclude<AccountState, "active" | "free">, string> = {
  suspended: "This VenturePrep account is suspended. Contact support if you think that's a mistake.",
  no_subscription: "You've used your free MyGee uses. More come with a VenturePrep package; reading forms, matching files and your saved answers stay free.",
  expired: "Your VenturePrep package has ended. Renew it for more MyGee answers; your saved applications are still here.",
  no_entitlement: "You've used your free MyGee uses, and your current package doesn't include MyGee. Choose a package that does.",
  allowance_used: "You've used all the MyGee answers in your package. Top up on VenturePrep to continue.",
};

export function decide(state: AccountState, access: Access): Decision {
  if (state === "suspended") return { allowed: false, status: 403, code: "account_suspended", message: MESSAGES.suspended };
  if (access === "open" || access === "premium") return { allowed: true, status: 200 };
  if (state === "active" || state === "free") return { allowed: true, status: 200 };
  if (state === "allowance_used") return { allowed: false, status: 402, code: "allowance_used", message: MESSAGES.allowance_used };
  return { allowed: false, status: 402, code: state === "no_subscription" ? "subscription_required" : state === "expired" ? "subscription_expired" : "not_entitled", message: MESSAGES[state] };
}

/** The account summary the extension shows. Never includes payment details. */
export function entitlementView(db: DbAccountState, state: AccountState) {
  return {
    state,
    includes_gee: state === "active" || state === "allowance_used",
    free: db.free ? { allowance: db.free.allowance, used: db.free.used, remaining: db.free.remaining } : null,
    renews: false, // VenturePrep packages are one-off; nothing renews automatically
    package: db.gee_pass ? { name: db.gee_pass.product_name ?? db.gee_pass.product_id, ends_at: db.gee_pass.ends_at } : null,
    uses: db.gee_pass ? { allowance: db.gee_pass.allowance, used: db.gee_pass.used, remaining: db.gee_pass.remaining } : null,
    message: state === "active" ? null
      : state === "free" ? `You have ${db.free?.remaining ?? 0} free MyGee use${db.free?.remaining === 1 ? "" : "s"} left. One application counts as one use, however many answers MyGee writes in it.`
      : MESSAGES[state],
  };
}
