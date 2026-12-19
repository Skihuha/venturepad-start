// The page a founder is sent to for a funding call. Calls found on a curated
// list keep that list's address in `source_url` (so the feed knows them again),
// but people are only ever shown the call's own pages: its apply link.
const LISTING_HOSTS = ["sme-supportcentre.com"];

function hostOf(url: string | null | undefined): string {
  try { return new URL(url ?? "").hostname.replace(/^www\./, ""); } catch { return ""; }
}

/** True when `url` points at a list we read calls from, not the funder's own page. */
export function isListingUrl(url: string | null | undefined): boolean {
  return LISTING_HOSTS.includes(hostOf(url));
}

/** The funder's own page for a call: the source page, or the apply link when the source is a list. */
export function officialPage(o: { source_url?: string | null; application_url?: string | null }): string | null {
  if (o.source_url && !isListingUrl(o.source_url)) return o.source_url;
  return o.application_url && !isListingUrl(o.application_url) ? o.application_url : null;
}

/** Where a click on a call goes: apply link first, then the funder's page. */
export function callHref(o: { source_url?: string | null; application_url?: string | null }): string | null {
  return (o.application_url && !isListingUrl(o.application_url) ? o.application_url : null) ?? officialPage(o);
}
