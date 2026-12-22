// ── Investor viewer extras: round card, verified revenue, team sharing, tracking notice ──
import { useState } from "react";
import { BadgeCheck, Banknote, Check, Copy, Eye, Loader2, UsersRound, X } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { dataroom, RoomError, type Room } from "@/lib/dataroom";
import { RevenueBars } from "./RevenueBars";
import { appUrl } from "@/lib/auth-redirect";

const ROUND_LABELS: Array<[keyof NonNullable<Room["round"]>, string]> = [
  ["amount", "Raising"], ["instrument", "Instrument"], ["valuation", "Valuation / cap"], ["min_ticket", "Minimum ticket"],
  ["committed", "Committed"], ["close_date", "Target close"], ["lead", "Lead"],
];

export function RoundCardView({ round, accent }: { round: NonNullable<Room["round"]>; accent: string | null }) {
  const rows = ROUND_LABELS.filter(([k]) => round[k]);
  return (
    <Card className="p-4 space-y-3" style={accent ? { borderColor: `${accent}55` } : undefined}>
      <p className="text-sm font-semibold flex items-center gap-1.5"><Banknote className="h-4 w-4 text-primary" /> The round</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        {rows.map(([k, label]) => (
          <div key={k}>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
            <dd className="text-sm font-semibold">{round[k]}</dd>
          </div>
        ))}
      </dl>
      {round.use_of_funds && <p className="text-xs text-muted-foreground"><span className="font-medium text-foreground">Use of funds: </span>{round.use_of_funds}</p>}
    </Card>
  );
}

export function VerifiedRevenueView({ v }: { v: NonNullable<Room["verified"]> }) {
  const fmt = (d: string) => new Date(d).toLocaleDateString(undefined, { month: "short", year: "numeric" });
  return (
    <Card className="p-4 space-y-3 border-emerald-500/30">
      <div>
        <p className="text-sm font-semibold flex items-center gap-1.5"><BadgeCheck className="h-4 w-4 text-emerald-500" /> Revenue verified via {v.provider === "paystack" ? "Paystack" : v.provider}</p>
        <p className="text-xs text-muted-foreground">
          Monthly totals of successful payments, read directly from the payment provider on {new Date(v.verified_at).toLocaleDateString()} ({fmt(v.period_start)} – {fmt(v.period_end)}). Not typed in by the founder.
        </p>
      </div>
      <RevenueBars monthly={v.monthly} />
    </Card>
  );
}

/** "Share with my team": a colleague gets a named link of their own (so the founder sees a partner read, not a leak). */
export function InviteDialog({ who, onClose }: { who: { token: string; vt: string }; onClose: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ url: string; emailed: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { setDone(await dataroom.invite(who, email.trim(), name.trim())); }
    catch (err) { setError(err instanceof RoomError ? err.message : "Couldn't create the link."); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><UsersRound className="h-5 w-5" /> Share with my team</DialogTitle>
          <DialogDescription>Your colleague gets their own link, so you don't have to forward yours. The founder will see that you shared it.</DialogDescription>
        </DialogHeader>
        {done ? (
          <div className="space-y-3">
            <p className="text-sm">{done.emailed ? `We emailed the link to ${email}. You can also send it yourself:` : "Send them this link:"}</p>
            <div className="flex gap-2">
              <Input readOnly value={done.url} className="text-xs" onFocus={(e) => e.target.select()} />
              <Button aria-label={copied ? "Copied" : "Copy link"} onClick={() => navigator.clipboard.writeText(done.url).then(() => setCopied(true))}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}</Button>
            </div>
            <Button className="w-full" variant="secondary" onClick={onClose}>Done</Button>
          </div>
        ) : (
          <form onSubmit={send} className="space-y-3">
            <div><Label htmlFor="inv-name" className="text-xs">Their name</Label><Input id="inv-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Bola Ade" /></div>
            <div><Label htmlFor="inv-email" className="text-xs">Their email</Label><Input id="inv-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="bola@fund.com" /></div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full" disabled={busy || !email.includes("@")}>{busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Create their link</Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Tells investors, once per link and device, that reading is visible to the founder. */
export function TrackingNotice({ token }: { token: string }) {
  const key = `dataroom:notice:${token}`;
  const [shown, setShown] = useState(() => { try { return !localStorage.getItem(key); } catch { return true; } });
  if (!shown) return null;
  const dismiss = () => { try { localStorage.setItem(key, "1"); } catch { /* private mode */ } setShown(false); };
  return (
    <div role="status" className="fixed bottom-3 left-3 right-3 sm:right-auto sm:max-w-sm z-40 rounded-lg border border-border bg-card/95 backdrop-blur shadow-lg p-3 text-xs flex items-start gap-2">
      <Eye className="h-4 w-4 shrink-0 mt-px text-muted-foreground" />
      <p className="flex-1">The founder can see which pages you view and for how long. Nobody else can. <a href={appUrl("/dataroom-privacy")} target="_blank" rel="noreferrer" className="underline">Privacy notice</a></p>
      <button onClick={dismiss} aria-label="Dismiss" className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
    </div>
  );
}
