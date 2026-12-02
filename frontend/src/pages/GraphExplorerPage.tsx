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
  const opened = useRef(false);

  useEffect(() => {
    useGraphFocus.getState().openExplore(params.get("investor") ?? params.get("company") ?? null);
    opened.current = true;
    return () => useGraphFocus.getState().closeExplore();
  }, [params]);

  useEffect(() => {
    if (opened.current && !explore) {
      if (window.history.length > 1) navigate(-1);
      else navigate("/market-intelligence", { replace: true });
    }
  }, [explore, navigate]);

  return <p className="sr-only">Opening the VenturePrep network…</p>;
}
