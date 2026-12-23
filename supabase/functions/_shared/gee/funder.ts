// ── MyGee: who made this form? ────────────────────────────────────────────────
// Anyone can make an Airtable, Typeform or Google Form and call it a grant. Before the
// founder inserts private numbers, MyGee says where the text goes and whether VenturePrep
// knows the funder: a funding call in our database (its page or apply link), an investor
// whose website this is, or a page the founder analysed with MyGee before.
// The decision is plain rules over database rows; no model is involved.

export const FORM_HOSTS = [
  "airtable.com", "typeform.com", "docs.google.com", "forms.gle", "forms.office.com", "forms.cloud.microsoft",
  "jotform.com", "form.jotform.com", "tally.so", "fillout.com", "forms.zohopublic.com", "paperform.co",
];

export function hostOf(u: string | null | undefined): string | null {
  try {
    const h = new URL(u ?? "").hostname.toLowerCase().replace(/^www\./, "");
    return h || null;
  } catch { return null; }
}

/** A form builder's host (or a subdomain of one), where anyone can publish a form. */
export function isFormHost(host: string | null): boolean {
  if (!host) return false;
  return FORM_HOSTS.some((f) => host === f || host.endsWith(`.${f}`));
}

/** The address without query or hash, for comparing a form link with a stored apply link. */
export function bareUrl(u: string | null | undefined): string | null {
  try {
    const x = new URL(u ?? "");
    return `${x.hostname.toLowerCase().replace(/^www\./, "")}${x.pathname.replace(/\/+$/, "")}`;
  } catch { return null; }
}

export interface FunderRow { kind: "opportunity" | "investor" | "analysed"; name: string; urls: Array<string | null | undefined> }

export interface FunderCheck {
  status: "known" | "seen" | "unknown";
  name: string | null;
  destination: string;       // the site the text goes to, as the founder should read it
  note: string;
}

/**
 * page_url: the address of the frame the box is in. top_url: the page around it (for an
 * embedded form), when the browser tells us. rows: candidates from the database.
 */
export function checkFunder(pageUrl: string, topUrl: string | null, rows: FunderRow[]): FunderCheck {
  const host = hostOf(pageUrl) ?? "this site";
  const top = topUrl ? hostOf(topUrl) : null;
  const embedded = !!top && top !== host;
  const destination = embedded ? `${host} (a form inside ${top})` : host;
  const page = bareUrl(pageUrl);

  const match = (r: FunderRow) => r.urls.some((u) => {
    const h = hostOf(u);
    if (!h) return false;
    // on a form builder only the exact form link counts: the host is shared by everyone
    if (isFormHost(host) && bareUrl(u) === page) return true;
    if (!isFormHost(host) && (h === host || h.endsWith(`.${host}`) || host.endsWith(`.${h}`))) return true;
    // a form embedded in a funder's own page: the page around it decides
    if (embedded && top && !isFormHost(top) && (h === top || top.endsWith(`.${h}`))) return true;
    return false;
  });

  const known = rows.find((r) => r.kind !== "analysed" && match(r));
  if (known) {
    return { status: "known", name: known.name, destination, note: `VenturePrep knows this funder: ${known.name}.` };
  }
  const seen = rows.find((r) => r.kind === "analysed" && match(r));
  if (seen) {
    return { status: "seen", name: seen.name, destination, note: `You looked at this opportunity with MyGee before (${seen.name}). VenturePrep hasn't checked this funder.` };
  }
  return {
    status: "unknown", name: null, destination,
    note: isFormHost(host) && !embedded
      ? `Anyone can make a form on ${host}. MyGee doesn't know who made this one: check it's the real funder before you share figures.`
      : `MyGee doesn't know this funder yet. Check the site is genuine before you share private figures.`,
  };
}
