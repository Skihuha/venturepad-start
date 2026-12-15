// ── One error shape ─────────────────────────────────────────────────────────
// Every Edge Function answers errors as { error, code }. Pages read them through
// toApiError (frontend/src/lib/api-client.ts) and show them via human-error.ts.
// Older handlers wrote { error } alone; withErrorCode fills in a code from the
// HTTP status so callers can always branch on `code`.

const BY_STATUS: Record<number, string> = {
  400: "bad_request",
  401: "unauthenticated",
  402: "payment_required",
  403: "forbidden",
  404: "not_found",
  405: "method_not_allowed",
  409: "conflict",
  410: "gone",
  413: "too_large",
  422: "invalid",
  426: "upgrade_required",
  429: "rate_limited",
  500: "server_error",
  502: "upstream_error",
  503: "unavailable",
  504: "timeout",
};

export function codeForStatus(status: number): string {
  return BY_STATUS[status] ?? (status >= 500 ? "server_error" : "bad_request");
}

/** Adds `code` to an error body ({ error } without code) when the status is 4xx/5xx. */
export function withErrorCode(body: unknown, status: number): unknown {
  if (status < 400 || !body || typeof body !== "object" || Array.isArray(body)) return body;
  const b = body as Record<string, unknown>;
  if (!("error" in b) || (typeof b.code === "string" && b.code)) return body;
  return { ...b, code: codeForStatus(status) };
}
