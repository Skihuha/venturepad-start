// ── Plain-English error messages ─────────────────────────────────────────────
// Turns status codes and browser network errors into words a founder can act on.

export function messageForStatus(status: number): string {
  if (status === 401) return "Your sign-in has expired. Please sign in again.";
  if (status === 403) return "You don't have access to this.";
  if (status === 404) return "We couldn't find that. It may have been moved or deleted.";
  if (status === 408) return "This is taking too long. Check your connection and try again.";
  if (status === 409) return "This changed while you were working on it. Refresh and try again.";
  if (status === 413) return "That file is too big.";
  if (status === 429) return "Too many tries in a short time. Wait a minute and try again.";
  if (status >= 500) return "Something went wrong on our side. Please try again in a moment.";
  return "Something went wrong. Please try again.";
}

/** True for the browser's "can't reach the server" errors. */
export function isNetworkError(err: unknown): boolean {
  const m = String((err as { message?: string })?.message ?? err ?? "");
  return /failed to fetch|networkerror|network request failed|load failed|err_internet_disconnected|fetch failed/i.test(m);
}

export const NETWORK_MESSAGE = "We couldn't reach VenturePrep. Check your connection and try again.";

/** A server's own message is kept unless it is technical noise. */
export function humanDetail(detail: unknown, status: number): string {
  const d = typeof detail === "string" ? detail.trim() : "";
  if (!d || /^(request|upload|stream|post sse stream) failed with status \d+/i.test(d) || /^(internal server error|bad gateway|service unavailable|gateway time-?out)$/i.test(d)
    || /JWT|PGRST|violates|syntax error|relation .* does not exist|TypeError|undefined is not/i.test(d)) {
    return messageForStatus(status);
  }
  return d;
}
