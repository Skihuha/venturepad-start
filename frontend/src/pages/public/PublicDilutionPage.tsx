// ── /tools/dilution-calculator (public) ──────────────────────────────────────
// The Deal Room's own maths (lib/deal-math.ts), no account needed; nothing typed is sent.
import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AnswerHead, NextStep, Wrap } from "@/components/public/blocks";
import { EMPTY_TERMS, round } from "@/lib/deal-math";
import { usd } from "@/lib/market-explorer";

const pct = (n: number) => `${(n * 100).toFixed(1).replace(/\.0$/, "")}%`;
const num = (s: string) => { const n = Number(s.replace(/[,\s$]/g, "")); return Number.isFinite(n) && n >= 0 ? n : 0; };

function Field({ id, label, value, set, hint }: { id: string; label: string; value: string; set: (v: string) => void; hint?: string }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} inputMode="decimal" className="h-11" value={value} onChange={(e) => set(e.target.value)} aria-describedby={hint ? `${id}-hint` : undefined} />
      {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export default function PublicDilutionPage() {
  const [kind, setKind] = useState<"safe" | "equity">("safe");
  const [amount, setAmount] = useState("500000");
  const [cap, setCap] = useState("5000000");
  const [pre, setPre] = useState("4500000");
  const [founders, setFounders] = useState("90");
  const [pool, setPool] = useState("10");
  const f = num(founders), p = num(pool), over = f + p > 100;
  const r = round({ ...EMPTY_TERMS, instrument: kind, amount: num(amount), valuation_cap: kind === "safe" ? num(cap) : null, pre_money: kind === "equity" ? num(pre) : null },
    { founders: f, pool: p, investors: Math.max(0, 100 - f - p) });
  const tooBig = kind === "safe" && num(cap) > 0 && num(amount) >= num(cap);
  const rows: [string, number, number][] = [["Founders", f / 100, r.founders], ["Option pool", p / 100, r.pool], ["Earlier investors", Math.max(0, 100 - f - p) / 100, r.priorInvestors], ["New investor", 0, r.newInvestor]];
  return (
    <Wrap testid="public-dilution">
      <AnswerHead title="Dilution calculator: how much of your company will you keep?"
        answer="Put in what you're raising and the valuation. For a post-money SAFE, the investor's share is the amount divided by the valuation cap: $500,000 on a $5M cap is 10%." />
      <Card className="p-5 space-y-5">
        <div className="flex gap-2" role="group" aria-label="Kind of investment">
          <Button variant={kind === "safe" ? "default" : "outline"} aria-pressed={kind === "safe"} className="h-11" onClick={() => setKind("safe")}>SAFE</Button>
          <Button variant={kind === "equity" ? "default" : "outline"} aria-pressed={kind === "equity"} className="h-11" onClick={() => setKind("equity")}>Priced round</Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="dc-amount" label="Amount you're raising ($)" value={amount} set={setAmount} />
          {kind === "safe" ? <Field id="dc-cap" label="Post-money valuation cap ($)" value={cap} set={setCap} /> : <Field id="dc-pre" label="Pre-money valuation ($)" value={pre} set={setPre} />}
          <Field id="dc-founders" label="Founders own today (%)" value={founders} set={setFounders} />
          <Field id="dc-pool" label="Option pool today (%)" value={pool} set={setPool} hint="Whatever is left belongs to earlier investors." />
        </div>
        <div aria-live="polite" data-testid="dilution-result">
          {over ? <p className="text-sm">Founders and pool add up to more than 100%.</p>
            : tooBig ? <p className="text-sm">The amount has to be smaller than the valuation cap.</p>
            : !r.ok ? <p className="text-sm">{r.reason}</p> : (
            <div className="space-y-3">
              <p className="text-lg font-semibold">Founders go from {pct(f / 100)} to {pct(r.founders)}. The new investor gets {pct(r.newInvestor)}.</p>
              <table className="w-full text-sm"><thead><tr className="text-left text-muted-foreground"><th className="py-2 font-medium">Who</th><th className="py-2 font-medium">Before</th><th className="py-2 font-medium">After</th></tr></thead>
                <tbody>{rows.filter(([, a, b]) => a > 0 || b > 0).map(([l, a, b]) => <tr key={l} className="border-t border-border/50"><td className="py-3">{l}</td><td className="py-3 tabular-nums">{pct(a)}</td><td className="py-3 tabular-nums">{pct(b)}</td></tr>)}</tbody></table>
              {kind === "equity" && r.postMoney && <p className="text-sm text-muted-foreground">Post-money valuation: {usd(r.postMoney)}.</p>}
            </div>
          )}
        </div>
      </Card>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">How the sums work</h2>
        <ul className="list-disc pl-5 space-y-2 leading-relaxed">
          <li><strong>Post-money SAFE:</strong> investor's share = amount ÷ valuation cap. It turns into shares at your next priced round, and that round dilutes you again.</li>
          <li><strong>Priced round:</strong> investor's share = amount ÷ (pre-money valuation + amount). $500,000 at $4.5M pre-money is also 10%.</li>
          <li><strong>Everyone else shrinks by the same proportion.</strong> If the investor gets 10%, a founder with 90% ends with 81%.</li>
        </ul>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">What this leaves out</h2>
        <p className="leading-relaxed">A discount without a cap, pre-money SAFEs, convertible notes with interest, and a pool increase agreed before the round. VenturePrep's <Link to="/tools/deal-room" className="underline">Deal Room</Link> handles those and reads your term sheet. This is a guide, not legal or financial advice.</p>
      </section>
      <p><Link to="/seed-round-size" className="underline inline-flex min-h-10 items-center">How big is a seed round in Africa?</Link></p>
      <NextStep line="Got your number? See who writes cheques for startups like yours." />
    </Wrap>
  );
}
