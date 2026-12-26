// ── Investor dashboard panels ────────────────────────────────────────────────
// FundCard: claim your fund's directory entry and correct it.
// LookingForYou: how many founders were matched to / are tracking your fund.
// DealFlowCard: opted-in founders ranked against your thesis (anonymous), intro requests.
// SentRequests: your intro requests; accepted ones show the founder's name and email.
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, CheckCircle2, Clock, Loader2, Mail, Search, Send, Users, XCircle } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { investorHref } from "@/lib/profile-links";
import { dealflow, type FounderCard, type Fund, FUND_COUNTRIES, FUND_STAGES, type FundEdit, type Overview, usdShort } from "@/lib/investor-dealflow";

const ago = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

// ── Your fund in the directory ─────────────────────────────────────────────
export function FundCard({ ov }: { ov: Overview }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(false);
  const { data: hits, isFetching } = useQuery({ queryKey: ["fund-search", q], queryFn: () => dealflow.searchFunds(q), enabled: q.trim().length >= 2 && !ov.claim.fund });
  const claim = useMutation({
    mutationFn: (id: string) => dealflow.claim(id),
    onSuccess: (r) => {
      toast({ title: r.status === "approved" ? "Claimed — your email matches the fund's website" : "Claim sent — we'll check it and let you know" });
      qc.invalidateQueries({ queryKey: ["investor-overview"] });
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });
  const fund = ov.claim.fund;
  const status = ov.claim.status;

  return (
    <Card className="p-5 space-y-3" data-testid="fund-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Your fund in the directory founders use</h2>
        {status === "approved" && fund?.confirmed_by_fund_at && <Badge variant="secondary" className="gap-1"><BadgeCheck className="h-3.5 w-3.5" /> Confirmed by you</Badge>}
        {status === "pending" && <Badge variant="outline" className="gap-1"><Clock className="h-3.5 w-3.5" /> Being checked</Badge>}
      </div>
      {!fund || status === "rejected" ? (
        <>
          <p className="text-sm text-muted-foreground">
            Founders find investors here by what they've actually backed. Claim your fund to correct its cheque size, stages and how to pitch you —
            founders then see “Confirmed by the fund”, and you see how many founders were matched to you.
            {status === "rejected" ? " Your last claim couldn't be confirmed; try again from your fund email." : ""}
          </p>
          <div className="relative">
            <Search className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your fund's name" className="pl-9" data-testid="fund-search" />
          </div>
          {isFetching && <p className="text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin inline mr-1" />Searching…</p>}
          {!!hits?.length && (
            <ul className="divide-y rounded-md border">
              {hits.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-2 p-2.5">
                  <div className="min-w-0 text-sm"><p className="font-medium truncate">{h.name}</p><p className="text-xs text-muted-foreground truncate">{h.website ?? "No website"}</p></div>
                  <Button size="sm" variant="outline" className="min-h-[40px]" disabled={h.claimed || claim.isPending} onClick={() => claim.mutate(h.id)}>{h.claimed ? "Claimed" : "This is us"}</Button>
                </li>
              ))}
            </ul>
          )}
          {q.trim().length >= 2 && !isFetching && hits?.length === 0 && <p className="text-xs text-muted-foreground">Not in the directory yet. Write to us and we'll add it.</p>}
          <p className="text-xs text-muted-foreground">If your sign-in email is on the fund's website domain, it's approved at once. Otherwise we check it by hand.</p>
        </>
      ) : (
        <>
          <p className="text-sm"><Link to={investorHref(fund.slug)} className="font-medium hover:underline">{fund.name}</Link>
            {status === "pending" ? <span className="text-muted-foreground"> — we're checking you work there. You can edit it once it's approved.</span> : null}</p>
          {status === "approved" && (
            <>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <div><dt className="text-xs text-muted-foreground">Cheque</dt><dd>{fund.ticket_min_usd || fund.ticket_max_usd ? `${usdShort(fund.ticket_min_usd) ?? "?"} – ${usdShort(fund.ticket_max_usd) ?? "?"}` : "Not set"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Stages</dt><dd>{fund.stages_focus?.join(", ") || "Not set"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Taking pitches</dt><dd>{fund.open_to_pitches === false ? "No" : "Yes"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Pitch link</dt><dd className="truncate">{fund.application_url ?? "Not set"}</dd></div>
              </dl>
              <Button size="sm" className="min-h-[40px]" onClick={() => setEditing(true)} data-testid="fund-edit">Correct your fund's details</Button>
              {editing && <FundEditDialog fund={fund} onClose={() => setEditing(false)} />}
            </>
          )}
        </>
      )}
    </Card>
  );
}

function FundEditDialog({ fund, onClose }: { fund: Fund; onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [f, setF] = useState<FundEdit>({
    ticket_min_usd: fund.ticket_min_usd, ticket_max_usd: fund.ticket_max_usd, stages: fund.stages_focus ?? [], sectors: fund.sectors_focus ?? [],
    countries: fund.countries_focus ?? [], application_url: fund.application_url ?? "", open_to_pitches: fund.open_to_pitches !== false,
    contact_name: "", contact_title: "", contact_email: "",
  });
  const [sectorsText, setSectorsText] = useState((fund.sectors_focus ?? []).join(", "));
  const toggle = (k: "stages" | "countries", v: string) => setF((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] }));
  const save = useMutation({
    mutationFn: () => dealflow.updateFund({ ...f, sectors: sectorsText.split(",").map((s) => s.trim()).filter(Boolean) }),
    onSuccess: () => { toast({ title: "Saved — founders now see “Confirmed by the fund”" }); qc.invalidateQueries({ queryKey: ["investor-overview"] }); onClose(); },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });
  const n = (v: string) => (v.trim() === "" ? null : Number(v.replace(/[, $]/g, "")) || null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Correct {fund.name}</DialogTitle>
          <DialogDescription>What you save here replaces what we gathered, and founders see “Confirmed by the fund”.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <label className="flex items-center justify-between gap-3 rounded-md border p-3">
            <span><b>Taking pitches now</b><span className="block text-xs text-muted-foreground">Off = you're left out of founders' searches.</span></span>
            <Switch checked={f.open_to_pitches} onCheckedChange={(v) => setF({ ...f, open_to_pitches: v })} aria-label="Taking pitches" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 block"><span className="text-xs font-semibold">Smallest cheque (US$)</span><Input inputMode="numeric" defaultValue={f.ticket_min_usd ?? ""} onChange={(e) => setF({ ...f, ticket_min_usd: n(e.target.value) })} /></label>
            <label className="space-y-1 block"><span className="text-xs font-semibold">Largest cheque (US$)</span><Input inputMode="numeric" defaultValue={f.ticket_max_usd ?? ""} onChange={(e) => setF({ ...f, ticket_max_usd: n(e.target.value) })} /></label>
          </div>
          <div className="space-y-1.5"><span className="text-xs font-semibold">Stages</span>
            <div className="flex flex-wrap gap-2">{FUND_STAGES.map((s) => <Chip key={s} on={f.stages.includes(s)} onClick={() => toggle("stages", s)}>{s}</Chip>)}</div>
          </div>
          <label className="space-y-1 block"><span className="text-xs font-semibold">Sectors (comma-separated)</span><Input value={sectorsText} onChange={(e) => setSectorsText(e.target.value)} placeholder="Fintech, Climate, Logistics" /></label>
          <div className="space-y-1.5"><span className="text-xs font-semibold">Where you invest</span>
            <div className="flex flex-wrap gap-2">{FUND_COUNTRIES.map(([c, l]) => <Chip key={c} on={f.countries.includes(c)} onClick={() => toggle("countries", c)}>{l}</Chip>)}</div>
          </div>
          <label className="space-y-1 block"><span className="text-xs font-semibold">Pitch / apply link</span><Input value={f.application_url} onChange={(e) => setF({ ...f, application_url: e.target.value })} placeholder="https://…" /></label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1 block"><span className="text-xs font-semibold">Who founders should write to</span><Input value={f.contact_name} onChange={(e) => setF({ ...f, contact_name: e.target.value })} placeholder="Name" /></label>
            <label className="space-y-1 block"><span className="text-xs font-semibold">Their title</span><Input value={f.contact_title} onChange={(e) => setF({ ...f, contact_title: e.target.value })} placeholder="Partner" /></label>
            <label className="space-y-1 block"><span className="text-xs font-semibold">Email</span><Input type="email" value={f.contact_email} onChange={(e) => setF({ ...f, contact_email: e.target.value })} placeholder="pitches@fund.com" /></label>
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="min-h-[44px]" onClick={onClose}>Cancel</Button>
          <Button className="min-h-[44px]" onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button aria-pressed={!!on} type="button" onClick={onClick} className={cn("rounded-full border px-3 min-h-[40px] text-sm", on ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted/50")}>{children}</button>;
}

// ── Founders looking for you ───────────────────────────────────────────────
export function LookingForYou({ ov }: { ov: Overview }) {
  if (!ov.looking) return null;
  const l = ov.looking;
  return (
    <Card className="p-5 space-y-3" data-testid="looking-for-you">
      <h2 className="font-semibold">Founders looking for you <span className="text-xs font-normal text-muted-foreground">· last 90 days</span></h2>
      <div className="grid grid-cols-3 gap-2 text-center">
        <Num n={l.matched} label="matched to your fund" />
        <Num n={l.tracking} label="tracking you" />
        <Num n={l.reached_out} label="say they reached out" />
      </div>
      <p className="text-xs text-muted-foreground">Counts only — we never show you which founders. Keep your details current so the right ones find you.</p>
    </Card>
  );
}
const Num = ({ n, label }: { n: number; label: string }) => (
  <div className="rounded-lg bg-muted/50 p-3"><p className="text-2xl font-semibold">{n}</p><p className="text-xs text-muted-foreground">{label}</p></div>
);

// ── Deal flow ──────────────────────────────────────────────────────────────
export function DealFlowCard({ verified }: { verified: boolean }) {
  const [offset, setOffset] = useState(0);
  const [asking, setAsking] = useState<FounderCard | null>(null);
  const { data, isLoading, error } = useQuery({ queryKey: ["dealflow", offset], queryFn: () => dealflow.list(offset), enabled: verified });

  return (
    <Card className="p-5 space-y-3" data-testid="dealflow">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold flex items-center gap-2"><Users className="h-4 w-4 text-primary" /> Deal flow — founders who fit your thesis</h2>
        {data && <Badge variant="outline">{data.intros_left} intro requests left this week</Badge>}
      </div>
      <p className="text-xs text-muted-foreground">
        Only founders who chose to be seen by investors. They're anonymous until they accept your request; the scores come from their work on VenturePrep, not from what they say.
      </p>
      {!verified ? <p className="text-sm text-muted-foreground">You'll see founders once your investor profile is approved.</p>
        : isLoading ? <p className="text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin inline mr-1" />Loading…</p>
        : error ? <p className="text-sm text-destructive">{(error as Error).message}</p>
        : !data?.founders.length ? (
          <p className="text-sm text-muted-foreground">
            {data?.opted_in ? "No opted-in founders match your thesis yet. Widen your sectors or stages to see more." : "No founders have opted in yet. Founders are asked after their Founder DNA and deck review — check back soon."}
          </p>
        ) : (
          <>
            <ul className="space-y-3">
              {data.founders.map((f) => <FounderRow key={f.key} f={f} onAsk={() => setAsking(f)} />)}
            </ul>
            {data.total > data.page_size && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <Button size="sm" variant="outline" className="min-h-[40px]" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - data.page_size))}>Previous</Button>
                <span className="text-xs text-muted-foreground">{offset + 1}–{Math.min(offset + data.page_size, data.total)} of {data.total}</span>
                <Button size="sm" variant="outline" className="min-h-[40px]" disabled={offset + data.page_size >= data.total} onClick={() => setOffset(offset + data.page_size)}>Next</Button>
              </div>
            )}
          </>
        )}
      {asking && <AskDialog f={asking} onClose={() => setAsking(null)} />}
    </Card>
  );
}

function FounderRow({ f, onAsk }: { f: FounderCard; onAsk: () => void }) {
  const stat = (label: string, v: number | null) => v == null ? null : <span className="rounded-md bg-muted px-2 py-0.5 text-xs">{label} {v}/100</span>;
  return (
    <li className="rounded-lg border p-3 space-y-2" data-testid="dealflow-founder">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">{[f.sector, f.sub_vertical].filter(Boolean).join(" · ") || "Sector not stated"}</p>
          <p className="text-sm text-muted-foreground">{[f.stage, f.country, f.business_model, f.revenue && `revenue ${f.revenue}`, f.raise_usd && `raising ${usdShort(f.raise_usd)}`].filter(Boolean).join(" · ")}</p>
        </div>
        {f.requested ? (
          <Badge variant={f.requested === "accepted" ? "secondary" : "outline"} className="gap-1">
            {f.requested === "accepted" ? <CheckCircle2 className="h-3.5 w-3.5" /> : f.requested === "declined" ? <XCircle className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
            {f.requested === "pending" ? "Requested" : f.requested === "accepted" ? "Accepted" : "Declined"}
          </Badge>
        ) : <Button size="sm" className="gap-1 min-h-[40px]" onClick={onAsk}><Send className="h-3.5 w-3.5" /> Request intro</Button>}
      </div>
      <div className="flex flex-wrap gap-1.5">{stat("Readiness", f.readiness)}{stat("Founder DNA", f.dna_score)}{stat("Deck", f.deck_health)}{stat("Best practice meeting", f.sim_best)}</div>
      {!!f.reasons.length && <ul className="text-sm space-y-0.5">{f.reasons.map((r) => <li key={r} className="flex gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />{r}</li>)}</ul>}
      {!!f.proof.length && <p className="text-xs text-muted-foreground">Has shown: {f.proof.join(" · ")}</p>}
    </li>
  );
}

function AskDialog({ f, onClose }: { f: FounderCard; onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const ask = useMutation({
    mutationFn: () => dealflow.requestIntro(f.key, note),
    onSuccess: () => { toast({ title: "Request sent — the founder decides" }); qc.invalidateQueries({ queryKey: ["dealflow"] }); qc.invalidateQueries({ queryKey: ["investor-overview"] }); onClose(); },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Ask for an intro</DialogTitle>
          <DialogDescription>{[f.sector, f.stage, f.country].filter(Boolean).join(" · ")}. The founder sees your name, firm and this note. If they accept, you get their name, startup and email.</DialogDescription>
        </DialogHeader>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} maxLength={800} placeholder="Why you'd like to meet — what caught your eye, and what you'd want to learn." />
        <DialogFooter>
          <Button className="min-h-[44px] w-full sm:w-auto" disabled={note.trim().length < 10 || ask.isPending} onClick={() => ask.mutate()}>
            {ask.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Send request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Requests you've sent ───────────────────────────────────────────────────
export function SentRequests({ ov }: { ov: Overview }) {
  if (!ov.sent.length) return null;
  return (
    <Card className="p-5 space-y-3" id="intros" data-testid="sent-requests">
      <h2 className="font-semibold">Your intro requests</h2>
      <ul className="divide-y">
        {ov.sent.slice(0, 20).map((s) => (
          <li key={s.id} className="py-2.5 space-y-1 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-muted-foreground">{ago(s.created_at)} · “{s.note.slice(0, 80)}{s.note.length > 80 ? "…" : ""}”</span>
              <Badge variant={s.status === "accepted" ? "secondary" : "outline"}>{s.status === "pending" ? "Waiting" : s.status === "accepted" ? "Accepted" : "Declined"}</Badge>
            </div>
            {s.founder && (
              <div className="rounded-md bg-emerald-500/10 p-2.5">
                <p className="font-medium">{s.founder.full_name}{s.founder.startup_name ? ` · ${s.founder.startup_name}` : ""}</p>
                <p className="text-muted-foreground">{[s.founder.sector, s.founder.stage, s.founder.country].filter(Boolean).join(" · ")}</p>
                {s.founder.email && <a href={`mailto:${s.founder.email}`} className="inline-flex items-center gap-1 text-primary hover:underline min-h-[32px]"><Mail className="h-3.5 w-3.5" />{s.founder.email}</a>}
                {s.reply && <p className="italic">“{s.reply}”</p>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
