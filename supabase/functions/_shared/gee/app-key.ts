// ── MyGee: which application a form belongs to (for one use per application) ────
// The form page without its query or fragment: host (no www) + path. Two visits to
// the same form are one application; another funder's form is another.
export function appKeyOf(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const path = decodeURIComponent(u.pathname).replace(/\/+$/, "").toLowerCase();
    const key = `${host}${path}`.slice(0, 300);
    return key.length >= 3 ? key : null;
  } catch { return null; }
}
