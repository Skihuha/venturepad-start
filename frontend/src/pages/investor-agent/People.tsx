// Investor Match: the fund's people and who to email first.
import { Linkedin, Mail, UserCheck } from "@/components/icons";
import { cn } from "@/lib/utils";
import { type AgentResult, linkedinSearch, type Level, LEVEL_LABEL, type TeamPerson, type WhoToEmail } from "@/lib/investor-agent";
import { host } from "./shared";

export const LEVEL_ORDER: Level[] = ["associate", "principal", "venture_partner", "analyst", "scout", "partner", "leader", "other"];
export const EVIDENCE_LABEL: Record<string, string> = { deal_quote: "quoted in deal news", team_page: "their team page", listing: "investor directory", board: "board seat", event: "event speaker" };

export function WhoBlock({ w, org }: { w: WhoToEmail; org: string }) {
  return (
    <div className="rounded-md border border-primary/40 bg-primary/5 p-3 space-y-1" data-testid="agent-who">
      <p className="text-xs font-semibold uppercase tracking-wide text-primary flex items-center gap-1"><UserCheck className="h-3.5 w-3.5" /> Email first</p>
      <p className="text-sm"><span className="font-semibold">{w.name}</span>{w.title ? <span className="text-muted-foreground"> · {w.title}</span> : null}</p>
      <p className="text-xs text-muted-foreground">{w.why}</p>
      <div className="flex flex-wrap items-center gap-x-3 text-xs">
        {w.email && <a href={`mailto:${w.email}`} className="inline-flex items-center gap-1 text-primary hover:underline min-h-[32px]"><Mail className="h-3.5 w-3.5" />{w.email}</a>}
        <a href={w.linkedin ?? linkedinSearch(w.name, org)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline min-h-[32px]">
          <Linkedin className="h-3.5 w-3.5" />{w.linkedin ? "LinkedIn" : "Find on LinkedIn"}
        </a>
        {w.source && /^https?:/.test(w.source) && <a href={w.source} target="_blank" rel="noreferrer" className="text-muted-foreground hover:underline min-h-[32px] inline-flex items-center">({host(w.source)})</a>}
      </div>
    </div>
  );
}

export function TeamRow({ t, org }: { t: TeamPerson; org: string }) {
  const ev = t.evidence.find((e) => /^https?:/.test(e.url));
  return (
    <div className="text-sm flex flex-wrap items-center gap-x-2">
      <span className="font-medium">{t.name}</span>
      <span className="text-muted-foreground">· {t.title || LEVEL_LABEL[t.level]}</span>
      <a href={t.linkedin ?? linkedinSearch(t.name, org)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline text-xs min-h-[32px]">
        <Linkedin className="h-3.5 w-3.5" />{t.linkedin ? "LinkedIn" : "Find on LinkedIn"}
      </a>
      {ev && <a href={ev.url} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground hover:underline" title="Where we found this person">({EVIDENCE_LABEL[ev.kind] ?? host(ev.url)})</a>}
    </div>
  );
}

export function PersonRow({ p, org, indent }: { p: AgentResult["people"][number]; org: string; indent?: boolean }) {
  return (
    <div className={cn("text-sm flex flex-wrap items-center gap-x-2", indent && "pl-3")}>
      <span className="font-medium">{p.name}</span>{p.role && <span className="text-muted-foreground">· {p.role}</span>}
      <a href={p.linkedin ?? linkedinSearch(p.name, org)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline text-xs min-h-[32px]">
        <Linkedin className="h-3.5 w-3.5" />{p.linkedin ? "LinkedIn" : "Find on LinkedIn"}
      </a>
      <a href={p.source} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground hover:underline" title="Where we found this name">({host(p.source)})</a>
    </div>
  );
}
