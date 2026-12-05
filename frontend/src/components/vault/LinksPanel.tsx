// ── Links & activity: who read what, how hot each investor is, where they stopped ──
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, Copy, Download, Eye, FileSignature, Link2, Loader2, MessageSquare, Pencil, Power, Share2, Trash2, Users,
  Clock, TrendingDown, Dumbbell,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  deleteShare, listAgreements, listEvents, listPageViews, listQuestions, listRoomItems, shareUrl, updateShare,
  type PageView, type Question, type Room, type Share, type VaultDoc, type ViewEvent,
} from "@/lib/vault-api";
import { biggestDropoff, fmtDuration, funnel, heatScore, pageStats, type Heat } from "@/lib/dataroom-metrics";
import { EmptyState, HeatBadge, docTitle, errMsg, fmtDate, timeAgo } from "./common";
import { InsightShell, useInsight } from "./DocWorkspace";
import { PracticeView, type PracticeData } from "./InsightViews";

export interface Activity { events: ViewEvent[]; pages: PageView[]; questions: Question[]; roomFiles: Record<string, string[]> }

export function useActivity(shares: Share[]) {
  const [data, setData] = useState<Activity | null>(null);
  const [tick, setTick] = useState(0);
  const ids = shares.map((s) => s.id).join(",");
  useEffect(() => {
    let cancelled = false;
    const shareIds = ids ? ids.split(",") : [];
    const roomIds = [...new Set(shares.map((s) => s.room_id).filter(Boolean) as string[])];
    Promise.all([
      shareIds.length ? listEvents(shareIds, 3000) : Promise.resolve([]),
      listPageViews(shareIds),
      listQuestions().catch(() => []),
      Promise.all(roomIds.map((r) => listRoomItems(r).then((items) => [r, items.map((i) => i.file_id)] as const).catch(() => [r, []] as const))),
    ]).then(([events, pages, questions, rooms]) => {
      if (!cancelled) setData({ events, pages, questions, roomFiles: Object.fromEntries(rooms) });
    }).catch(() => { if (!cancelled) setData({ events: [], pages: [], questions: [], roomFiles: {} }); });
    return () => { cancelled = true; };
  }, [ids, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, refresh: () => setTick((t) => t + 1) };
}

/** Files a link shows (for page coverage). */
function filesFor(share: Share, docs: VaultDoc[], a: Activity): VaultDoc[] {
  if (share.file_id) return docs.filter((d) => d.id === share.file_id);
  if (share.room_id) { const ids = new Set(a.roomFiles[share.room_id] ?? []); return docs.filter((d) => ids.has(d.id)); }
  return docs;
}

export function shareHeat(share: Share, docs: VaultDoc[], a: Activity): Heat & { visits: number } {
  const ev = a.events.filter((e) => e.share_id === share.id);
  const opens = ev.filter((e) => e.event === "room_open");
  const visits = new Set(opens.map((e) => e.visit_id ?? e.id)).size;
  const files = filesFor(share, docs, a);
  const current = new Map(files.map((f) => [f.id, f.version]));
  const seen = new Set(a.pages.filter((p) => p.share_id === share.id && current.get(p.file_id) === p.version).map((p) => `${p.file_id}:${p.page_no}`));
  const totalPages = files.reduce((n, f) => n + (f.kind === "sheet" ? f.sheet_meta?.length ?? 1 : f.page_count || 0), 0);
  const heat = heatScore({
    visits,
    lastActivity: ev[0]?.created_at ?? share.last_viewed_at,
    totalSeconds: opens.reduce((n, e) => n + (e.duration_seconds ?? 0), 0),
    pagesSeen: seen.size,
    totalPages,
    downloads: ev.filter((e) => e.event === "download").length,
    questions: a.questions.filter((q) => q.share_id === share.id).length,
    returnVisits: Math.max(0, visits - 1),
  });
  return { ...heat, visits };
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

  const toggle = async (s: Share) => {
    try { const u = await updateShare(s.id, { is_active: !s.is_active }); setShares((l) => l.map((x) => (x.id === u.id ? u : x))); }
    catch (e) { toast({ variant: "destructive", title: "Couldn't change the link", description: errMsg(e) }); }
  };
  const remove = async (s: Share) => {
    if (!confirm("Delete this link? Anyone who has it loses access, and its activity is deleted.")) return;
    try { await deleteShare(s.id); setShares((l) => l.filter((x) => x.id !== s.id)); setSelectedId(null); }
    catch (e) { toast({ variant: "destructive", title: "Delete failed", description: errMsg(e) }); }
  };
  const copy = (s: Share) => navigator.clipboard.writeText(shareUrl(s.token)).then(() => toast({ title: "Link copied" }));

  if (selected) {
    return <LinkDetail share={selected} docs={docs} rooms={rooms} activity={data} onBack={() => setSelectedId(null)}
      onCopy={() => copy(selected)} onEdit={() => onEdit(selected)} onToggle={() => toggle(selected)} onDelete={() => remove(selected)} onRefresh={refresh} />;
  }

  if (!shares.length) {
    return <EmptyState icon={Share2} title="No links yet" body="Make one link per investor. You'll see who opened it, which pages they read and when they come back.">
      <Button onClick={onNew}><Share2 className="h-4 w-4 mr-1.5" /> Share something</Button>
    </EmptyState>;
  }

  const rows = shares.map((s) => ({ s, heat: data ? shareHeat(s, docs, data) : null }))
    .sort((a, b) => Number(b.s.is_active) - Number(a.s.is_active) || (b.heat?.score ?? 0) - (a.heat?.score ?? 0));

  return (
    <div className="space-y-2">
      {rows.map(({ s, heat }) => (
        <div key={s.id} onClick={() => setSelectedId(s.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setSelectedId(s.id)}
          className={cn("flex items-center gap-3 rounded-xl border p-3 cursor-pointer transition-colors hover:border-primary/30", s.is_active ? "border-border/60" : "border-border/40 opacity-60")}>
          <Link2 className="h-4 w-4 text-muted-foreground shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-sm font-medium truncate">{whoFor(s)}</p>
              {heat && <HeatBadge heat={heat} />}
              {!s.is_active && <Badge variant="outline" className="text-[10px]">Off</Badge>}
            </div>
            <p className="text-[11px] text-muted-foreground truncate">
              {targetName(s, docs, rooms)} · {heat ? `${heat.visits} visit${heat.visits === 1 ? "" : "s"}` : "…"} · last opened {timeAgo(s.last_viewed_at)}
            </p>
          </div>
          <Button size="icon" variant="ghost" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); copy(s); }} aria-label="Copy link"><Copy className="h-3.5 w-3.5" /></Button>
        </div>
      ))}
    </div>
  );
}

// ── One link in depth ───────────────────────────────────────────────────────
function LinkDetail({ share, docs, rooms, activity, onBack, onCopy, onEdit, onToggle, onDelete, onRefresh }: {
  share: Share; docs: VaultDoc[]; rooms: Room[]; activity: Activity | null;
  onBack: () => void; onCopy: () => void; onEdit: () => void; onToggle: () => void; onDelete: () => void; onRefresh: () => void;
}) {
  const [ndas, setNdas] = useState<Array<{ viewer_name: string; viewer_email: string | null; accepted_at: string }>>([]);
  useEffect(() => { if (share.requires_nda) listAgreements(share.id).then(setNdas).catch(() => setNdas([])); }, [share.id, share.requires_nda]);
  const practice = useInsight<PracticeData>("practice", share.id);
  const names = Object.fromEntries(docs.map((d) => [d.id, docTitle(d)]));

  const visits = useMemo(() => {
    if (!activity) return [];
    const ev = activity.events.filter((e) => e.share_id === share.id);
    const by = new Map<string, ViewEvent[]>();
    for (const e of ev) { const k = e.visit_id ?? e.id; by.set(k, [...(by.get(k) ?? []), e]); }
    return [...by.entries()].map(([id, list]) => {
      const open = list.find((e) => e.event === "room_open");
      const ms = activity.pages.filter((p) => p.visit_id === id).reduce((n, p) => n + p.ms, 0);
      return {
        id, when: list[list.length - 1].created_at, name: list.find((e) => e.viewer_name)?.viewer_name ?? null,
        email: list.find((e) => e.viewer_email)?.viewer_email ?? null,
        seconds: Math.max(open?.duration_seconds ?? 0, Math.round(ms / 1000)),
        files: new Set(list.filter((e) => e.file_id).map((e) => e.file_id)).size,
        downloads: list.filter((e) => e.event === "download").length,
        voice: list.some((e) => e.event === "voice_play"),
      };
    }).filter((v) => v.when).sort((a, b) => b.when.localeCompare(a.when));
  }, [activity, share.id]);

  const heat = activity ? shareHeat(share, docs, activity) : null;
  const questions = activity?.questions.filter((q) => q.share_id === share.id) ?? [];
  const readDocs = activity ? docs.filter((d) => activity.pages.some((p) => p.share_id === share.id && p.file_id === d.id && p.version === d.version) && d.kind === "pdf") : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onBack} aria-label="All links"><ArrowLeft className="h-4 w-4" /></Button>
        <div className="min-w-0 flex-1">
          <p className="font-semibold truncate">{whoFor(share)}</p>
          <p className="text-xs text-muted-foreground truncate">{targetName(share, docs, rooms)} · created {fmtDate(share.created_at)}{share.expires_at ? ` · expires ${fmtDate(share.expires_at)}` : ""}</p>
        </div>
        <div className="flex gap-1">
          <Button size="sm" variant="outline" onClick={onCopy}><Copy className="h-3.5 w-3.5 mr-1" /> Copy</Button>
          <Button size="sm" variant="ghost" onClick={onEdit}><Pencil className="h-3.5 w-3.5 mr-1" /> Settings</Button>
          <Button size="sm" variant="ghost" onClick={onToggle}><Power className="h-3.5 w-3.5 mr-1" /> {share.is_active ? "Turn off" : "Turn on"}</Button>
          <Button size="icon" variant="ghost" className="h-9 w-9 text-destructive" onClick={onDelete} aria-label="Delete link"><Trash2 className="h-4 w-4" /></Button>
        </div>
      </div>

      {!activity ? <div className="py-10 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div> : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <Stat icon={Eye} label="Visits" value={String(heat?.visits ?? 0)} />
            <Stat icon={Clock} label="Time reading" value={fmtDuration(visits.reduce((n, v) => n + v.seconds, 0) * 1000)} />
            <Stat icon={Download} label="Downloads" value={String(visits.reduce((n, v) => n + v.downloads, 0))} />
            <Stat icon={MessageSquare} label="Questions" value={String(questions.length)} />
          </div>
          {heat && heat.visits > 0 && (
            <Card className="p-3 flex items-start gap-3">
              <HeatBadge heat={heat} />
              <p className="text-xs text-muted-foreground">{heat.reasons.length ? heat.reasons.join(" · ") : "Opened, but not much reading yet."}</p>
            </Card>
          )}

          {readDocs.map((d) => <PageChart key={d.id} doc={d} rows={activity.pages.filter((p) => p.share_id === share.id)} />)}

          <Card className="p-4 space-y-2">
            <p className="text-sm font-semibold flex items-center gap-1.5"><Users className="h-4 w-4" /> Visits</p>
            {visits.length === 0 ? <p className="text-xs text-muted-foreground">Not opened yet.</p> : (
              <div className="divide-y divide-border/50">
                {visits.slice(0, 50).map((v) => (
                  <div key={v.id} className="py-2 flex items-center gap-3 text-xs">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{v.name || v.email || "Anonymous"}{v.name && v.email ? <span className="text-muted-foreground font-normal"> · {v.email}</span> : null}</p>
                      <p className="text-muted-foreground">{new Date(v.when).toLocaleString()}</p>
                    </div>
                    <span className="tabular-nums text-muted-foreground shrink-0">{fmtDuration(v.seconds * 1000)}</span>
                    {v.downloads > 0 && <Badge variant="outline" className="text-[9px]">downloaded</Badge>}
                    {v.voice && <Badge variant="outline" className="text-[9px]">heard voice notes</Badge>}
                  </div>
                ))}
              </div>
            )}
            <button className="text-[11px] text-muted-foreground hover:text-foreground" onClick={onRefresh}>Refresh</button>
          </Card>

          <Card className="p-4 space-y-2">
            <p className="text-sm font-semibold flex items-center gap-1.5"><Dumbbell className="h-4 w-4" /> Prepare for your next conversation</p>
            <InsightShell {...practice} has={!!practice.insight} cta="What will they ask me?" when={practice.insight?.created_at}
              onRun={() => practice.run("practice", { share_id: share.id })}>
              {practice.insight ? <PracticeView data={practice.insight.data} names={names} /> : !practice.running && (
                <p className="text-xs text-muted-foreground">Uses the pages this investor lingered on and the questions they asked to predict their hardest questions.</p>
              )}
            </InsightShell>
          </Card>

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

function Stat({ icon: Icon, label, value }: { icon: typeof Eye; label: string; value: string }) {
  return (
    <Card className="p-3">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground flex items-center gap-1"><Icon className="h-3 w-3" /> {label}</p>
      <p className="text-lg font-bold tabular-nums">{value}</p>
    </Card>
  );
}

/** Time per page (bars) and how many readers reached each page (line of dots). */
export function PageChart({ doc, rows }: { doc: VaultDoc; rows: PageView[] }) {
  const stats = pageStats(rows, doc.id, doc.version, doc.page_count);
  const reach = funnel(stats);
  const drop = biggestDropoff(stats);
  const max = Math.max(1, ...stats.map((s) => s.avgMs));
  const top = [...stats].sort((a, b) => b.avgMs - a.avgMs)[0];
  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold truncate">{docTitle(doc)}</p>
        <span className="text-[10px] text-muted-foreground shrink-0">v{doc.version} · average time per page</span>
      </div>
      <div className="flex items-end gap-[3px] h-28" role="img" aria-label={`Reading time per page for ${docTitle(doc)}`}>
        {stats.map((s, i) => (
          <div key={s.page_no} className="flex-1 min-w-[3px] h-full flex flex-col justify-end group relative">
            <div className={cn("rounded-t transition-colors", s.viewers ? "bg-primary/70 group-hover:bg-primary" : "bg-muted")}
              style={{ height: `${s.viewers ? Math.max(4, (s.avgMs / max) * 100) : 3}%` }} />
            <div className="pointer-events-none absolute bottom-full mb-1 left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap rounded bg-popover border border-border px-2 py-1 text-[10px] shadow z-10">
              Page {s.page_no}: {fmtDuration(s.avgMs)} avg · {reach[i]}% reached
            </div>
          </div>
        ))}
      </div>
      <div className="flex justify-between text-[10px] text-muted-foreground -mt-1"><span>1</span><span>{doc.page_count}</span></div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {top && top.avgMs > 0 && <span>Most time: <b>page {top.page_no}</b> ({fmtDuration(top.avgMs)})</span>}
        <span>Reached the last page: <b>{reach[reach.length - 1] ?? 0}%</b></span>
        {drop && drop.lost >= 20 && <span className="text-amber-500 flex items-center gap-1"><TrendingDown className="h-3 w-3" /> {drop.lost}% stopped after page {drop.page_no}</span>}
      </div>
    </Card>
  );
}
