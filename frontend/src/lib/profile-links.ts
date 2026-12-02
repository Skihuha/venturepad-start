// ── Profile links that survive a page refresh ────────────────────────────────
// The published host only serves real files. /market-intelligence/investor/<slug>
// has no file behind it, so a refresh answered "Not Found". The query form
// /market-intelligence/investor?slug=<slug> resolves to a real page shell
// (built for every static route), so links are generated in this form.
// The old /…/investor/:slug form still works inside the app.
export const investorHref = (slug: string) => `/market-intelligence/investor?slug=${encodeURIComponent(slug)}`;
export const companyHref = (idOrSlug: string) => `/market-intelligence/company?id=${encodeURIComponent(idOrSlug)}`;
