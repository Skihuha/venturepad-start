// ── Gee: account state and what each kind of request may do ─────────────────
// The database reports facts (gee_account_state); this turns them into one state
// and a yes/no per request kind. The browser's idea of the plan is never used.

export type AccountState =
  | "suspended"            // banned or deleted
  | "no_subscription"      // never had a package
  | "expired"              // had packages, none active now
  | "no_entitlement"       // an active package that doesn't include Gee
  | "allowance_used"       // an active Gee package with no uses left
  | "active";              // an active Gee package with uses left

export interface DbAccountState {
  exists: boolean;
  suspended?: boolean;
  has_any_pass?: boolean;
  has_active_pass?: boolean;
  gee_pass?: { id: string; product_id: string; product_name: string | null; ends_at: string; allowance: number; used: number; remaining: number } | null;
  last_gee_pass_ended_at?: string | null;
}

export function accountState(db: DbAccountState): AccountState {
  if (!db.exists || db.suspended) return "suspended";
  if (db.gee_pass) return db.gee_pass.remaining > 0 ? "active" : "allowance_used";
  if (db.has_active_pass) return db.last_gee_pass_ended_at ? "expired" : "no_entitlement";
  if (db.has_any_pass) return "expired";
  return "no_subscription";
}

/**
 * open:    reading your own history, deleting, status changes, revoking links. Never
 *          blocked by billing, so a lapsed founder keeps their records and can always
 *          turn a shared link off.
 * premium: new work without AI cost (detection, validation, document matching,
 *          creating rooms and links, saving to memory). Needs a Gee package.
 * metered: AI calls. Need a Gee package with uses left; each takes one use.
 */
export type Access = "open" | "premium" | "metered";

export interface Decision { allowed: boolean; status: number; code?: string; message?: string }

const MESSAGES: Record<Exclude<AccountState, "active">, string> = {
  suspended: "This VenturePrep account is suspended. Contact support if you think that's a mistake.",
  no_subscription: "Gee comes with a VenturePrep package. Choose one on VenturePrep to start.",
  expired: "Your VenturePrep package has ended. Renew it to keep using Gee; your saved applications are still here.",
  no_entitlement: "Your current package doesn't include Gee. Choose a package that does.",
  allowance_used: "You've used all the Gee answers in your package. Top up on VenturePrep to continue.",
};

export function decide(state: AccountState, access: Access): Decision {
  if (state === "suspended") return { allowed: false, status: 403, code: "account_suspended", message: MESSAGES.suspended };
  if (access === "open") return { allowed: true, status: 200 };
  if (state === "active") return { allowed: true, status: 200 };
  if (state === "allowance_used") {
    return access === "premium" ? { allowed: true, status: 200 } : { allowed: false, status: 402, code: "allowance_used", message: MESSAGES.allowance_used };
  }
  return { allowed: false, status: 402, code: state === "no_subscription" ? "subscription_required" : state === "expired" ? "subscription_expired" : "not_entitled", message: MESSAGES[state] };
}

/** The account summary the extension shows. Never includes payment details. */
export function entitlementView(db: DbAccountState, state: AccountState) {
  return {
    state,
    includes_gee: state === "active" || state === "allowance_used",
    renews: false, // VenturePrep packages are one-off; nothing renews automatically
    package: db.gee_pass ? { name: db.gee_pass.product_name ?? db.gee_pass.product_id, ends_at: db.gee_pass.ends_at } : null,
    uses: db.gee_pass ? { allowance: db.gee_pass.allowance, used: db.gee_pass.used, remaining: db.gee_pass.remaining } : null,
    message: state === "active" ? null : MESSAGES[state],
  };
}
