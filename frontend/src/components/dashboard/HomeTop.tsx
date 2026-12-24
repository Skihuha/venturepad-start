// ── Home, top half ────────────────────────────────────────────────────────────
// Blocks, in the order a founder needs them on a phone:
//   0. Your goal and its plan (GoalCard; "Change" reopens MyGee's interview)
//   1. Your next step (first unfinished step of the path)
//   2. Readiness score + what would raise it + history line
//   3. Your path to investor-ready (checklist) + continue where you left off
//   4. Package (top up in place) + saved deadlines + follow-ups + your market
//   4b. MyGee checked for you: what MyGee's background checks found (GeeChecks)
//   5. Blind spots to fix, from the latest Founder DNA (dna_fixes; the founder ticks them)
//   6. Your workspace: the places that left the nav bar (tracker, advisors, articles)
import { WeeklyOptIn } from "@/components/email/WeeklyOptIn";
import { TRAITS, type TraitKey } from "../../../../supabase/functions/_shared/dna-traits.ts";
import { IntroRequests } from "@/components/investor/FounderInvestorCards";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, Circle, CalendarDays, Bell, Compass, History, Package, Briefcase, UserCheck, Newspaper } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { loadFounderPath, raiseTips } from "@/lib/founder-path";
import { loadBilling, packageSummary } from "@/lib/billing";
import { BuySheet } from "@/components/billing/BuySheet";
import { supabase } from "@/lib/supabase";
import { InstallPrompt } from "@/components/layout/InstallPrompt";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { AskGButton } from "@/components/g/GGuidePanel";
import { G_DASHBOARD, G_GUIDE } from "@/content/g-copy";
import { GeeTasks } from "@/components/g/GeeTasks";
import { ProgrammeCard } from "@/components/cohort/ProgrammeCard";
import { GeeChecks } from "./GeeChecks";
import { GoalCard } from "./GoalCard";

// MyGee greets a founder on their first Home visit only (remembered on this device).
const G_GREETED = "vp-g-greeted";
function useFirstGreeting() {
  const [first] = useState(() => { try { return localStorage.getItem(G_GREETED) !== "1"; } catch { return false; } });
  const [open, setOpen] = useState(first);
  useEffect(() => { if (first) { try { localStorage.setItem(G_GREETED, "1"); } catch { /* private mode */ } } }, [first]);
  return { open, close: () => setOpen(false) };
}

function ScoreLine({ points }: { points: { score: number; at: string }[] }) {
  if (points.length < 2) return null;
  const w = 220, h = 44;
  const xs = points.map((_, i) => (i / (points.length - 1)) * w);
  const ys = points.map((p) => h - 4 - (Math.max(0, Math.min(100, p.score)) / 100) * (h - 8));
  const d = xs.map((x, i) => `${i ? "L" : "M"}${x.toFixed(1)},${ys[i].toFixed(1)}`).join(" ");
  const first = points[0], last = points[points.length - 1];
  const delta = Math.round(last.score - first.score);
  return (
    <div className="mt-3">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-11" role="img"
        aria-label={`Readiness score went from ${Math.round(first.score)} to ${Math.round(last.score)}`}>
        <path d={d} fill="none" stroke="currentColor" strokeWidth={2} className="text-accent" />
        <circle cx={xs[xs.length - 1]} cy={ys[ys.length - 1]} r={3.5} className="fill-accent" />
      </svg>
      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
        <History className="h-3.5 w-3.5" />
        {delta === 0 ? "No change" : `${delta > 0 ? "Up" : "Down"} ${Math.abs(delta)} points`} since {new Date(first.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
      </p>
    </div>
  );
}

const fmtDate = (d: string) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const daysTo = (d: string) => Math.ceil((new Date(d + "T23:59:59").getTime() - Date.now()) / 86_400_000);

export function HomeTop({ readiness }: { readiness: any }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [buyOpen, setBuyOpen] = useState(false);
  const { data: path, isLoading } = useQuery({ queryKey: ["founder-path"], queryFn: loadFounderPath, staleTime: 30_000 });
  const { data: billing } = useQuery({ queryKey: ["billing"], queryFn: loadBilling, retry: false });

  const score = Math.round(readiness?.overall ?? 0);
  const tips = raiseTips(readiness?.dimensions).slice(0, 3);
  const label = score >= 75 ? "Investor ready" : score >= 50 ? "Getting there" : score > 0 ? "Early" : "Not measured yet";
  const pkg = billing ? packageSummary(billing) : null;
  const next = path?.next;
  const greeting = useFirstGreeting();

  return (
    <div className="space-y-4 sm:space-y-5" data-testid="home-top">
      <div className="flex flex-col sm:flex-row sm:items-start gap-2">
        {greeting.open && <GSpeechBubble message={G_DASHBOARD.firstGreeting} dismissible onDismiss={greeting.close} className="flex-1" testId="g-greeting" />}
        <AskGButton guide={G_GUIDE.home} className="self-start sm:ml-auto sm:mt-1" />
      </div>
      {/* 0a ── Their programme, and what MyGee prepared for them */}
      <ProgrammeCard />
      <GeeTasks />
      {/* 0 ── Your goal (from MyGee's first-sign-in interview) */}
      <GoalCard />
      {/* 1 ── Your next step */}
      <Card className="p-4 sm:p-5 border-2 border-primary/30 bg-primary/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-testid="next-step">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-primary">Your next step</p>
          {isLoading ? <div className="h-6 w-48 rounded bg-muted animate-pulse mt-1" /> : next ? (
            <>
              <p className="text-base sm:text-lg font-bold mt-0.5">{next.label}</p>
              <p className="text-sm text-muted-foreground">{next.why}</p>
            </>
          ) : (
            <>
              <p className="text-base sm:text-lg font-bold mt-0.5">You've done every step. Keep it fresh.</p>
              <p className="text-sm text-muted-foreground">Check your follow-ups and new funding calls each week.</p>
            </>
          )}
        </div>
        {!isLoading && (
          <Button className="h-11 gap-1.5 shrink-0 w-full sm:w-auto" onClick={() => navigate(next?.href ?? "/opportunities")}>
            {next?.cta ?? "See funding calls"} <ArrowRight className="h-4 w-4" />
          </Button>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* 2 ── Readiness score */}
        <Card className="p-4 sm:p-5 lg:col-span-4" data-testid="readiness-score">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Readiness score</p>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-5xl font-black tracking-tight tabular-nums">{score > 0 ? score : "—"}</span>
            <span className="text-sm text-muted-foreground">/ 100 · {label}</span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">Built from Founder DNA, Deck Doctor and the Pitch Simulator.</p>
          <ScoreLine points={path?.history ?? []} />
          {tips.length > 0 && (
            <div className="mt-3 pt-3 border-t border-border space-y-1">
              <p className="text-xs font-bold">What would raise it</p>
              {tips.map((t) => (
                <Link key={t.label} to={t.href} className="flex items-center justify-between gap-3 min-h-10 text-sm hover:text-accent">
                  <span>{t.label}</span>
                  <span className="text-accent font-bold tabular-nums shrink-0">+{t.points}</span>
                </Link>
              ))}
            </div>
          )}
        </Card>

        {/* 3 ── Path checklist + continue */}
        <Card className="p-4 sm:p-5 lg:col-span-5" data-testid="founder-path">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Your path to investor-ready</p>
            {path && <span className="text-xs font-bold tabular-nums">{path.doneCount} of {path.steps.length}</span>}
          </div>
          {path && (
            <div className="h-1.5 rounded-full bg-border mt-2">
              <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(path.doneCount / path.steps.length) * 100}%` }} />
            </div>
          )}
          <ol className="mt-2">
            {(path?.steps ?? []).map((s) => (
              <li key={s.key}>
                <Link to={s.href} className={cn("flex items-center gap-2.5 min-h-11 text-sm rounded-md px-1 hover:bg-secondary/50", next?.key === s.key && "font-bold")}>
                  {s.done
                    ? <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400 shrink-0" />
                    : <Circle className="h-4 w-4 text-muted-foreground shrink-0" />}
                  <span className={cn("flex-1", s.done && "text-muted-foreground line-through decoration-muted-foreground/40")}>{s.label}</span>
                  {next?.key === s.key && <span className="text-xs text-accent shrink-0">Next</span>}
                </Link>
              </li>
            ))}
          </ol>
          {!!path?.continueItems.length && (
            <div className="mt-3 pt-3 border-t border-border">
              <p className="text-xs font-bold mb-1">Continue where you left off</p>
              {path.continueItems.map((c) => (
                <Link key={c.href + c.label} to={c.href} className="flex items-center justify-between gap-3 min-h-11 text-sm hover:text-accent">
                  <span className="min-w-0"><span className="block truncate">{c.label}</span><span className="block text-xs text-muted-foreground">{c.detail}</span></span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </Link>
              ))}
            </div>
          )}
        </Card>

        {/* 4 ── Package, deadlines, follow-ups, market */}
        <div className="lg:col-span-3 space-y-4">
          <Card className="p-4" data-testid="dashboard-package">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"><Package className="h-3.5 w-3.5" /> Your package</p>
            <p className="text-sm font-bold mt-1">{pkg?.long ?? "…"}</p>
            <div className="flex gap-2 mt-3">
              <Button size="sm" className="h-10 flex-1" onClick={() => setBuyOpen(true)}>{pkg?.active ? "Top up" : "Get access"}</Button>
              <Button size="sm" variant="outline" className="h-10" onClick={() => navigate("/credits")}>Details</Button>
            </div>
          </Card>

          <Card className="p-4" data-testid="home-deadlines">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" /> Your funding deadlines</p>
            {path?.deadlines.length ? path.deadlines.map((d) => (
              <a key={d.id} href={d.href} target={d.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer"
                className="flex items-center justify-between gap-2 min-h-10 text-sm hover:text-accent">
                <span className="truncate">{d.title}</span>
                <span className={cn("text-xs shrink-0 tabular-nums", d.deadline && daysTo(d.deadline) <= 7 ? "text-destructive font-bold" : "text-muted-foreground")}>
                  {d.deadline ? fmtDate(d.deadline) : "Rolling"}
                </span>
              </a>
            )) : (
              <p className="text-sm text-muted-foreground mt-1">
                Save a funding call, or track an application with MyGee, and its deadline shows here. We email you 7 days and 1 day before it closes.{" "}
                <Link to="/opportunities" className="text-accent font-bold">Find funding calls</Link>
              </p>
            )}
          </Card>

          {!!path?.followUps.length && (
            <Card className="p-4" data-testid="home-followups">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"><Bell className="h-3.5 w-3.5" /> Follow up today</p>
              {path.followUps.map((f) => (
                <Link key={f.id} to="/crm" className="flex items-center justify-between gap-2 min-h-10 text-sm hover:text-accent">
                  <span className="truncate">{f.name}</span>
                  <span className="text-xs text-muted-foreground shrink-0">{fmtDate(f.due)}</span>
                </Link>
              ))}
            </Card>
          )}

          <WeeklyOptIn variant="card" />

          <Link to="/market-intelligence" className="block">
            <Card className="p-4 hover:border-accent/40 transition-colors">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"><Compass className="h-3.5 w-3.5" /> This week in your market</p>
              <p className="text-sm mt-1">Who's raising in your sector, how much, and from whom.</p>
              <span className="text-sm text-accent font-bold inline-flex items-center gap-1 mt-1">See your market <ArrowRight className="h-3.5 w-3.5" /></span>
            </Card>
          </Link>
        </div>
      </div>

      <GeeChecks />
      <IntroRequests />
      <DnaFixes />

      {/* 6 ── Your workspace: kept off the nav bar so it shows only the daily things */}
      <Card className="p-4" data-testid="home-workspace">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Your workspace</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-3">
          {[
            { to: "/crm", icon: Briefcase, title: "Investor tracker",
              note: path?.followUps.length ? `${path.followUps.length} to follow up` : "Every investor you've contacted" },
            { to: "/advisors", icon: UserCheck, title: "Advisors", note: "Book 1:1 help" },
            { to: "/insights", icon: Newspaper, title: "Articles", note: "From advisors" },
          ].map(({ to, icon: Icon, title, note }) => (
            <Link key={to} to={to} data-testid={`workspace-${to.slice(1)}`}
              className="flex items-center gap-3 min-h-14 rounded-[8px] border border-border p-3 hover:border-accent/40 hover:bg-secondary/40 transition-colors">
              <span className="h-9 w-9 shrink-0 rounded-lg bg-primary/10 flex items-center justify-center"><Icon className="h-[18px] w-[18px] text-primary" /></span>
              <span className="min-w-0">
                <span className="block text-sm font-bold truncate">{title}</span>
                <span className="block text-xs text-muted-foreground truncate">{note}</span>
              </span>
            </Link>
          ))}
        </div>
      </Card>

      <InstallPrompt />

      <BuySheet open={buyOpen} onClose={() => setBuyOpen(false)}
        onPaid={() => { qc.invalidateQueries({ queryKey: ["billing"] }); setBuyOpen(false); }} />
    </div>
  );
}

// ── Blind spots to fix, from the latest Founder DNA ──────────────────────────
// v4 to-dos carry the trait they come from and the tool that helps with them.
interface Fix { id: string; text: string; done_at: string | null; session_id: string; idx: number; trait?: TraitKey | null; tool?: string | null }
const FIX_TOOL: Record<string, { label: string; href: string }> = {
  simulation: { label: "Pitch Simulator", href: "/simulation" }, deck: { label: "Deck Doctor", href: "/deck/review" },
  vault: { label: "Founder Vault", href: "/project" }, deal: { label: "Deal Room", href: "/term-sheet" },
  investor_agent: { label: "Investor Match", href: "/investor-agent" }, funding: { label: "Funding calls", href: "/opportunities" },
  tracker: { label: "Investor tracker", href: "/crm" }, events: { label: "Events", href: "/sessions" },
};
async function loadFixes(): Promise<Fix[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("dna_fixes" as any) as any)
    .select("*").order("created_at", { ascending: false }).limit(12);
  if (error || !data?.length) return [];
  const latest = data[0].session_id;
  return (data as Fix[]).filter((f) => f.session_id === latest).sort((a, b) => a.idx - b.idx);
}

function DnaFixes() {
  const qc = useQueryClient();
  const { data: fixes } = useQuery({ queryKey: ["dna-fixes"], queryFn: loadFixes, staleTime: 60_000 });
  const [busy, setBusy] = useState<string | null>(null);
  if (!fixes?.length) return null;
  const done = fixes.filter((f) => f.done_at).length;
  const tick = async (f: Fix) => {
    setBusy(f.id);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase.from("dna_fixes" as any) as any).update({ done_at: f.done_at ? null : new Date().toISOString() }).eq("id", f.id);
    await qc.invalidateQueries({ queryKey: ["dna-fixes"] });
    setBusy(null);
  };
  return (
    <Card className="p-4" data-testid="home-dna-fixes">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Blind spots to fix · from your Founder DNA</p>
        <span className="text-xs text-muted-foreground tabular-nums">{done} of {fixes.length} done</span>
      </div>
      <ul className="mt-2">
        {fixes.map((f) => (
          <li key={f.id} className="flex items-start gap-2">
            <button type="button" onClick={() => tick(f)} disabled={busy === f.id} aria-pressed={!!f.done_at}
              className="flex-1 flex items-start gap-2.5 min-h-11 py-2 text-left text-sm">
              {f.done_at ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" /> : <Circle className="h-5 w-5 shrink-0 text-muted-foreground" />}
              <span>
                <span className={cn(f.done_at && "line-through text-muted-foreground")}>{f.text}</span>
                {f.trait && TRAITS[f.trait] && <span className="block text-xs text-muted-foreground">For how investors read your {TRAITS[f.trait].name.toLowerCase()}</span>}
              </span>
            </button>
            {!f.done_at && f.tool && FIX_TOOL[f.tool] && (
              <Link to={FIX_TOOL[f.tool].href} className="shrink-0 min-h-11 inline-flex items-center text-xs font-bold text-accent">{FIX_TOOL[f.tool].label}</Link>
            )}
          </li>
        ))}
      </ul>
      {done === fixes.length && (
        <Link to="/agent0" className="text-sm text-accent font-bold inline-flex items-center gap-1 mt-1">All done. Retake Founder DNA to see what moved <ArrowRight className="h-3.5 w-3.5" /></Link>
      )}
    </Card>
  );
}
