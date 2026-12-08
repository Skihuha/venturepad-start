// ── The deal's terms, editable. What the AI read lands here for the founder to confirm. ──
import { createContext, useContext, useState } from "react";
import { ChevronDown, ChevronUp, HelpCircle } from "@/components/icons";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { DealTerms, Instrument } from "@/lib/deal-math";
import { INSTRUMENT_LABEL, TERM_LABEL } from "@/lib/deal-summary";
import { EXPLAIN, exampleMoney } from "@/lib/deal-explain";

const CurrencyCtx = createContext("USD");

type Props = { terms: DealTerms; onChange: (t: DealTerms) => void; highlight?: Set<string>; idPrefix?: string };

const CURRENCIES = ["USD", "KES", "NGN", "ZAR", "EGP", "GHS", "RWF", "UGX", "TZS", "EUR", "GBP"];

export function TermsForm({ terms, onChange, highlight, idPrefix = "t" }: Props) {
  const [more, setMore] = useState(false);
  const set = <K extends keyof DealTerms>(k: K, v: DealTerms[K]) => onChange({ ...terms, [k]: v });
  const i = terms.instrument;
  const conv = i === "safe" || i === "note";

  const num = (k: keyof DealTerms, hint?: string) => (
    <Field k={k} hint={hint} highlight={highlight} id={`${idPrefix}-${k}`}>
      <Input id={`${idPrefix}-${k}`} type="number" inputMode="decimal" min={0}
        value={typeof terms[k] === "number" ? String(terms[k]) : ""}
        onChange={(e) => set(k, (e.target.value === "" ? null : Number(e.target.value)) as never)} />
    </Field>
  );
  const bool = (k: keyof DealTerms) => (
    <Field k={k} highlight={highlight} id={`${idPrefix}-${k}`}>
      <select id={`${idPrefix}-${k}`} className={selectCls} value={terms[k] === true ? "yes" : terms[k] === false ? "no" : ""}
        onChange={(e) => set(k, (e.target.value === "" ? null : e.target.value === "yes") as never)}>
        <option value="">Not stated</option><option value="yes">Yes</option><option value="no">No</option>
      </select>
    </Field>
  );
  const text = (k: keyof DealTerms, placeholder?: string) => (
    <Field k={k} highlight={highlight} id={`${idPrefix}-${k}`}>
      <Input id={`${idPrefix}-${k}`} value={(terms[k] as string | null) ?? ""} placeholder={placeholder}
        onChange={(e) => set(k, (e.target.value || null) as never)} />
    </Field>
  );

  return (
    <CurrencyCtx.Provider value={terms.currency || "USD"}>
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Field k="instrument" highlight={highlight} id={`${idPrefix}-instrument`}>
          <select id={`${idPrefix}-instrument`} className={selectCls} value={i} onChange={(e) => set("instrument", e.target.value as Instrument)}>
            {(Object.keys(INSTRUMENT_LABEL) as Instrument[]).map((x) => <option key={x} value={x}>{INSTRUMENT_LABEL[x]}</option>)}
          </select>
        </Field>
        <Field k="currency" highlight={highlight} id={`${idPrefix}-currency`}>
          <select id={`${idPrefix}-currency`} className={selectCls} value={terms.currency || "USD"} onChange={(e) => set("currency", e.target.value)}>
            {[...new Set([terms.currency || "USD", ...CURRENCIES])].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
        {num("amount", "The money coming in")}
        {i === "equity" && num("pre_money", "What the company is valued at before the money")}
        {conv && num("valuation_cap", "The highest valuation it converts at")}
        {conv && (
          <Field k="cap_type" highlight={highlight} id={`${idPrefix}-cap_type`}>
            <select id={`${idPrefix}-cap_type`} className={selectCls} value={terms.cap_type ?? "post"} onChange={(e) => set("cap_type", e.target.value as "post" | "pre")}>
              <option value="post">Post-money (standard SAFE)</option><option value="pre">Pre-money</option>
            </select>
          </Field>
        )}
        {conv && num("discount_pct")}
        {(i === "note" || i === "loan") && num("interest_pct")}
        {(i === "note" || i === "loan") && num("term_months")}
        {i === "equity" && num("option_pool_pct", "Target pool after the round")}
        {i === "equity" && bool("pool_pre_money")}
        {i === "equity" && num("liq_pref_multiple", "1 = they get their money back first")}
        {i === "equity" && bool("participating")}
        {i === "loan" && text("security", "e.g. company assets, personal guarantee")}
      </div>

      <button type="button" onClick={() => setMore((m) => !m)} className="flex items-center gap-1 text-xs font-bold text-primary">
        {more ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        {more ? "Fewer terms" : "More terms (board, vesting, vetoes, structure…)"}
      </button>

      {more && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {text("investor_name")}
          {conv && bool("mfn")}
          {bool("pro_rata")}
          {i === "equity" && terms.participating && num("participation_cap", "e.g. 3 = capped at 3x")}
          {i === "equity" && (
            <Field k="anti_dilution" highlight={highlight} id={`${idPrefix}-anti_dilution`}>
              <select id={`${idPrefix}-anti_dilution`} className={selectCls} value={terms.anti_dilution ?? ""} onChange={(e) => set("anti_dilution", (e.target.value || null) as DealTerms["anti_dilution"])}>
                <option value="">Not stated</option><option value="none">None</option><option value="broad_wa">Broad-based weighted average</option>
                <option value="narrow_wa">Narrow-based weighted average</option><option value="full_ratchet">Full ratchet</option>
              </select>
            </Field>
          )}
          {i === "equity" && num("board_investor")}
          {i === "equity" && num("board_founder")}
          {i === "equity" && num("board_independent")}
          {num("vesting_months")}
          {num("vesting_cliff_months")}
          {num("vesting_credit_months", "Time already served that counts")}
          {i === "equity" && num("dividends_pct")}
          {i === "equity" && bool("cumulative_dividends")}
          {i === "equity" && bool("redemption")}
          {i === "equity" && terms.redemption && num("redemption_years")}
          {i === "equity" && bool("drag_along")}
          {num("no_shop_days")}
          {text("governing_law", "e.g. Kenya, Delaware")}
          {text("holding_company", "e.g. Delaware C-Corp, Mauritius")}
          <div className="col-span-2 sm:col-span-3">
            <Field k="protective_provisions" highlight={highlight} id={`${idPrefix}-pp`} hint="One per line: decisions the investor must approve">
              <Textarea id={`${idPrefix}-pp`} rows={3} value={(terms.protective_provisions ?? []).join("\n")}
                onChange={(e) => set("protective_provisions", e.target.value.split("\n").map((s) => s.trimStart()).filter((s, n, a) => s || n === a.length - 1))} />
            </Field>
          </div>
        </div>
      )}
    </div>
    </CurrencyCtx.Provider>
  );
}

const selectCls = "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm";

function Field({ k, hint, children, highlight, id }: { k: keyof DealTerms; hint?: string; children: React.ReactNode; highlight?: Set<string>; id: string }) {
  const hi = highlight?.has(k);
  const [open, setOpen] = useState(false);
  const currency = useContext(CurrencyCtx);
  const ex = EXPLAIN[k];
  return (
    <div className={cn("space-y-1 rounded-md", hi && "ring-2 ring-amber-400/60 ring-offset-2 ring-offset-background")}>
      <div className="flex items-center gap-1">
        <Label htmlFor={id} className="text-[11px] font-bold text-muted-foreground">{TERM_LABEL[k] ?? k}{hi && <span className="ml-1 text-amber-600">· read from document</span>}</Label>
        {ex && (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-label={`Explain ${TERM_LABEL[k] ?? k}`} aria-expanded={open}
            className="text-muted-foreground hover:text-primary" data-testid={`explain-${k}`}><HelpCircle className="h-3.5 w-3.5" /></button>
        )}
      </div>
      {children}
      {hint && <p className="text-[10px] text-muted-foreground leading-snug">{hint}</p>}
      {open && ex && (
        <div className="rounded-md border border-primary/20 bg-primary/5 p-2 text-[11px] leading-snug space-y-1" data-testid="explain-card">
          <p>{ex.plain}</p>
          <p><b>Example:</b> {ex.example((usd) => exampleMoney(usd, currency))}</p>
          {ex.watch && <p className="text-amber-700 dark:text-amber-400"><b>Watch out:</b> {ex.watch}</p>}
        </div>
      )}
    </div>
  );
}
