// ── /market-intelligence/graph: opens the network explore mode ───────────────
// The network lives in the app background (NetworkBackground); this route just
// brings it to the front, optionally focused (?investor=<id> or ?company=<id>),
// and returns to where the user came from when they close it.
import { useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useGraphFocus } from "@/stores/graph-focus-store";

export default function GraphExplorerPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const explore = useGraphFocus((s) => s.explore);
  // Only leave once explore mode has actually been shown and then closed.
  // (Checking "opened" alone fired on the very first render, before the store
  // update landed, and sent a fresh tab "back" to a blank page.)
  const wasOpen = useRef(false);

  useEffect(() => {
    useGraphFocus.getState().openExplore(params.get("investor") ?? params.get("company") ?? null);
    return () => useGraphFocus.getState().closeExplore();
  }, [params]);

  useEffect(() => {
    if (explore) { wasOpen.current = true; return; }
    if (!wasOpen.current) return;
    // came from inside the app → go back; opened directly → Market Intelligence
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate("/market-intelligence", { replace: true });
  }, [explore, navigate]);

  return <p className="sr-only">Opening the VenturePrep network…</p>;
}
