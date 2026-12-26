// ── /unsubscribe?t=<token>&c=<kind> — from the "Stop these" link in an email ──
// No sign-in: the token in the link identifies the person (email-prefs function).
// It turns that one kind off straight away and offers Undo and "stop all".
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Loader2 } from "@/components/icons";
import { UNSUB_LABEL, unsubscribe } from "@/lib/email";

type State = "working" | "off" | "on" | "error";

export default function UnsubscribePage() {
  const [params] = useSearchParams();
  const t = params.get("t") ?? "";
  const c = UNSUB_LABEL[params.get("c") ?? ""] ? params.get("c")! : "all";
  const [kind, setKind] = useState(c);
  const [state, setState] = useState<State>("working");
  const [busy, setBusy] = useState(false);

  const run = async (k: string, on: boolean) => {
    setBusy(true);
    try { await unsubscribe(t, k, on); setKind(k); setState(on ? "on" : "off"); }
    catch { setState("error"); }
    finally { setBusy(false); }
  };
  useEffect(() => { if (t) void run(c, false); else setState("error"); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="max-w-md mx-auto px-4 py-12" data-testid="unsubscribe-page">
      <Card className="p-6 space-y-4 text-center">
        {state === "working" && <Loader2 className="h-8 w-8 mx-auto animate-spin text-muted-foreground" />}
        {state === "off" && (
          <>
            <CheckCircle2 className="h-10 w-10 mx-auto text-primary" />
            <h1 className="text-xl font-semibold">Done. No more {UNSUB_LABEL[kind]}.</h1>
            <p className="text-sm text-muted-foreground">Receipts and sign-in codes still arrive. You can change this any time in your settings.</p>
            <div className="flex flex-col gap-2">
              <Button variant="outline" className="min-h-[44px]" disabled={busy} onClick={() => run(kind, true)}>Undo</Button>
              {kind !== "all" && <Button variant="ghost" className="min-h-[44px]" disabled={busy} onClick={() => run("all", false)}>Stop all optional emails</Button>}
              <Button asChild variant="link" className="min-h-[44px]"><Link to="/account/settings?tab=notifications">Choose in settings</Link></Button>
            </div>
          </>
        )}
        {state === "on" && (
          <>
            <h1 className="text-xl font-semibold">Back on.</h1>
            <p className="text-sm text-muted-foreground">You'll get {UNSUB_LABEL[kind]} again.</p>
            <Button asChild className="min-h-[44px]"><Link to="/">Go to VenturePrep</Link></Button>
          </>
        )}
        {state === "error" && (
          <>
            <h1 className="text-xl font-semibold">That link didn't work.</h1>
            <p className="text-sm text-muted-foreground">It may be old or cut short. Sign in and choose your emails in settings instead.</p>
            <Button asChild className="min-h-[44px]"><Link to="/account/settings?tab=notifications">Open email settings</Link></Button>
          </>
        )}
      </Card>
    </div>
  );
}
