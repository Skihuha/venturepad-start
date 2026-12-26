// ── Names each page as it opens ──────────────────────────────────────────────
// Sets the browser title, and tells screen readers a new page has opened (without
// a full page load they hear nothing).
import { useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { pageTitle } from "@/lib/page-title";
import { applySeo, isDataPage, seoFor } from "@/lib/seo";

export function RouteAnnouncer() {
  const { pathname, search } = useLocation();
  const [said, setSaid] = useState("");
  const first = useRef(true);
  useLayoutEffect(() => {
    const t = pageTitle(pathname, search);
    // A page made from data (lib/public-pages.ts) sets its own once the data is there; until
    // then a first load keeps what the build wrote into the HTML.
    if (!isDataPage(pathname)) applySeo(pathname, new URLSearchParams(search).has("d") ? null : seoFor(pathname));
    if (!isDataPage(pathname) || !first.current) document.title = t;
    if (first.current) { first.current = false; return; } // a full load is announced by the browser
    setSaid(t.split(" · ")[0]);
  }, [pathname, search]);
  return <div role="status" aria-live="polite" className="sr-only">{said}</div>;
}
