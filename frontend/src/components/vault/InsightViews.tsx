// ── How the founder AI results are shown ─────────────────────────────────────
import { AlertTriangle, CheckCircle2, Flag, HelpCircle, Lightbulb, StopCircle, ThumbsDown, ThumbsUp, Minus } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type Ref = { file_id?: string; page_no?: number };
export type DocNames = Record<string, string>;

const where = (r: Ref, names: DocNames, many: boolean) =>
  r.page_no ? `${many && r.file_id ? `${names[r.file_id] ?? "Document"}, ` : ""}page ${r.page_no}` : "";

function Score({ value }: { value: number }) {
  const tone = value >= 75 ? "text-emerald-500 border-emerald-500/40" : value >= 50 ? "text-amber-500 border-amber-500/40" : "text-red-500 border-red-500/40";
  return <div className={cn("h-14 w-14 shrink-0 rounded-full border-4 flex items-center justify-center text-lg font-black", tone)}>{value}</div>;
}

// ── Pre-flight ──────────────────────────────────────────────────────────────
export interface PreflightData {
  source: "deck_master" | "ai"; score: number | null; verdict: string; recommendation: string;
  strengths: string[]; gaps: string[]; missing: string[];
  weakest: Array<{ page_no: number; title: string; problem: string; fix: string }>;
}
export function PreflightView({ data }: { data: PreflightData }) {
  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-start gap-3">
        {data.score !== null && <Score value={Math.round(Number(data.score))} />}
        <div>
          <p className="font-semibold">{data.verdict || "Review complete"}</p>
          {data.recommendation && <p className="text-muted-foreground text-xs mt-0.5">{data.recommendation}</p>}
          <p className="text-[10px] text-muted-foreground mt-1">{data.source === "deck_master" ? "From your Deck Master review of this deck" : "Quick AI read of the page text"}</p>
        </div>
      </div>
      {data.weakest.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Fix these pages first</p>
          {data.weakest.map((w, i) => (
            <div key={i} className="rounded-lg border border-border/60 p-3">
              <p className="font-medium">Page {w.page_no}: {w.title}</p>
              {w.problem && <p className="text-muted-foreground text-xs mt-1">{w.problem}</p>}
              {w.fix && <p className="text-xs mt-1.5 flex gap-1"><Lightbulb className="h-3.5 w-3.5 text-amber-500 shrink-0" /> {w.fix}</p>}
            </div>
          ))}
        </div>
      )}
      <List title="What works" items={data.strengths} icon={CheckCircle2} tone="text-emerald-500" />
      <List title="Gaps" items={[...data.gaps, ...data.missing]} icon={AlertTriangle} tone="text-amber-500" />
    </div>
  );
}

function List({ title, items, icon: Icon, tone }: { title: string; items: unknown[]; icon: typeof Flag; tone: string }) {
  const list = items.filter((x) => typeof x === "string" && x) as string[];
  if (!list.length) return null;
  return (
    <div className="space-y-1">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
      {list.map((s, i) => <p key={i} className="flex gap-1.5 text-xs"><Icon className={cn("h-3.5 w-3.5 shrink-0 mt-px", tone)} /> {s}</p>)}
    </div>
  );
}

// ── Consistency audit ───────────────────────────────────────────────────────
export interface AuditData {
  documents: Array<{ id: string; title: string }>;
  claims: Array<{ metric: string; value: string; period?: string } & Ref>;
  conflicts: Array<{ metric: string; severity: "high" | "medium" | "low"; explanation: string; statements: Array<{ value: string; period?: string } & Ref> }>;
  unsupported: Array<{ claim: string; suggestion?: string } & Ref>;
}
export function AuditView({ data }: { data: AuditData }) {
  const names: DocNames = Object.fromEntries(data.documents.map((d) => [d.id, d.title]));
  const many = data.documents.length > 1;
  return (
    <div className="space-y-4 text-sm">
      {data.conflicts.length === 0 ? (
        <p className="flex items-center gap-2 text-emerald-500 font-medium"><CheckCircle2 className="h-4 w-4" /> No contradictions found across {data.documents.length} document{many ? "s" : ""}.</p>
      ) : (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Numbers that don't match ({data.conflicts.length})</p>
          {data.conflicts.map((c, i) => (
            <div key={i} className={cn("rounded-lg border p-3", c.severity === "high" ? "border-red-500/40 bg-red-500/5" : "border-amber-500/40 bg-amber-500/5")}>
              <div className="flex items-center gap-2">
                <AlertTriangle className={cn("h-4 w-4", c.severity === "high" ? "text-red-500" : "text-amber-500")} />
                <p className="font-semibold capitalize">{c.metric}</p>
                <Badge variant="outline" className="text-[9px] ml-auto">{c.severity}</Badge>
              </div>
              <ul className="mt-2 space-y-0.5 text-xs">
                {c.statements.map((s, j) => (
                  <li key={j}><span className="font-medium tabular-nums">{s.value}</span>{s.period ? ` (${s.period})` : ""} <span className="text-muted-foreground">— {where(s, names, true)}</span></li>
                ))}
              </ul>
              {c.explanation && <p className="text-xs text-muted-foreground mt-2">{c.explanation}</p>}
            </div>
          ))}
        </div>
      )}
      {data.unsupported.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Claims with nothing behind them</p>
          {data.unsupported.map((u, i) => (
            <div key={i} className="text-xs">
              <p><Flag className="inline h-3 w-3 text-amber-500 mr-1" />{u.claim} <span className="text-muted-foreground">— {where(u, names, many)}</span></p>
              {u.suggestion && <p className="text-muted-foreground ml-4">{u.suggestion}</p>}
            </div>
          ))}
        </div>
      )}
      {data.claims.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">All {data.claims.length} numbers we found</summary>
          <table className="mt-2 w-full">
            <tbody>
              {data.claims.map((c, i) => (
                <tr key={i} className="border-b border-border/40">
                  <td className="py-1 pr-2 capitalize">{c.metric}</td>
                  <td className="py-1 pr-2 font-medium tabular-nums">{c.value}</td>
                  <td className="py-1 pr-2 text-muted-foreground">{c.period}</td>
                  <td className="py-1 text-muted-foreground">{where(c, names, many)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}

// ── Shadow investor ─────────────────────────────────────────────────────────
export interface ShadowData {
  persona: { name: string; firm: string };
  pages: Array<{ interest: number; reaction?: string; question?: string; red_flag?: string } & Ref>;
  overall: {
    verdict: "take_meeting" | "maybe" | "pass"; likelihood: number; stop_at: Ref | null;
    biggest_concern: string; top_questions: string[]; what_would_change_my_mind: string;
  };
}
const VERDICT = {
  take_meeting: { label: "Would take the meeting", icon: ThumbsUp, tone: "text-emerald-500" },
  maybe: { label: "On the fence", icon: Minus, tone: "text-amber-500" },
  pass: { label: "Would pass", icon: ThumbsDown, tone: "text-red-500" },
};
export function ShadowView({ data, names = {} }: { data: ShadowData; names?: DocNames }) {
  const v = VERDICT[data.overall.verdict] ?? VERDICT.maybe;
  const many = new Set(data.pages.map((p) => p.file_id)).size > 1;
  const stop = data.overall.stop_at;
  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-start gap-3">
        <Score value={data.overall.likelihood} />
        <div>
          <p className={cn("font-semibold flex items-center gap-1.5", v.tone)}><v.icon className="h-4 w-4" /> {v.label}</p>
          <p className="text-xs text-muted-foreground">Simulated read by {data.persona.name}{data.persona.firm ? ` (${data.persona.firm})` : ""}. A prediction, not a promise.</p>
          {stop && <p className="text-xs mt-1 flex items-center gap-1 text-red-500"><StopCircle className="h-3.5 w-3.5" /> Likely to stop reading at {where(stop, names, many)}</p>}
        </div>
      </div>
      {data.overall.biggest_concern && <p className="rounded-lg bg-muted/50 p-3 text-xs"><span className="font-semibold">Biggest concern: </span>{data.overall.biggest_concern}</p>}
      <div className="flex items-end gap-0.5 h-16" aria-label="Interest by page">
        {data.pages.map((p, i) => (
          <div key={i} title={`${where(p, names, many)}: ${p.interest}/10 — ${p.reaction ?? ""}`}
            className={cn("flex-1 min-w-[4px] rounded-t", p.interest >= 7 ? "bg-emerald-500" : p.interest >= 4 ? "bg-amber-500" : "bg-red-500")}
            style={{ height: `${Math.max(8, p.interest * 10)}%` }} />
        ))}
      </div>
      <p className="text-[10px] text-muted-foreground -mt-2">Interest page by page (hover for the reaction)</p>
      <List title="Questions they'll ask" items={data.overall.top_questions} icon={HelpCircle} tone="text-primary" />
      {data.overall.what_would_change_my_mind && (
        <p className="text-xs"><span className="font-semibold">What would change their mind: </span>{data.overall.what_would_change_my_mind}</p>
      )}
      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground">Page-by-page reactions</summary>
        <div className="mt-2 space-y-2">
          {data.pages.map((p, i) => (
            <div key={i} className="border-l-2 pl-2" style={{ borderColor: p.interest >= 7 ? "#10b981" : p.interest >= 4 ? "#f59e0b" : "#ef4444" }}>
              <p className="font-medium">{where(p, names, many)} · {p.interest}/10</p>
              {p.reaction && <p className="text-muted-foreground">{p.reaction}</p>}
              {p.question && <p><HelpCircle className="inline h-3 w-3 mr-1" />{p.question}</p>}
              {p.red_flag && <p className="text-red-500"><Flag className="inline h-3 w-3 mr-1" />{p.red_flag}</p>}
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}

// ── Practice from real behaviour ────────────────────────────────────────────
export interface PracticeData { investor: string; items: Array<{ question: string; why: string; how_to_answer: string } & Ref> }
export function PracticeView({ data, names = {} }: { data: PracticeData; names?: DocNames }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="text-xs text-muted-foreground">Based on what {data.investor} actually read and asked.</p>
      {data.items.map((it, i) => (
        <div key={i} className="rounded-lg border border-border/60 p-3 space-y-1">
          <p className="font-semibold">{i + 1}. {it.question}</p>
          {it.why && <p className="text-xs text-muted-foreground">Why: {it.why}{it.page_no ? ` (${where(it, names, true)})` : ""}</p>}
          {it.how_to_answer && <p className="text-xs flex gap-1"><Lightbulb className="h-3.5 w-3.5 text-amber-500 shrink-0" /> {it.how_to_answer}</p>}
        </div>
      ))}
    </div>
  );
}

// ── What changed between versions ───────────────────────────────────────────
export interface ChangesData {
  from_version: number; to_version: number; headline: string; bullets: string[]; investor_relevant: boolean;
  pushed_at?: string; pushed_count?: number;
}
export function ChangesView({ data }: { data: ChangesData }) {
  return (
    <div className="space-y-2 text-sm">
      <p className="font-semibold">v{data.from_version} → v{data.to_version}: {data.headline}</p>
      <ul className="list-disc pl-5 text-xs space-y-0.5">{data.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>
      {data.pushed_at && <p className="text-[11px] text-emerald-500">Sent to {data.pushed_count ?? 0} investor{data.pushed_count === 1 ? "" : "s"} on {new Date(data.pushed_at).toLocaleDateString()}</p>}
    </div>
  );
}
