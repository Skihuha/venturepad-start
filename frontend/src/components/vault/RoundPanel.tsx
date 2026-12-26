// ── The round card (what investors ask first) and verified revenue ───────────
import { askConfirm } from "@/components/ui/confirm";
import { useEffect, useState } from "react";
import { BadgeCheck, Banknote, Loader2, ShieldCheck, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  deleteVerification, latestVerification, verifyRevenue, type Room, type RoundCard, type Verification,
} from "@/lib/vault-api";
import { ToggleRow, errMsg, fmtDate } from "./common";
import { RevenueBars } from "@/components/dataroom/RevenueBars";

const FIELDS: Array<{ key: keyof RoundCard; label: string; placeholder: string }> = [
  { key: "amount", label: "Raising", placeholder: "$1.5M" },
  { key: "instrument", label: "Instrument", placeholder: "SAFE, equity, convertible note…" },
  { key: "valuation", label: "Valuation or cap", placeholder: "$8M post-money cap" },
  { key: "min_ticket", label: "Minimum ticket", placeholder: "$25k" },
  { key: "committed", label: "Committed so far", placeholder: "$600k" },
  { key: "close_date", label: "Target close", placeholder: "March 2027" },
  { key: "lead", label: "Lead investor", placeholder: "Leading: Savannah Ventures (or 'Open')" },
];

export function RoundPanel({ room, onSave }: { room: Room; onSave: (p: Partial<Pick<Room, "round" | "show_verified">>) => Promise<void> }) {
  const [round, setRound] = useState<RoundCard>(room.round ?? {});
  const [busy, setBusy] = useState(false);
  useEffect(() => { setRound(room.round ?? {}); }, [room.id, room.round]);
  const save = async () => { setBusy(true); try { await onSave({ round }); } finally { setBusy(false); } };
  const dirty = JSON.stringify(round) !== JSON.stringify(room.round ?? {});

  return (
    <div className="space-y-6 pt-2">
      <div className="space-y-3">
        <div>
          <p className="font-semibold text-sm flex items-center gap-1.5"><Banknote className="h-4 w-4 text-primary" /> The round</p>
          <p className="text-xs text-muted-foreground">Shown at the top of the room. It's the first thing every investor looks for. The numbers check in Checks compares it with your deck.</p>
        </div>
        <div className="grid sm:grid-cols-2 gap-2">
          {FIELDS.map((f) => (
            <div key={f.key}>
              <Label className="text-xs">{f.label}</Label>
              <Input aria-label={f.label} value={round[f.key] ?? ""} placeholder={f.placeholder} maxLength={80}
                onChange={(e) => setRound((r) => ({ ...r, [f.key]: e.target.value }))} />
            </div>
          ))}
        </div>
        <div>
          <Label htmlFor="round-panel-use-of-funds" className="text-xs">Use of funds</Label>
          <Textarea id="round-panel-use-of-funds" rows={2} maxLength={400} value={round.use_of_funds ?? ""} placeholder="40% engineering, 35% growth in Kenya and Uganda, 25% working capital"
            onChange={(e) => setRound((r) => ({ ...r, use_of_funds: e.target.value }))} />
        </div>
        <Button size="sm" onClick={save} disabled={busy || !dirty}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}Save round card</Button>
      </div>

      <div className="border-t border-border/50 pt-5">
        <VerifiedRevenue showInRoom={room.show_verified !== false} onToggle={(v) => onSave({ show_verified: v })} />
      </div>
    </div>
  );
}

export function VerifiedRevenue({ showInRoom, onToggle }: { showInRoom: boolean; onToggle: (v: boolean) => void }) {
  const { toast } = useToast();
  const [v, setV] = useState<Verification | null | undefined>(undefined);
  const [key, setKey] = useState("");
  const [months, setMonths] = useState(6);
  const [busy, setBusy] = useState(false);
  useEffect(() => { latestVerification().then(setV).catch(() => setV(null)); }, []);

  const run = async () => {
    setBusy(true);
    try { setV(await verifyRevenue(key.trim(), months)); setKey(""); toast({ title: "Revenue verified", description: "Investors now see the verified badge in your rooms." }); }
    catch (e) { toast({ variant: "destructive", title: "Couldn't verify", description: errMsg(e) }); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (!v || !(await askConfirm({ title: "Remove the verified revenue from your rooms?", action: "Remove" }))) return;
    try { await deleteVerification(v.id); setV(null); } catch (e) { toast({ variant: "destructive", title: errMsg(e) }); }
  };

  return (
    <div className="space-y-3">
      <div>
        <p className="font-semibold text-sm flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-emerald-500" /> Verified revenue</p>
        <p className="text-xs text-muted-foreground">Numbers in a deck are claims. Connect Paystack once and investors see your monthly revenue marked as verified, straight from the source.</p>
      </div>
      {v === undefined ? <Loader2 className="h-4 w-4 animate-spin" /> : v ? (
        <Card className="p-3 space-y-2">
          <p className="text-sm font-medium flex items-center gap-1.5"><BadgeCheck className="h-4 w-4 text-emerald-500" /> Verified via Paystack on {fmtDate(v.verified_at)}</p>
          <RevenueBars monthly={v.monthly} />
          <div className="flex flex-wrap items-center gap-2">
            <ToggleRow label="Show in this room" checked={showInRoom} onChange={onToggle} />
            <Button size="sm" variant="ghost" className="ml-auto text-destructive" onClick={remove}><Trash2 className="h-3.5 w-3.5 mr-1" /> Remove</Button>
          </div>
          <p className="text-xs text-muted-foreground">Investors see it for 120 days, then it's hidden until you verify again: old proof is worse than none.</p>
        </Card>
      ) : null}
      <Card className="p-3 space-y-2">
        <p className="text-xs">{v ? "Verify again with the latest months:" : "Paste your Paystack live secret key (Settings → API Keys & Webhooks)."} We use it once to read monthly totals, and never store it. Customer details are never read.</p>
        <div className="flex flex-wrap gap-2">
          <Input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk_live_…" className="flex-1 min-w-[200px]" />
          <select value={months} onChange={(e) => setMonths(Number(e.target.value))} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
            {[3, 6, 12].map((m) => <option key={m} value={m}>Last {m} months</option>)}
          </select>
          <Button onClick={run} disabled={busy || !key.trim().startsWith("sk_")}>{busy && <Loader2 className="h-4 w-4 animate-spin mr-1" />}Verify</Button>
        </div>
        <p className="text-xs text-muted-foreground">Bank-statement verification (Mono, Okra) and Flutterwave are next.</p>
      </Card>
    </div>
  );
}
