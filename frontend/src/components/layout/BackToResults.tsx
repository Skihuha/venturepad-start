// ── Back to results ───────────────────────────────────────────────────────────
// Goes back to the exact list (filters, scroll) the person came from; if they
// opened the page from a link, goes to the fallback list instead.
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft } from "@/components/icons";

export function BackToResults({ fallback, label = "Back to results" }: { fallback: string; label?: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const canGoBack = location.key !== "default" && window.history.length > 1;
  return (
    <button
      type="button"
      onClick={() => (canGoBack ? navigate(-1) : navigate(fallback))}
      className="inline-flex items-center gap-1.5 min-h-10 -ml-1 px-1 text-sm font-semibold text-muted-foreground hover:text-foreground"
      data-testid="back-to-results"
    >
      <ArrowLeft className="h-4 w-4" /> {label}
    </button>
  );
}
