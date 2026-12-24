// ── Portal › Startups: everyone side by side; cards on phones, a table on computers ──
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Empty, Trail } from "@/components/cohort/Parts";
import { agoWords, type Overview, type StartupRow } from "@/lib/cohort";

const SORTS = { name: "Name", behind: "Fewest milestones done", quiet: "Longest without work", deck: "Lowest deck score" } as const;
type Sort = keyof typeof SORTS;
export function sortStartups(rows: StartupRow[], by: Sort): StartupRow[] {
  const k: Record<Sort, (r: StartupRow) => number | string> = { name: (r) => r.name.toLowerCase(), behind: (r) => r.done, quiet: (r) => r.last_work ?? "", deck: (r) => r.deck?.now ?? 999 };
  return [...rows].sort((a, b) => { const x = k[by](a), y = k[by](b); return x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name); });
}
const None = () => <span className="text-muted-foreground">Not shared</span>;

export function Startups({ v }: { v: Overview }) {
  const [q, setQ] = useState(""), [by, setBy] = useState<Sort>("name"), [shown, setShown] = useState(20);
  const navigate = useNavigate();
  const base = `/portal/${v.cohort.id}/startups`;
  const rows = useMemo(() => sortStartups(v.startups.filter((s) => `${s.name} ${s.founders.join(" ")} ${s.sector ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())), by), [v.startups, q, by]);
  const tracker = (s: StartupRow) => (!s.joined ? "" : !s.shares_tracker || !s.tracker ? <None /> : `${s.tracker.contacted} contacted, ${s.tracker.met} met`);
  if (!v.startups.length) return <><h1 className="text-xl font-extrabold">Startups</h1><Empty>{v.role === "mentor" ? "No startups are assigned to you yet. The programme admin does that on each startup's page." : <>No startups yet. <Link to={`/portal/${v.cohort.id}/people`} className="font-semibold text-accent">Invite founders</Link></>}</Empty></>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3"><h1 className="mr-auto text-xl font-extrabold">Startups</h1>
        <Input aria-label="Search startups" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} className="h-11 w-full sm:w-52" />
        <select aria-label="Sort by" value={by} onChange={(e) => setBy(e.target.value as Sort)} className="h-11 w-full rounded-md border border-input bg-background px-3 text-base sm:w-60 md:text-sm">{Object.entries(SORTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      {!rows.length && <Empty>No startup matches "{q}".</Empty>}
      <ul className="space-y-3 lg:hidden">{rows.slice(0, shown).map((s) => (
        <li key={s.id}><Link to={`${base}/${s.id}`} data-testid="startup-row"><Card className="space-y-1 p-4 hover:border-accent/50">
          <p className="font-bold">{s.name}</p>
          {!s.joined ? <p className="text-sm text-muted-foreground">Invited, not joined yet</p> : <>
            <p className="text-sm text-muted-foreground">{s.founders.join(", ")}{s.sector ? ` · ${s.sector}` : ""}</p>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
              <div><dt className="text-xs text-muted-foreground">Milestones</dt><dd>{s.done} of {s.total}</dd></div><div><dt className="text-xs text-muted-foreground">Last work</dt><dd>{s.shares_progress ? agoWords(s.last_work, v.cohort.today) : <None />}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Deck</dt><dd>{s.deck ? <Trail scores={s.deck.trail} /> : <None />}</dd></div><div><dt className="text-xs text-muted-foreground">Investors</dt><dd>{tracker(s)}</dd></div>
            </dl></>}
        </Card></Link></li>
      ))}</ul>
      <Card className="hidden overflow-x-auto lg:block"><table className="w-full text-sm">
        <thead><tr className="border-b text-left text-xs text-muted-foreground">{["Startup", "Milestones", "Deck", "Pitch at start", "Investors", "Last work", "Mentor"].map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
        <tbody>{rows.slice(0, shown).map((s) => (
          <tr key={s.id} className="cursor-pointer border-b border-border/50 last:border-0 hover:bg-muted/40" onClick={() => navigate(`${base}/${s.id}`)} data-testid="startup-row">
            <th scope="row" className="px-4 py-3 text-left"><Link to={`${base}/${s.id}`} className="font-bold hover:text-accent" onClick={(e) => e.stopPropagation()}>{s.name}</Link><span className="block text-xs font-normal text-muted-foreground">{s.joined ? s.founders.join(", ") : "Invited, not joined yet"}</span></th>
            <td className="px-4 py-3 tabular-nums">{s.done} of {s.total}</td>
            <td className="px-4 py-3">{!s.joined ? "" : s.deck ? <Trail scores={s.deck.trail} /> : <None />}</td>
            <td className="px-4 py-3 tabular-nums">{!s.joined ? "" : s.pitch ? s.pitch.baseline ?? <span className="text-muted-foreground">None yet</span> : <None />}</td>
            <td className="px-4 py-3">{tracker(s)}</td>
            <td className="px-4 py-3">{!s.joined ? "" : s.shares_progress ? agoWords(s.last_work, v.cohort.today) : <None />}</td>
            <td className="px-4 py-3">{s.mentors.join(", ") || <span className="text-muted-foreground">None</span>}</td>
          </tr>))}</tbody></table></Card>
      {rows.length > shown && <Button variant="outline" className="h-11 w-full" onClick={() => setShown(shown + 20)}>Show 20 more</Button>}
      <p className="text-xs text-muted-foreground">Scores are for coaching, not ranking: each startup began somewhere different. Founders choose what they share.</p>
    </div>
  );
}
