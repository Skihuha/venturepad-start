// ── Password rules and messages, shared by sign-up and the reset page ────────
/** The same minimum as Supabase Auth's setting. */
export const MIN_PASSWORD = 10;

/** What's wrong with a new password typed twice, or null. */
export function newPasswordProblem(password: string, again: string): string | null {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (password !== again) return "The two passwords don't match.";
  return null;
}

/** Supabase's answer to a failed password change, in plain words. */
export function passwordUpdateMessage(e: { code?: string; message?: string }): string {
  if (e.code === "same_password") return "That's your current password. Choose a different one.";
  if (e.code === "weak_password") return "That password is too easy to guess. Try a longer one, such as four unrelated words.";
  if (e.code === "session_not_found" || /session missing|expired/i.test(e.message ?? "")) return "This link has expired. Ask for a new one from the sign-in page.";
  return "We couldn't change your password. Try again in a moment.";
}

/** Supabase's answer to asking for a reset email. A missing account is never revealed. */
export function resetRequestMessage(e: { code?: string; status?: number }): string {
  if (e.status === 429 || /rate_limit/.test(e.code ?? "")) return "You've just asked for a link. Wait a minute, then try again.";
  return "We couldn't send the email. Check your connection and try again.";
}
