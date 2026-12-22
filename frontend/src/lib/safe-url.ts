// ── Links people typed in ────────────────────────────────────────────────────
// Profile, website, calendar and article links come from other users. Only web links
// are opened: a "javascript:" address would run as the person who clicks it. An address
// typed without https:// still works.
export function safeUrl(raw: string | null | undefined): string | undefined {
  const s = (raw ?? "").trim();
  if (!s) return undefined;
  const full = /^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^/]*\.[a-z]{2,}:\d+/i.test(s) ? s : `https://${s.replace(/^\/+/, "")}`;
  try {
    const u = new URL(full);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : undefined;
  } catch { return undefined; }
}

/** Opens a user-supplied link in a new tab, if it is one. */
export function openUrl(raw: string | null | undefined): void {
  const u = safeUrl(raw);
  if (u) window.open(u, "_blank", "noopener,noreferrer");
}
