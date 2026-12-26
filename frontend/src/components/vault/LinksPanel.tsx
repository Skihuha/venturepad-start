// ── Links & activity: who read what, how hot each investor is, where they stopped ──
import { askConfirm } from "@/components/ui/confirm";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, Copy, Download, Eye, FileSignature, Link2, Loader2, MessageSquare, Pencil, Power, Share2, Trash2, Users,
  Clock, TrendingDown, Dumbbell, UsersRound, FolderOpen,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  deleteShare, folderActivity, linkStats, listAgreements, listEvents, listQuestions, listRoomItems, orderFolders, pageStatsFor,
  previewUrl, shareUrl, updateShare, visitsFor, type FolderActivity,
  type LinkStats, type PageAgg, type Question, type Room, type Share, type VaultDoc, type ViewEvent, type Visit,
} from "@/lib/vault-api";
import { biggestDropoff, fmtDuration, funnel, heatScore, pageStatsFromAgg, type Heat } from "@/lib/dataroom-metrics";
import { EmptyState, HeatBadge, docTitle, errMsg, fmtDate, timeAgo } from "./common";
import { InsightShell, useInsight } from "./DocWorkspace";
import { PracticeView, type PracticeData } from "./InsightViews";
import { FollowUpCard } from "./NextSteps";

/** Everything the lists need, counted in the database (one row per link, however busy it is). */
export interface Activity { stats: Map<string, LinkStats>; questions: Question[]; events: ViewEvent[] }

export function useActivity(shares: Share[]) {
  const [data, setData] = useState<Activity | null>(null);
  const [tick, setTick] = useState(0);
  const ids = shares.map((s) => s.id).join(",");
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      linkStats().catch(() => [] as LinkStats[]),
      listQuestions().catch(() => [] as Question[]),
      ids ? listEvents(undefined, 40).catch(() => [] as ViewEvent[]) : Promise.resolve([] as ViewEvent[]),
    ]).then(([stats, questions, events]) => {
      if (!cancelled) setData({ stats: new Map(stats.map((r) => [r.share_id, r])), questions, events });
    });
    return () => { cancelled = true; };
  }, [ids, tick]);
  return { data, refresh: () => setTick((t) => t + 1) };
}

export function shareHeat(share: Share, a: Activity): Heat & { visits: number; stats: LinkStats | null } {
  const st = a.stats.get(share.id) ?? null;
  if (!st) return { ...heatScore({ visits: 0, lastActivity: null, totalSeconds: 0, pagesSeen: 0, totalPages: 0, downloads: 0, questions: 0, returnVisits: 0 }), visits: 0, stats: null };
  const heat = heatScore({
    visits: st.visits,
    lastActivity: st.last_activity ?? share.last_viewed_at,
    totalSeconds: Number(st.total_seconds),
    pagesSeen: st.pages_seen,
    totalPages: st.total_pages,
    downloads: st.downloads,
    questions: st.questions,
    returnVisits: Math.max(0, st.visits - 1),
    teamLinks: st.team_links,
  });
  return { ...heat, visits: st.visits, stats: st };
}

export function targetName(share: Share, docs: VaultDoc[], rooms: Room[]) {
  if (share.file_id) { const d = docs.find((x) => x.id === share.file_id); return d ? docTitle(d) : "Document"; }
  if (share.room_id) return rooms.find((r) => r.id === share.room_id)?.name ?? "Data room";
  return "Whole vault";
}
export const whoFor = (s: Share) => s.investor_name ? `${s.investor_name}${s.investor_firm ? ` · ${s.investor_firm}` : ""}` : s.label || s.investor_firm || "Unnamed link";

export function LinksPanel({ shares, setShares, docs, rooms, selectedId, setSelectedId, onEdit, onNew }: {
  shares: Share[]; setShares: React.Dispatch<React.SetStateAction<Share[]>>; docs: VaultDoc[]; rooms: Room[];
  selectedId: string | null; setSelectedId: (id: string | null) => void; onEdit: (s: Share) => void; onNew: () => void;
}) {
  const { toast } = useToast();
  const { data, refresh } = useActivity(shares);
  const selected = shares.find((s) => s.id === selectedId) ?? null;
  const replace = (u: Share) => setShares((l) => l.map((x) => (x.id === u.id ? u : x)));

  const toggle = async (s: Share) => {
    try { replace(await updateShare(s.id, { is_active: !s.is_active })); }
    catch (e) { toast({ variant: "destructive", title: "Couldn't change the link", description: errMsg(e) }); }
  };
  const remove = async (s: Share) => {
    if (!(await askConfirm({ title: "Delete this link?", body: "Anyone who has it loses access, and its activity is deleted.", action: "Delete link" }))) return;
    try { await deleteShare(s.id); setShares((l) => l.filter((x) => x.id !== s.id && x.parent_share_id !== s.id)); setSelectedId(null); }
    catch (e) { toast({ variant: "destructive", title: "Delete failed", description: errMsg(e) }); }
  };
  const copy = (s: Share) => navigator.clipboard.writeText(shareUrl(s.token)).then(() => toast({ title: "Link copied" }));

  if (selected) {
    return <LinkDetail share={selected} shares={shares} docs={docs} rooms={rooms} activity={data} onBack={() => setSelectedId(selected.parent_share_id ?? null)}
      onSelect={setSelectedId} onCopy={() => copy(selected)} onEdit={() => onEdit(selected)} onToggle={() => toggle(selected)}
      onDelete={() => remove(selected)} onRefresh={refresh} onChanged={replace} />;
  }

  const top = shares.filter((s) => !s.parent_share_id);
  if (!top.length) {
    return <EmptyState icon={Share2} title="No links yet" body="Make one link per investor. You'll see who opened it, which pages they read and when they come back.">
      <Button onClick={onNew}><Share2 className="h-4 w-4 mr-1.5" /> Share something</Button>
    </EmptyState>;
  }

  const rows = top.map((s) => ({ s, heat: data ? shareHeat(s, data) : null }))
    .sort((a, b) => Number(b.s.is_active) - Number(a.s.is_active) || (b.heat?.score ?? 0) - (a.heat?.score ?? 0));

  return (
    <div className="space-y-2">
      {rows.map(({ s, heat }) => {
        const team = heat?.stats?.team_links ?? 0;
        return (
          <div key={s.id} onClick={() => setSelectedId(s.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setSelectedId(s.id)}
            className={cn("flex items-center gap-3 rounded-lg border p-3 cursor-pointer transition-colors hover:border-primary/30", s.is_active ? "border-border/60" : "border-border/40 opacity-60")}>
            <Link2 className="h-4 w-4 text-muted-foreground shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-medium truncate">{whoFor(s)}</p>
                {heat && <HeatBadge heat={heat} />}
                {team > 0 && <Badge variant="outline" className="text-xs gap-1 border-emerald-500/40 text-emerald-500"><UsersRound className="h-2.5 w-2.5" /> +{team} colleague{team > 1 ? "s" : ""}</Badge>}
                {s.purpose === "advisor" && <Badge variant="outline" className="text-xs">Advisor review</Badge>}
                {!s.is_active && <Badge variant="outline" className="text-xs">Off</Badge>}
              </div>
              <p className="text-xs text-muted-foreground truncate">
                {targetName(s, docs, rooms)} · {heat ? `${heat.visits} visit${heat.visits === 1 ? "" : "s"}` : "…"} · last opened {timeAgo(s.last_viewed_at)}
                {s.followed_up_at ? ` · followed up ${timeAgo(s.followed_up_at)}` : ""}
              </p>
            </div>
            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); copy(s); }} aria-label="Copy link"><Copy className="h-3.5 w-3.5" /></Button>
          </div>
        );
      })}
    </div>
  );
}

// ── One link in depth ───────────────────────────────────────────────────────
function LinkDetail({ share, shares, docs, rooms, activity, onBack, onSelect, onCopy, onEdit, onToggle, onDelete, onRefresh, onChanged }: {
  share: Share; shares: Share[]; docs: VaultDoc[]; rooms: Room[]; activity: Activity | null;
  onBack: () => void; onSelect: (id: string) => void; onCopy: () => void; onEdit: () => void; onToggle: () => void;
  onDelete: () => void; onRefresh: () => void; onChanged: (s: Share) => void;
}) {
  const [ndas, setNdas] = useState<Array<{ viewer_name: string; viewer_email: string | null; accepted_at: string }>>([]);
  const [pages, setPages] = useState<PageAgg[] | null>(null);
  const [visits, setVisits] = useState<Visit[] | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => { if (share.requires_nda) listAgreements(share.id).then(setNdas).catch(() => setNdas([])); }, [share.id, share.requires_nda]);
  useEffect(() => {
    setPages(null); setVisits(null);
    pageStatsFor(share.id).then(setPages).catch(() => setPages([]));
    visitsFor(share.id).then(setVisits).catch(() => setVisits([]));
  }, [share.id, tick]);
  const practice = useInsight<PracticeData>("practice", share.id);
  const names = Object.fromEntries(docs.map((d) => [d.id, docTitle(d)]));

  const heat = activity ? shareHeat(share, activity) : null;
  const questions = activity?.questions.filter((q) => q.share_id === share.id && q.kind !== "comment") ?? [];
  const comments = activity?.questions.filter((q) => q.share_id === share.id && q.kind === "comment") ?? [];
  const team = shares.filter((s) => s.parent_share_id === share.id);
  const parent = share.parent_share_id ? shares.find((s) => s.id === share.parent_share_id) : null;
  const readDocs = useMemo(() => !pages ? [] : docs.filter((d) => d.page_count > 0 && (d.kind === "pdf" || d.kind === "slides" || d.kind === "doc")
    && pages.some((p) => p.file_id === d.id && p.version === d.version)), [pages, docs]);
  const refresh = () => { setTick((t) => t + 1); onRefresh(); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onBack} aria-label={parent ? "Back to the original link" : "All links"}><ArrowLeft className="h-4 w-4" /></Button>
        <div className="min-w-0 flex-1">
          <p className="font-semibold truncate">{whoFor(share)}</p>
          <p className="text-xs text-muted-foreground truncate">
            {parent ? `Shared by ${share.invited_by ?? whoFor(parent)} · ` : ""}{targetName(share, docs, rooms)} · created {fmtDate(share.created_at)}{share.expires_at ? ` · expires ${fmtDate(share.expires_at)}` : ""}
          </p>
        </div>
        <div className="flex gap-1 flex-wrap">
          <Button size="sm" variant="outline" onClick={onCopy}><Copy className="h-3.5 w-3.5 mr-1" /> Copy</Button>
          <Button size="sm" variant="ghost" onClick={() => window.open(previewUrl(share.token), "_blank", "noopener")}
            title="Open it exactly as this investor sees it. Nothing is recorded.">
            <Eye className="h-3.5 w-3.5 mr-1" /> View as investor
          </Button>
          <Button size="sm" variant="ghost" onClick={onEdit}><Pencil className="h-3.5 w-3.5 mr-1" /> Settings</Button>
          <Button size="sm" variant="ghost" onClick={onToggle}><Power className="h-3.5 w-3.5 mr-1" /> {share.is_active ? "Turn off" : "Turn on"}</Button>
          <Button size="icon" variant="ghost" className="h-9 w-9 text-destructive" onClick={onDelete} aria-label="Delete link"><Trash2 className="h-4 w-4" /></Button>
        </div>
      </div>

      {!activity ? <div className="py-10 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div> : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <Stat icon={Eye} label="Visits" value={String(heat?.visits ?? 0)} />
            <Stat icon={Clock} label="Time reading" value={fmtDuration(Number(heat?.stats?.total_seconds ?? 0) * 1000)} />
            <Stat icon={Download} label="Downloads" value={String(heat?.stats?.downloads ?? 0)} />
            <Stat icon={MessageSquare} label="Questions" value={String(questions.length)} />
          </div>
          {heat && heat.visits > 0 && (
            <Card className="p-3 flex items-start gap-3">
              <HeatBadge heat={heat} />
              <p className="text-xs text-muted-foreground">{heat.reasons.length ? heat.reasons.join(" · ") : "Opened, but not much reading yet."}</p>
            </Card>
          )}

          {share.purpose === "investor" && <FollowUpCard share={share} heat={heat} docs={docs} rooms={rooms} onChanged={onChanged} />}

          {team.length > 0 && (
            <Card className="p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-1.5"><UsersRound className="h-4 w-4 text-emerald-500" /> Shared with their team</p>
              <p className="text-xs text-muted-foreground">Each colleague got a link of their own, so you see what they read. A deck moving inside a fund is one of the strongest signals you can get.</p>
              {team.map((t) => {
                const h = shareHeat(t, activity);
                return (
                  <button key={t.id} onClick={() => onSelect(t.id)} className="w-full flex items-center gap-2 rounded-md p-1.5 text-left hover:bg-muted/50">
                    <span className="text-sm truncate flex-1">{whoFor(t)}</span>
                    <HeatBadge heat={h} />
                  </button>
                );
              })}
            </Card>
          )}

          {!share.file_id && <FolderCard share={share} rooms={rooms} tick={tick} />}

          {pages === null ? <div className="py-4 flex justify-center"><Loader2 className="h-4 w-4 animate-spin" /></div>
            : readDocs.map((d) => <PageChart key={d.id} doc={d} rows={pages} />)}

          {comments.length > 0 && (
            <Card className="p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-1.5"><MessageSquare className="h-4 w-4" /> Comments</p>
              {comments.map((c) => (
                <div key={c.id} className="text-xs border-l-2 border-primary/40 pl-2">
                  <p className="text-muted-foreground">{c.viewer_name || c.viewer_email || "Reviewer"}{c.page_no ? ` · ${names[c.file_id ?? ""] ?? "document"} p.${c.page_no}` : ""} · {timeAgo(c.created_at)}</p>
                  <p className="whitespace-pre-line">{c.body}</p>
                </div>
              ))}
            </Card>
          )}

          <Card className="p-4 space-y-2">
            <p className="text-sm font-semibold flex items-center gap-1.5"><Users className="h-4 w-4" /> Visits</p>
            {visits === null ? <Loader2 className="h-4 w-4 animate-spin" /> : visits.length === 0 ? <p className="text-xs text-muted-foreground">Not opened yet.</p> : (
              <div className="divide-y divide-border/50">
                {visits.map((v) => (
                  <div key={v.visit_id} className="py-2 flex items-center gap-3 text-xs">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{v.viewer_name || v.viewer_email || "Anonymous"}{v.viewer_name && v.viewer_email ? <span className="text-muted-foreground font-normal"> · {v.viewer_email}</span> : null}</p>
                      <p className="text-muted-foreground">{new Date(v.started_at).toLocaleString()}{v.user_agent && /Mobile|Android|iPhone/i.test(v.user_agent) ? " · on a phone" : ""}</p>
                    </div>
                    <span className="tabular-nums text-muted-foreground shrink-0">{fmtDuration(v.seconds * 1000)}</span>
                    {v.downloads > 0 && <Badge variant="outline" className="text-xs">downloaded</Badge>}
                    {v.voice && <Badge variant="outline" className="text-xs">heard voice notes</Badge>}
                  </div>
                ))}
              </div>
            )}
            <button className="text-xs text-muted-foreground hover:text-foreground" onClick={refresh}>Refresh</button>
          </Card>

          {share.purpose === "investor" && (
            <Card className="p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-1.5"><Dumbbell className="h-4 w-4" /> Prepare for your next conversation</p>
              <InsightShell {...practice} has={!!practice.insight} cta="What will they ask me?" when={practice.insight?.created_at}
                onRun={() => practice.run("practice", { share_id: share.id })}>
                {practice.insight ? <PracticeView data={practice.insight.data} names={names} /> : !practice.running && (
                  <p className="text-xs text-muted-foreground">Uses the pages this investor lingered on and the questions they asked to predict their hardest questions.</p>
                )}
              </InsightShell>
            </Card>
          )}

          {share.requires_nda && (
            <Card className="p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-1.5"><FileSignature className="h-4 w-4" /> NDA signatures</p>
              {ndas.length === 0 ? <p className="text-xs text-muted-foreground">None yet.</p> : ndas.map((n, i) => (
                <p key={i} className="text-xs">{n.viewer_name}{n.viewer_email ? ` · ${n.viewer_email}` : ""} <span className="text-muted-foreground">— {new Date(n.accepted_at).toLocaleString()}</span></p>
              ))}
            </Card>
          )}
        </>
      )}
    </div>
  );
}

// ── Welcome screen and folders: did they go in, and what did they look at? ──
function FolderCard({ share, rooms, tick }: { share: Share; rooms: Room[]; tick: number }) {
  const [act, setAct] = useState<FolderActivity | null>(null);
  const [all, setAll] = useState<string[]>([]);
  useEffect(() => {
    folderActivity(share.id).then(setAct).catch(() => setAct(null));
    if (share.room_id) {
      const own = rooms.find((r) => r.id === share.room_id)?.branding?.folder_order ?? [];
      listRoomItems(share.room_id).then((items) => {
        const names = orderFolders(items.map((i) => i.folder || "Other"), own);
        const only = share.visible_sections ?? [];
        setAll(only.length ? names.filter((n) => only.includes(n)) : names);
      }).catch(() => setAll([]));
    }
  }, [share.id, share.room_id, share.visible_sections, rooms, tick]);
  if (!act || (act.covers === 0 && act.entered === 0)) return null;
  const opened = new Map(act.folders.map((f) => [f.name, f.visits]));
  const names = all.length ? all : orderFolders(act.folders.map((f) => f.name));
  const skipped = names.filter((n) => !opened.has(n));
  return (
    <Card className="p-4 space-y-3">
      <p className="text-sm font-semibold flex items-center gap-1.5"><FolderOpen className="h-4 w-4" /> Welcome screen and folders</p>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-muted/40 p-2"><p className="text-lg font-semibold tabular-nums">{act.covers}</p><p className="text-xs text-muted-foreground">saw the welcome</p></div>
        <div className="rounded-lg bg-muted/40 p-2"><p className="text-lg font-semibold tabular-nums">{act.entered}</p><p className="text-xs text-muted-foreground">went in</p></div>
        <div className="rounded-lg bg-muted/40 p-2"><p className="text-lg font-semibold tabular-nums">{act.withEmail}</p><p className="text-xs text-muted-foreground">left their email</p></div>
      </div>
      {act.covers > 0 && act.entered < act.covers && (
        <p className="text-xs text-muted-foreground">
          {act.covers - Math.min(act.entered, act.covers)} visit{act.covers - act.entered === 1 ? "" : "s"} stopped at the welcome screen. A shorter welcome or the email set to “let them skip it” can help.
        </p>
      )}
      {names.length > 0 && act.entered > 0 && (
        <div className="space-y-1">
          {names.map((n) => {
            const v = opened.get(n) ?? 0;
            const pct = act.entered ? Math.min(100, Math.round((v / act.entered) * 100)) : 0;
            return (
              <div key={n} className="flex items-center gap-2 text-xs">
                <span className="w-36 truncate">{n}</span>
                <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden"><div className="h-full bg-primary" style={{ width: `${pct}%` }} /></div>
                <span className="w-20 text-right tabular-nums text-muted-foreground">{v ? `${v} visit${v === 1 ? "" : "s"}` : "not opened"}</span>
              </div>
            );
          })}
        </div>
      )}
      {skipped.length > 0 && act.entered > 0 && (
        <p className="text-xs text-muted-foreground">Nobody has opened {skipped.join(", ")} yet.</p>
      )}
    </Card>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Eye; label: string; value: string }) {
  return (
    <Card className="p-3">
      <p className="text-xs text-muted-foreground flex items-center gap-1"><Icon className="h-3 w-3" /> {label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
    </Card>
  );
}

/** Time per page (bars) and how many readers reached each page. */
export function PageChart({ doc, rows }: { doc: VaultDoc; rows: PageAgg[] }) {
  const stats = pageStatsFromAgg(rows, doc.id, doc.version, doc.page_count);
  const reach = funnel(stats);
  const drop = biggestDropoff(stats);
  const max = Math.max(1, ...stats.map((s) => s.avgMs));
  const top = [...stats].sort((a, b) => b.avgMs - a.avgMs)[0];
  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold truncate">{docTitle(doc)}</p>
        <span className="text-xs text-muted-foreground shrink-0">v{doc.version} · average time per page</span>
      </div>
      <div className="flex items-end gap-[3px] h-28" role="img" aria-label={`Reading time per page for ${docTitle(doc)}`}>
        {stats.map((s, i) => (
          <div key={s.page_no} className="flex-1 min-w-[3px] h-full flex flex-col justify-end group relative">
            <div className={cn("rounded-t transition-colors", s.viewers ? "bg-primary/70 group-hover:bg-primary" : "bg-muted")}
              style={{ height: `${s.viewers ? Math.max(4, (s.avgMs / max) * 100) : 3}%` }} />
            <div className="pointer-events-none absolute bottom-full mb-1 left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap rounded bg-popover border border-border px-2 py-1 text-xs shadow z-10">
              Page {s.page_no}: {fmtDuration(s.avgMs)} avg · {reach[i]}% reached
            </div>
          </div>
        ))}
      </div>
      <div className="flex justify-between text-xs text-muted-foreground -mt-1"><span>1</span><span>{doc.page_count}</span></div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {top && top.avgMs > 0 && <span>Most time: <b>page {top.page_no}</b> ({fmtDuration(top.avgMs)})</span>}
        <span>Reached the last page: <b>{reach[reach.length - 1] ?? 0}%</b></span>
        {drop && drop.lost >= 20 && <span className="text-amber-500 flex items-center gap-1"><TrendingDown className="h-3 w-3" /> {drop.lost}% stopped after page {drop.page_no}</span>}
      </div>
    </Card>
  );
}
