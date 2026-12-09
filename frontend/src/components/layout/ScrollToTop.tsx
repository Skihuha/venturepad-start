// ── Every new page opens at the top ───────────────────────────────────────────
// Without this the browser keeps the old scroll position, so moving from halfway
// down Home to Market opened Market halfway down. Back/forward (POP) is left to the
// browser so returning to a list keeps your place; #anchors and ?tab= changes on
// the same page don't scroll.
import { useEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

export function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const type = useNavigationType();
  useEffect(() => {
    if (type === "POP" || hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
