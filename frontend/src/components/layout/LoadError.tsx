// ── "We couldn't load this" ──────────────────────────────────────────────────
// Shown in place of the content when it failed to load. Without it a founder with
// forty investors sees an empty tracker and thinks they're gone.
import { AlertTriangle } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function LoadError({ what, onRetry, saved = true }: { what: string; onRetry: () => void; saved?: boolean }) {
  return (
    <Card role="alert" className="p-6 text-center space-y-3" data-testid="load-error">
      <AlertTriangle className="h-6 w-6 mx-auto text-muted-foreground" aria-hidden />
      <p className="font-semibold">We couldn't load {what}</p>
      <p className="text-sm text-muted-foreground">{saved ? "Nothing is lost. " : ""}Check your connection and try again.</p>
      <Button variant="outline" className="h-11" onClick={onRetry}>Try again</Button>
    </Card>
  );
}
