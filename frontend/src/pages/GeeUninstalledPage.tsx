// ── /gee/uninstalled: the page Chrome opens after MyGee is removed ─────────────
// One optional question so we learn why. The answer is a funnel event with the
// reason only; nothing else is collected, and the version comes from the link.
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { trackEvent } from "@/lib/funnel";

const REASONS = [
  ["not_useful", "The answers weren't useful"],
  ["wrong_facts", "It got facts about my company wrong"],
  ["no_forms", "It didn't work on the forms I use"],
  ["cost", "I ran out of free uses"],
  ["privacy", "I was worried about privacy"],
  ["done", "I finished my applications"],
  ["other", "Something else"],
] as const;

export default function GeeUninstalledPage() {
  const [params] = useSearchParams();
  const [sent, setSent] = useState(false);
  const version = (params.get("v") ?? "").replace(/[^0-9.]/g, "").slice(0, 12);

  function send(reason: string) {
    trackEvent("gee_uninstalled", { reason, version: version || null });
    setSent(true);
  }

  return (
    <div className="max-w-xl mx-auto w-full px-4 py-10 space-y-6" data-testid="gee-uninstalled">
      <h1 className="text-2xl font-semibold">MyGee has been removed</h1>
      <p className="text-muted-foreground">Your saved answers and Founder Vault are still on VenturePrep. You can use them from the website any time.</p>
      {sent ? (
        <Card className="p-4 flex gap-2 items-center"><CheckCircle2 className="h-5 w-5" /> Thank you. That helps us make MyGee better.</Card>
      ) : (
        <Card className="p-4 space-y-3">
          <h2 className="font-semibold">What made you remove it? (optional)</h2>
          <div className="grid gap-2">
            {REASONS.map(([key, label]) => (
              <Button key={key} variant="outline" className="h-auto min-h-11 justify-start whitespace-normal text-left" onClick={() => send(key)} data-testid={`reason-${key}`}>{label}</Button>
            ))}
          </div>
        </Card>
      )}
      <div className="flex flex-wrap gap-2">
        <Button asChild className="h-11"><Link to="/gee/helper">Use the Application helper</Link></Button>
        <Button asChild variant="outline" className="h-11"><Link to="/">VenturePrep home</Link></Button>
      </div>
    </div>
  );
}
