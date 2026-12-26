// Investor Match: one investor — evidence, their own words, who to contact, deals.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck, Building2, CheckCircle2, ExternalLink, Linkedin, Loader2, Mail, MessageCircle, Newspaper, Plus, Quote, Search, Target, TrendingUp, Users } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { investorHref } from "@/lib/profile-links";
import { useInvestorCRMStore } from "@/stores/investor-crm-store";
import { type AgentNote, type AgentResult, countryName, linkedinSearch } from "@/lib/investor-agent";
import { STRENGTH, TYPE_LABEL, ensureUrl, host, monthYear, trackerEntry } from "./shared";
import { NextSteps } from "./NextSteps";
import { LEVEL_ORDER, PersonRow, TeamRow, WhoBlock } from "./People";
import { PeerBlock } from "./SectorMap";

export function InvestorCard({ r, n, runId, note, onNote, loading, onRetry }: {
  r: AgentResult; n: number; runId: string; note?: AgentNote; onNote: (p: Partial<AgentNote>) => void; loading: boolean; onRetry: () => void;
}) {
  const { addInvestor } = useInvestorCRMStore();
  const { toast } = useToast();
  const [added, setAdded] = useState(false);
  const relevant = r.portfolio.filter((p) => p.relevant);
  const others = r.portfolio.filter((p) => !p.relevant);
  const founderOf = useMemo(() => new Map(r.founders.map((f) => [f.company, f.people])), [r.founders]);
  const s = STRENGTH[r.strength];
  const d = r.depth;
  const peers = (r.peers ?? []).filter((p) => !p.near);
  const nearby = (r.peers ?? []).filter((p) => p.near);
  // The "Backed N … like yours: …" line is shown as its own block below, with links.
  const evidence = (r.evidence ?? r.reasons).filter((x) => !(peers.length && / like yours: /.test(x)) && !(nearby.length && /^Backs sectors next to yours/.test(x)));
  const quotes = r.facts?.quotes ?? [];
  const publicEmails = (r.facts?.emails ?? []).filter((e) => !r.contacts.some((c) => (c.email ?? "").toLowerCase() === e));
  const apply = r.application_url ?? r.facts?.apply_url ?? null;
  const named = r.people.filter((p) => !r.contacts.some((c) => c.name.toLowerCase() === p.name.toLowerCase()) && !(r.team ?? []).some((t) => t.name.toLowerCase() === p.name.toLowerCase()));
  const team = r.team ?? [];
  const teamNames = new Set(team.map((t) => t.name.toLowerCase()));
  const otherTeam = team.filter((t) => t.name.toLowerCase() !== r.who?.name.toLowerCase())
    .sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level)).slice(0, 5);
  const nobody = r.enriched && !r.contacts.length && !r.people.length && !team.length;
  const recent = !!d?.last_deal && Date.now() - new Date(d.last_deal).getTime() < 122 * 86_400_000;

  const addToCrm = async () => {
    try {
      await addInvestor(trackerEntry(r, note));
      setAdded(true);
      toast({ title: `${r.name} added to your investor tracker` });
    } catch { toast({ title: "Couldn't add to your tracker", variant: "destructive" }); }
  };

  return (
    <Card className="p-4 md:p-5 space-y-4" data-testid="agent-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground">#{n}</span>
            <Link to={investorHref(r.slug)} className="text-lg font-semibold hover:underline">{r.name}</Link>
            <Badge variant="outline" className={cn("text-xs", s.cls)}>{s.label}{r.free ? " · free" : ""}</Badge>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {d?.confirmed && <Badge variant="secondary" className="text-xs gap-1"><BadgeCheck className="h-3.5 w-3.5" /> Confirmed by the fund</Badge>}
            {d?.specialist && <Badge variant="secondary" className="text-xs">Sector specialist</Badge>}
            {(r.tier === 1 || r.tier === 2) && <Badge variant="secondary" className="text-xs gap-1 bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100" data-testid="agent-backer">
              <Building2 className="h-3.5 w-3.5" /> Backed companies like yours</Badge>}
            {d && !d.well_known && d.founders_here === 0 && <Badge variant="secondary" className="text-xs">Less obvious pick</Badge>}
            {d?.well_known && <Badge variant="outline" className="text-xs">Well-known — expect a queue</Badge>}
            {r.chatbot === false && (
              <Badge variant="secondary" className="text-xs" title="We asked a general chatbot the same question. It didn't name this investor." data-testid="agent-not-chatbot">
                Not in a chatbot's answer
              </Badge>
            )}
            {recent && <Badge variant="secondary" className="text-xs gap-1"><TrendingUp className="h-3.5 w-3.5" /> Invested in the last 4 months</Badge>}
            {!!r.fund_news?.length && <Badge variant="secondary" className="text-xs gap-1"><Newspaper className="h-3.5 w-3.5" /> New fund</Badge>}
          </div>
          <div className="text-sm text-muted-foreground">
            {TYPE_LABEL[r.type] ?? "Investor"}{r.hq ? ` · ${r.hq}` : ""}{r.ticket ? ` · Cheque ${r.ticket}` : ""}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {r.website && <Button asChild size="sm" variant="outline" className="gap-1 min-h-[40px]"><a href={ensureUrl(r.website)} target="_blank" rel="noreferrer"><ExternalLink className="h-3.5 w-3.5" /> Website</a></Button>}
          {apply && <Button asChild size="sm" className="gap-1 min-h-[40px]"><a href={ensureUrl(apply)} target="_blank" rel="noreferrer">Apply / pitch</a></Button>}
          <Button size="sm" variant="outline" className="gap-1 min-h-[40px]" onClick={addToCrm} disabled={added}>{added ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />} {added ? "In tracker" : "Add to tracker"}</Button>
        </div>
      </div>

      {(peers.length > 0 || (nearby.length > 0 && r.tier === 3)) && (
        <PeerBlock peers={peers.length ? peers : nearby} near={!peers.length} />
      )}

      <div>
        <h3 className="text-sm font-semibold mb-1">Why they fit you</h3>
        {evidence.length ? (
          <ul className="space-y-1">
            {evidence.map((x) => <li key={x} className="text-sm flex gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />{x}</li>)}
          </ul>
        ) : peers.length || nearby.length ? null
          : <p className="text-sm text-muted-foreground">No deals or portfolio on record yet — this one is based on what their profile says.</p>}
        {!!r.stated?.length && <p className="text-xs text-muted-foreground mt-1.5">Their profile also says: {r.stated.map((x) => x.replace(/^Says it /, "")).join(" · ")}</p>}
      </div>

      {quotes.length > 0 && (
        <div className="space-y-1.5" data-testid="agent-quotes">
          <h3 className="text-sm font-semibold flex items-center gap-1.5"><Quote className="h-4 w-4" /> In their own words</h3>
          {quotes.map((q) => (
            <p key={q.text} className="text-sm italic border-l-2 border-primary/50 pl-3">“{q.text}” <a href={q.source} target="_blank" rel="noreferrer" className="not-italic text-xs text-muted-foreground hover:underline">({host(q.source)})</a></p>
          ))}
        </div>
      )}

      {d && (d.portfolio_total > 0 || d.deals_total > 0) && (
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold flex items-center gap-1.5"><Target className="h-4 w-4" /> How they invest</h3>
          <dl className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
            {d.portfolio_total > 0 && <Stat label="Portfolio on record" value={`${d.portfolio_total}${d.sector_count ? ` · ${d.sector_count} in your sector` : ""}`} />}
            {d.africa_count > 0 && <Stat label="In Africa" value={String(d.africa_count)} />}
            {d.leads > 0 && <Stat label="Rounds led" value={String(d.leads)} />}
            {d.typical_round && <Stat label="Typical round" value={d.typical_round} />}
            {d.last_deal && <Stat label="Last deal" value={monthYear(d.last_deal)} />}
          </dl>
          {d.coinvestors.length > 0 && <p className="text-xs text-muted-foreground">Often invests alongside {d.coinvestors.join(", ")} — worth a look too.</p>}
        </div>
      )}

      {!!r.fund_news?.length && (
        <div className="space-y-1" data-testid="agent-fund-news">
          <h3 className="text-sm font-semibold flex items-center gap-1.5"><Newspaper className="h-4 w-4" /> New money to invest</h3>
          {r.fund_news.map((f) => (
            <p key={f.url} className="text-sm">
              {f.title}{f.amount ? ` · ${f.amount}` : ""}{f.date ? ` · ${monthYear(f.date)}` : ""}{" "}
              <a href={f.url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">source</a>
            </p>
          ))}
          <p className="text-xs text-muted-foreground">A fund that just raised is usually looking for new companies.</p>
        </div>
      )}

      {r.outcomes && (
        <div className="rounded-md bg-muted/50 px-3 py-2 text-sm" data-testid="agent-outcomes">
          <span className="font-semibold inline-flex items-center gap-1.5"><MessageCircle className="h-4 w-4" /> Founders on VenturePrep:</span>{" "}
          {r.outcomes.replied} of {r.outcomes.founders} got a reply
          {r.outcomes.median_days != null ? `, usually within ${r.outcomes.median_days} day${r.outcomes.median_days === 1 ? "" : "s"}` : ""}
          {r.outcomes.meetings ? ` · ${r.outcomes.meetings} got a meeting` : ""}.
          <span className="text-xs text-muted-foreground"> Pooled, no names.</span>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-5">
        {/* Who to talk to */}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold flex items-center gap-1.5"><Users className="h-4 w-4" /> Who to contact</h3>
          {r.who && <WhoBlock w={r.who} org={r.name} />}
          {otherTeam.map((t) => <TeamRow key={`t-${t.name}`} t={t} org={r.name} />)}
          {r.contacts.filter((c) => !teamNames.has(c.name.toLowerCase())).map((c) => (
            <div key={`c-${c.name}-${c.email ?? ""}`} className="text-sm break-words">
              <span className="font-medium">{c.name}</span>{c.title ? <span className="text-muted-foreground"> · {c.title}</span> : null}
              {c.email && <a href={`mailto:${c.email}`} className="ml-2 inline-flex items-center gap-1 text-primary hover:underline"><Mail className="h-3.5 w-3.5" />{c.email}</a>}
            </div>
          ))}
          {named.map((p) => <PersonRow key={`p-${p.name}`} p={p} org={r.name} />)}
          {publicEmails.map((e) => (
            <div key={e} className="text-sm">Public email on their site: <a href={`mailto:${e}`} className="text-primary hover:underline">{e}</a></div>
          ))}
          {loading && <div className="text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin inline mr-1" />Reading their website for the team and what they look for…</div>}
          {!loading && r.retry && (
            <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-2" data-testid="agent-retry">
              <span>We couldn't read their website just now.</span>
              <Button size="sm" variant="outline" className="min-h-[40px]" onClick={onRetry}>Try again</Button>
            </div>
          )}
          {!loading && nobody && (
            <div className="text-xs text-muted-foreground space-y-1">
              <p>No named person on their website or in our data.{apply ? " Use their pitch form." : publicEmails.length ? " Use the public email above." : ""} Or find the partners on LinkedIn:</p>
              <a className="inline-flex items-center gap-1 text-primary hover:underline min-h-[32px]" href={linkedinSearch("partner", r.name)} target="_blank" rel="noreferrer"><Linkedin className="h-3.5 w-3.5" /> {r.name} partners on LinkedIn</a>
            </div>
          )}
        </div>

        {/* Founders they backed */}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold flex items-center gap-1.5"><Building2 className="h-4 w-4" /> Founders they've backed — ask for an intro</h3>
          {relevant.length + others.length === 0 && <p className="text-xs text-muted-foreground">No portfolio companies on record yet.</p>}
          {[...relevant, ...others].slice(0, 6).map((p) => (
            <div key={p.id} className="text-sm">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium">{p.name}</span>
                {p.relevant && <Badge variant="secondary" className="text-xs px-1.5 py-0">your sector</Badge>}
                {p.country && <span className="text-xs text-muted-foreground">{countryName(p.country)}</span>}
                {p.website && <a href={ensureUrl(p.website)} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">{host(ensureUrl(p.website))}</a>}
              </div>
              {(founderOf.get(p.name) ?? []).map((f) => <PersonRow key={f.name} p={f} org={p.name} indent />)}
            </div>
          ))}
          {loading && <div className="text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin inline mr-1" />Looking up their founders…</div>}
        </div>
      </div>

      {r.deals.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold mb-1">Recent deals</h3>
          <ul className="text-sm space-y-0.5">
            {r.deals.map((dl, i) => (
              <li key={i} className="text-muted-foreground">
                <span className="text-foreground font-medium">{dl.company}</span>{dl.stage ? ` · ${dl.stage}` : ""}{dl.amount ? ` · ${dl.amount}` : ""}{dl.date ? ` · ${monthYear(dl.date)}` : ""}
                {dl.source && <a href={dl.source} target="_blank" rel="noreferrer" className="ml-1 text-primary hover:underline">source</a>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <NextSteps r={r} runId={runId} note={note} onNote={onNote} />

      <div className="text-right"><Link to={investorHref(r.slug)} className="text-sm text-primary hover:underline inline-flex items-center gap-1 min-h-[32px]"><Search className="h-3.5 w-3.5" /> Full profile</Link></div>
    </Card>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-muted/50 px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
