// ── "Email me this" + "Send to a co-founder or advisor" for a finished report ─
// The server builds the email from the saved report (email-report function); the
// browser never sends report content. Sharing is capped at 3 a day.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Mail, Send, Loader2 } from "@/components/icons";
import { useToast } from "@/hooks/use-toast";
import { emailReport, type ReportKind } from "@/lib/email";
import { trackEvent } from "@/lib/funnel";
import { cn } from "@/lib/utils";

export function EmailReportButton({ kind, id, className, compact, meLabel, shareLabel, shareNote }: {
  kind: ReportKind; id?: string | null; className?: string; compact?: boolean;
  /** Button text overrides, e.g. "Email me these investors" / "Send to my team". */
  meLabel?: string; shareLabel?: string; shareNote?: string;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = useState<"me" | "share" | null>(null);
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState("");
  const [err, setErr] = useState("");

  const send = async (who: "me" | "share") => {
    if (who === "share" && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(to.trim())) { setErr("Enter a valid email address."); return; }
    setBusy(who); setErr("");
    try {
      const r = await emailReport(kind, id, who === "share" ? to.trim() : undefined);
      trackEvent("report_emailed", { kind, shared: who === "share" });
      toast({ title: who === "share" ? `Sent to ${r.to}` : "Sent to your inbox", description: who === "me" ? r.to : undefined });
      if (who === "share") { setOpen(false); setTo(""); }
    } catch (e) {
      const m = (e as Error).message;
      if (who === "share") setErr(m); else toast({ title: m, variant: "destructive" });
    } finally { setBusy(null); }
  };

  return (
    <div className={cn("flex flex-wrap gap-2", className)} data-testid={`email-report-${kind}`}>
      <Button variant="outline" size="sm" className="min-h-[40px] gap-2" disabled={!!busy} onClick={() => send("me")}>
        {busy === "me" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} {meLabel ?? "Email me this"}
      </Button>
      <Button variant="ghost" size="sm" className="min-h-[40px] gap-2" disabled={!!busy} onClick={() => { setErr(""); setOpen(true); }}>
        <Send className="h-4 w-4" /> {shareLabel ?? (compact ? "Share" : "Send to a co-founder")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Send this report</DialogTitle>
            <DialogDescription>{shareNote ?? "To a co-founder, advisor or mentor. They get a short summary with your name on it."} You can send 3 a day.</DialogDescription>
          </DialogHeader>
          <Input type="email" inputMode="email" autoComplete="email" placeholder="their@email.com" value={to}
            onChange={(e) => setTo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send("share")} aria-label="Their email" />
          {err && <p className="text-sm text-destructive" role="alert">{err}</p>}
          <DialogFooter>
            <Button className="min-h-[44px] w-full sm:w-auto" disabled={busy === "share"} onClick={() => send("share")}>
              {busy === "share" ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null} Send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
