// ── One saved deal: the document, the terms, the numbers, the clauses, the asks ──
import { askConfirm } from "@/components/ui/confirm";
import { EmailReportButton } from "@/components/email/EmailReportButton";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Briefcase, Copy, FileText, Loader2, Mail, Printer, Scale, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { BuySheet } from "@/components/billing/BuySheet";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { DEFAULT_CAP_TABLE, EMPTY_TERMS, diffTerms, round, suggestedExits, type DealTerms } from "@/lib/deal-math";
import { checkClauses, topAsks, verdict } from "@/lib/deal-clauses";
import { dealLine, formatTerm, summaryHtml, TERM_LABEL } from "@/lib/deal-summary";
import { DEAL_COSTS, DealError, dealRoom, type AiClause, type Ask, type DealFile, type DealVersion } from "@/lib/deal-room";
import { TermsForm } from "./TermsForm";
import { DealNumbers } from "./DealNumbers";
import { ClauseReview } from "./ClauseReview";
import { DocumentInput } from "./DocumentInput";
import { PracticeCall } from "./PracticeCall";
import { ComparePanel, PlanPanel } from "./PlanAndCompare";
import { PricePanel } from "./PricePanel";

type Props = { initial: DealFile; onBack: () => void; onDeleted: () => void };

/** Drop blank veto lines (kept while typing) before anything is rated or saved. */
const clean = (t: DealTerms): DealTerms => ({ ...t, protective_provisions: t.protective_provisions?.map((s) => s.trim()).filter(Boolean) ?? t.protective_provisions });

export function DealWorkspace({ initial, onBack, onDeleted }: Props) {
  const { toast } = useToast();
  const [deal, setDeal] = useState<DealFile>(initial);
  const [versions, setVersions] = useState<DealVersion[]>([]);
  const [readKeys, setReadKeys] = useState<Set<string>>(new Set());
  const [reviewing, setReviewing] = useState(false);
  const [saved, setSaved] = useState<"saved" | "saving" | "error">("saved");
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [tone, setTone] = useState<"warm" | "firm">("warm");
  const [email, setEmail] = useState<{ subject: string; body: string } | null>(null);
  const [emailBusy, setEmailBusy] = useState(false);
  const first = useRef(true);

  useEffect(() => { dealRoom.versions(deal.id).then(setVersions).catch(() => setVersions([])); }, [deal.id]);

  // Autosave the founder's edits.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setSaved("saving");
    const h = setTimeout(() => {
      dealRoom.update(deal.id, {
        title: deal.title, path: deal.path, investor_name: deal.investor_name, crm_entry_id: deal.crm_entry_id, status: deal.status,
        terms: clean(deal.terms), cap_table: deal.cap_table, assumptions: deal.assumptions, compare_terms: deal.compare_terms,
      }).then(() => setSaved("saved")).catch(() => setSaved("error"));
    }, 700);
    return () => clearTimeout(h);
  }, [deal]);

  const patch = useCallback((p: Partial<DealFile>) => setDeal((d) => ({ ...d, ...p })), []);
  const [buyOpen, setBuyOpen] = useState(false);
  const fail = useCallback((e: DealError) => {
    if (e.code === "insufficient_credits") { setBuyOpen(true); return; }
    toast({
      title: "That didn't work",
      description: e.message, variant: "destructive",
    });
  }, [toast]);

  const terms = useMemo(() => clean(deal.terms), [deal.terms]);
  const cap = deal.cap_table ?? DEFAULT_CAP_TABLE;
  const nextPre = deal.assumptions.next_pre_money ?? null;
  const r = useMemo(() => round(terms, cap, nextPre), [terms, cap, nextPre]);
  const exits = deal.assumptions.exits?.length === 3 ? deal.assumptions.exits : suggestedExits(r, terms);
  const checks = useMemo(() => checkClauses(terms, cap), [terms, cap]);
  const v = verdict(checks);
  const suggested = topAsks(checks, 5);
  const chosen = picked ?? new Set(topAsks(checks, 3).map((k) => k.key));
  const asks: Ask[] = suggested.filter((k) => chosen.has(k.key)).map((k) => ({ title: k.title, value: k.value, ask: k.ask, trade: k.trade }));
  const latest = versions[0];
  const aiClauses: AiClause[] = latest?.clauses ?? [];
  const hasTerms = !!(terms.amount || terms.pre_money || terms.valuation_cap);

  const review = async (text: string, source: string) => {
    setReviewing(true);
    try {
      const res = await dealRoom.review(deal.id, text, source);
      setDeal((d) => ({ ...d, terms: { ...EMPTY_TERMS, ...res.terms }, latest_version: res.version, investor_name: d.investor_name || res.terms.investor_name || null }));
      setReadKeys(new Set(Object.entries(res.read).filter(([, x]) => x !== null && x !== undefined).map(([k]) => k)));
      setVersions(await dealRoom.versions(deal.id));
      setPicked(null);
      toast({ title: "Terms read", description: `${res.summary || "Check the terms below"}` });
    } catch (e) {
      fail(e instanceof DealError ? e : new DealError((e as Error).message, "unavailable"));
    } finally { setReviewing(false); }
  };

  const writeEmail = async () => {
    setEmailBusy(true);
    try { setEmail(await dealRoom.counter(deal.id, asks, tone)); }
    catch (e) { fail(e instanceof DealError ? e : new DealError((e as Error).message, "unavailable")); }
    finally { setEmailBusy(false); }
  };

  const printSummary = () => {
    const w = window.open("", "_blank");
    if (!w) { toast({ title: "Allow pop-ups to print the summary", variant: "destructive" }); return; }
    w.document.write(summaryHtml({ title: deal.title, investor: deal.investor_name, terms, cap, exits, nextPreMoney: nextPre }));
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  };

  const remove = async () => {
    if (!(await askConfirm({ title: `Delete "${deal.title}"?`, body: "All its versions go too.", action: "Delete deal" }))) return;
    try { await dealRoom.remove(deal.id); onDeleted(); } catch (e) { fail(e as DealError); }
  };

  return (
    <div className="space-y-5" data-testid="deal-workspace">
      <BuySheet open={buyOpen} need="termsheet" onClose={() => setBuyOpen(false)} />
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="h-4 w-4 mr-1" />My deals</Button>
        <span className="ml-auto text-xs text-muted-foreground">{saved === "saving" ? "Saving…" : saved === "error" ? "Not saved — check your connection" : "Saved"}</span>
      </div>
      <Card className="p-4 space-y-3">
        <div className="grid sm:grid-cols-[2fr_1fr_auto] gap-3 items-end">
          <div className="space-y-1">
            <label htmlFor="deal-title" className="text-xs font-semibold text-muted-foreground">Deal name</label>
            <Input id="deal-title" value={deal.title} onChange={(e) => patch({ title: e.target.value.slice(0, 160) })} />
          </div>
          <InvestorPicker name={deal.investor_name} crmId={deal.crm_entry_id} onPick={(name, id) => patch({ investor_name: name, crm_entry_id: id })} />
          <select aria-label="Deal status" className="h-10 rounded-md border bg-background px-2 text-sm" value={deal.status} onChange={(e) => patch({ status: e.target.value as DealFile["status"] })}>
            <option value="open">Negotiating</option><option value="signed">Signed</option><option value="declined">Declined</option>
          </select>
        </div>
        <div className="flex gap-1 rounded-lg bg-secondary/40 p-1 w-fit">
          {([["plan", "Planning my raise"], ["review", "Reviewing a term sheet"], ["compare", "Comparing offers"]] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => patch({ path: k, ...(k === "compare" && !deal.compare_terms ? { compare_terms: { ...terms, investor_name: null } } : {}) })}
              className={cn("px-3 py-1.5 rounded-md text-xs font-semibold", deal.path === k ? "bg-card shadow-sm" : "text-muted-foreground")}>{l}</button>
          ))}
        </div>
      </Card>

      {/* One-line verdict */}
      {hasTerms && (
        <Card className={cn("p-4 border-l-4", v.tone === "good" ? "border-l-emerald-500" : v.tone === "mixed" ? "border-l-amber-500" : "border-l-red-500")} data-testid="deal-verdict">
          <p className="text-sm font-semibold">{dealLine(terms)}</p>
          <p className="text-xs text-muted-foreground mt-1">{v.text}</p>
        </Card>
      )}

      {deal.path === "plan" && (
        <PlanPanel terms={terms} assumptions={deal.assumptions} onAssumptions={(a) => patch({ assumptions: a })}
          onUseAmount={(n) => patch({ terms: { ...deal.terms, amount: n } })} />
      )}
      {deal.path === "plan" && (
        <PricePanel terms={terms} cap={cap} saved={deal.assumptions?.pricing}
          onSave={(pr) => patch({ assumptions: { ...deal.assumptions, pricing: pr } })}
          onApply={(t) => patch({ terms: { ...deal.terms, ...t } })} />
      )}

      {deal.path !== "plan" && (
        <Section icon={FileText} title={deal.latest_version ? `The document (version ${deal.latest_version})` : "The term sheet"}
          sub={deal.latest_version ? "Got a new version from the investor? Read it and we'll show what changed." : "Upload it, paste it, or pick it from your Vault. We read the terms; you check them."}>
          <DocumentInput busy={reviewing} again={deal.latest_version > 0} cost={deal.latest_version > 0 ? DEAL_COSTS.review_again : DEAL_COSTS.review} onSubmit={review} />
          {versions.length > 0 && <Versions versions={versions} currency={terms.currency} />}
          {deal.latest_version > 0 && <EmailReportButton kind="deal" id={deal.id} />}
        </Section>
      )}

      <Section icon={Scale} title={deal.path === "plan" ? "The deal you're planning" : "The terms"} sub={readKeys.size ? "Highlighted fields were read from the document — check them against it." : "Fill in what you know; leave the rest blank."}>
        <TermsForm terms={deal.terms} onChange={(t) => patch({ terms: t })} highlight={readKeys} />
      </Section>

      {deal.path === "compare" && deal.compare_terms && (
        <ComparePanel a={terms} b={clean({ ...EMPTY_TERMS, ...deal.compare_terms })} cap={cap} exits={exits} nextPreMoney={nextPre} onB={(t) => patch({ compare_terms: t })} />
      )}

      <DealNumbers terms={terms} cap={cap} r={r} exits={exits} assumptions={deal.assumptions}
        onCap={(c) => patch({ cap_table: c })} onAssumptions={(a) => patch({ assumptions: a })} />

      {deal.path !== "plan" && (hasTerms || aiClauses.length > 0) && (
        <Section icon={Scale} title="Clause by clause" sub="Ratings come from the numbers and market norms, not opinion. Tap a clause for what it means and what's normal.">
          <ClauseReview checks={checks} aiClauses={aiClauses} missing={latest?.missing ?? []} />
        </Section>
      )}

      {deal.path !== "plan" && hasTerms && (
        <Section icon={Mail} title="Your asks" sub="Ask for two or three things, not ten. Each comes with a fair trade so the investor can say yes.">
          {suggested.length === 0 ? <p className="text-xs text-muted-foreground">Nothing worth pushing back on — these terms look standard. Focus the conversation on timing and next steps.</p> : (
            <div className="space-y-2">
              {suggested.map((k) => (
                <label key={k.key} className="flex items-start gap-2 rounded-lg border p-2 text-xs cursor-pointer">
                  <input type="checkbox" className="mt-0.5" checked={chosen.has(k.key)}
                    onChange={(e) => { const s = new Set(chosen); if (e.target.checked) s.add(k.key); else s.delete(k.key); setPicked(s); }} />
                  <span><b>{k.title}</b> — {k.ask}{k.trade && <span className="text-muted-foreground"> Trade: {k.trade}</span>}</span>
                </label>
              ))}
            </div>
          )}
          {asks.length > 0 && (
            <div className="space-y-4 pt-2">
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-muted-foreground">1 · Practise the conversation</h4>
                <PracticeCall dealId={deal.id} asks={asks} investor={deal.investor_name || ""} onError={fail} />
              </div>
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-muted-foreground">2 · Send a counter</h4>
                <div className="flex flex-wrap items-center gap-2">
                  <select aria-label="Tone" className="h-9 rounded-md border bg-background px-2 text-xs" value={tone} onChange={(e) => setTone(e.target.value as "warm" | "firm")}>
                    <option value="warm">Warm</option><option value="firm">Friendly but firm</option>
                  </select>
                  <Button type="button" size="sm" variant="outline" disabled={emailBusy} onClick={writeEmail}>
                    {emailBusy ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Mail className="h-4 w-4 mr-1" />}Draft the email
                  </Button>
                  <span className="text-xs text-muted-foreground">free</span>
                </div>
                {email && (
                  <Card className="p-3 space-y-2 text-xs" data-testid="counter-email">
                    <p><b>Subject:</b> {email.subject}</p>
                    <p className="whitespace-pre-wrap">{email.body}</p>
                    <div className="flex gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => { navigator.clipboard?.writeText(`${email.subject}\n\n${email.body}`); toast({ title: "Copied" }); }}><Copy className="h-3.5 w-3.5 mr-1" />Copy</Button>
                      <Button type="button" size="sm" variant="outline" asChild>
                        <a href={`mailto:?subject=${encodeURIComponent(email.subject)}&body=${encodeURIComponent(email.body)}`}><Mail className="h-3.5 w-3.5 mr-1" />Open in email</a>
                      </Button>
                    </div>
                  </Card>
                )}
              </div>
            </div>
          )}
        </Section>
      )}

      {/* Next steps */}
      <Section icon={Briefcase} title="Next steps">
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={printSummary} disabled={!hasTerms}><Printer className="h-4 w-4 mr-1" />One-page summary (print / PDF)</Button>
          <Button type="button" size="sm" variant="outline" asChild><Link to="/advisors?q=legal">Get a lawyer to check this</Link></Button>
          {deal.crm_entry_id && <Button type="button" size="sm" variant="outline" asChild><Link to="/crm">Open {deal.investor_name || "investor"} in my CRM</Link></Button>}
          <Button type="button" size="sm" variant="outline" asChild><Link to="/simulation">Practise the pitch with this investor type</Link></Button>
          <Button type="button" size="sm" variant="ghost" className="text-red-600 ml-auto" onClick={remove}><Trash2 className="h-4 w-4 mr-1" />Delete deal</Button>
        </div>
      </Section>
    </div>
  );
}

function Section({ icon: Icon, title, sub, children }: { icon: typeof FileText; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <Card className="p-4 space-y-3">
      <div>
        <h3 className="text-sm font-semibold flex items-center gap-2"><Icon className="h-4 w-4 text-primary" />{title}</h3>
        {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
      </div>
      {children}
    </Card>
  );
}

function Versions({ versions, currency }: { versions: DealVersion[]; currency: string }) {
  const [a, b] = versions; // newest first
  const changes = a && b ? diffTerms(b.terms, a.terms).filter((d) => TERM_LABEL[d.key]) : [];
  return (
    <div className="space-y-2 border-t pt-3">
      <h4 className="text-xs font-semibold text-muted-foreground">Versions</h4>
      <ul className="text-xs space-y-1">
        {versions.map((x) => (
          <li key={x.id} className="flex gap-2"><b>v{x.version}</b><span className="truncate">{x.source_name || "Document"}</span>
            <span className="text-muted-foreground ml-auto shrink-0">{x.created_at ? new Date(x.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""}</span></li>
        ))}
      </ul>
      {b && (
        <div data-testid="version-diff">
          <p className="text-xs font-semibold mb-1">What changed from v{b.version} to v{a.version}</p>
          {changes.length === 0 ? <p className="text-xs text-muted-foreground">No change to the terms we track.</p> : (
            <table className="w-full text-xs"><tbody>
              {changes.map((d) => (
                <tr key={d.key} className="border-t border-border/40">
                  <td className="py-1 font-semibold">{TERM_LABEL[d.key]}</td>
                  <td className="text-muted-foreground line-through">{formatTerm(d.key, d.before, currency)}</td>
                  <td className="font-semibold">{formatTerm(d.key, d.after, currency)}</td>
                </tr>
              ))}
            </tbody></table>
          )}
        </div>
      )}
    </div>
  );
}

interface CrmRow { id: string; name: string; organization?: string }
function InvestorPicker({ name, crmId, onPick }: { name: string | null; crmId: string | null; onPick: (name: string | null, id: string | null) => void }) {
  const [rows, setRows] = useState<CrmRow[] | null>(null);
  useEffect(() => {
    let live = true;
    apiClient.get<CrmRow[]>("/crm/investors").then((r) => { if (live) setRows(Array.isArray(r) ? r : []); }).catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, []);
  return (
    <div className="space-y-1">
      <label htmlFor="deal-investor" className="text-xs font-semibold text-muted-foreground">Investor</label>
      <Input id="deal-investor" list="deal-crm-investors" value={name ?? ""} placeholder={rows?.length ? "Type or pick from your CRM" : "Who sent it?"}
        onChange={(e) => {
          const val = e.target.value;
          const hit = rows?.find((x) => x.name === val || `${x.name} (${x.organization})` === val);
          onPick(hit ? hit.name : val || null, hit ? hit.id : val === name ? crmId : null);
        }} />
      <datalist id="deal-crm-investors">
        {(rows ?? []).map((x) => <option key={x.id} value={x.name}>{x.organization}</option>)}
      </datalist>
      {crmId && <p className="text-xs text-emerald-600">Linked to your CRM</p>}
    </div>
  );
}
