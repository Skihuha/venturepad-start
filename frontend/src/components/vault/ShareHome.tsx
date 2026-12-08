// ── Vault home: start from what the founder wants to do, not from a file list ──
import { useMemo, useRef, useState } from "react";
import { ArrowRight, Flame, FolderLock, Loader2, MessageSquare, Presentation, Rocket, Send, Upload } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { Room, Share, VaultDoc } from "@/lib/vault-api";
import { DocIcon, HeatBadge, docMeta, docTitle, timeAgo } from "./common";
import { GoogleDialog, ImportDialog, UploadJobs, useUploader } from "./DocumentsPanel";
import { InsightShell, useInsight } from "./DocWorkspace";
import { PreflightView, type PreflightData } from "./InsightViews";
import { shareHeat, targetName, useActivity, whoFor } from "./LinksPanel";
import { NextStepsList } from "./NextSteps";

const EVENT_TEXT: Record<string, string> = {
  room_open: "opened", file_view: "viewed", download: "downloaded", nda_accept: "signed the NDA for",
  voice_play: "played a voice note in", video_play: "watched a video in", link_open: "opened a link in", update_read: "read your updates in",
};

export function ShareHome({ docs, setDocs, rooms, shares, openQuestions, onShareDoc, onGoRooms, onOpenLink, onGoQuestions }: {
  docs: VaultDoc[]; setDocs: React.Dispatch<React.SetStateAction<VaultDoc[]>>; rooms: Room[]; shares: Share[]; openQuestions: number;
  onShareDoc: (d: VaultDoc) => void; onGoRooms: () => void; onOpenLink: (id: string) => void; onGoQuestions: () => void;
}) {
  const [wizard, setWizard] = useState(false);
  const { data } = useActivity(shares);
  const hot = useMemo(() => !data ? [] : shares.filter((s) => s.is_active).map((s) => ({ s, heat: shareHeat(s, data) }))
    .filter((x) => x.heat.visits > 0).sort((a, b) => b.heat.score - a.heat.score).slice(0, 4), [data, shares]);
  const feed = useMemo(() => (data?.events ?? []).filter((e) => EVENT_TEXT[e.event]).slice(0, 8), [data]);
  const shareById = new Map(shares.map((s) => [s.id, s]));

  return (
    <div className="space-y-5">
      <div className="grid md:grid-cols-2 gap-3">
        <button onClick={() => setWizard(true)} className="text-left rounded-2xl border border-primary/30 bg-primary/[0.04] p-5 hover:bg-primary/[0.07] transition-colors group">
          <Presentation className="h-7 w-7 text-primary mb-3" />
          <p className="text-lg font-black">Send my deck</p>
          <p className="text-sm text-muted-foreground mt-1">Check it, get a link for one investor, and see exactly which slides they read.</p>
          <p className="text-sm font-semibold text-primary mt-3 flex items-center gap-1">Start <ArrowRight className="h-4 w-4 group-hover:translate-x-0.5 transition-transform" /></p>
        </button>
        <button onClick={onGoRooms} className="text-left rounded-2xl border border-border/60 p-5 hover:border-primary/30 transition-colors group">
          <FolderLock className="h-7 w-7 text-primary mb-3" />
          <p className="text-lg font-black">Open a data room</p>
          <p className="text-sm text-muted-foreground mt-1">For investors who want to go deeper: a checklist of what to include for your stage, then one link.</p>
          <p className="text-sm font-semibold text-primary mt-3 flex items-center gap-1">{rooms.length ? `${rooms.length} room${rooms.length > 1 ? "s" : ""}` : "Build one"} <ArrowRight className="h-4 w-4 group-hover:translate-x-0.5 transition-transform" /></p>
        </button>
      </div>

      {openQuestions > 0 && (
        <button onClick={onGoQuestions} className="w-full flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 text-left">
          <MessageSquare className="h-5 w-5 text-amber-500" />
          <p className="text-sm flex-1"><b>{openQuestions} investor question{openQuestions > 1 ? "s" : ""}</b> waiting for you</p>
          <ArrowRight className="h-4 w-4 text-amber-500" />
        </button>
      )}

      {data && <NextStepsList shares={shares} activity={data} docs={docs} rooms={rooms} onOpenLink={onOpenLink} />}

      {shares.length > 0 && (
        <div className="grid lg:grid-cols-2 gap-4">
          <Card className="p-4 space-y-2">
            <p className="text-sm font-semibold flex items-center gap-1.5"><Flame className="h-4 w-4 text-orange-500" /> Most engaged</p>
            {!data ? <Loader2 className="h-4 w-4 animate-spin" /> : hot.length === 0 ? <p className="text-xs text-muted-foreground">Nobody has opened a link yet. Investors often open within 48 hours.</p>
              : hot.map(({ s, heat }) => (
                <button key={s.id} onClick={() => onOpenLink(s.id)} className="w-full flex items-center gap-2 text-left rounded-md p-1.5 hover:bg-muted/50">
                  <span className="text-sm truncate flex-1">{whoFor(s)}<span className="text-muted-foreground text-xs"> · {targetName(s, docs, rooms)}</span></span>
                  <HeatBadge heat={heat} />
                </button>
              ))}
          </Card>
          <Card className="p-4 space-y-2">
            <p className="text-sm font-semibold">Recent activity</p>
            {!data ? <Loader2 className="h-4 w-4 animate-spin" /> : feed.length === 0 ? <p className="text-xs text-muted-foreground">Nothing yet.</p>
              : feed.map((e) => {
                const s = shareById.get(e.share_id);
                const who = e.viewer_name || e.viewer_email || (s?.investor_name ?? "Someone");
                const what = e.file_id ? docTitle(docs.find((d) => d.id === e.file_id) ?? { display_name: "a document", filename: "" }) : s ? targetName(s, docs, rooms) : "your room";
                return (
                  <button key={e.id} onClick={() => s && onOpenLink(s.id)} className="w-full text-left text-xs rounded-md p-1.5 hover:bg-muted/50">
                    <b>{who}</b> {EVENT_TEXT[e.event]} {what} <span className="text-muted-foreground">· {timeAgo(e.created_at)}</span>
                  </button>
                );
              })}
          </Card>
        </div>
      )}

      <DeckWizard open={wizard} onClose={() => setWizard(false)} docs={docs} setDocs={setDocs} onShare={(d) => { setWizard(false); onShareDoc(d); }} />
    </div>
  );
}

// ── Deck wizard: pick or upload → pre-flight (optional) → link ──────────────
function DeckWizard({ open, onClose, docs, setDocs, onShare }: {
  open: boolean; onClose: () => void; docs: VaultDoc[]; setDocs: React.Dispatch<React.SetStateAction<VaultDoc[]>>; onShare: (d: VaultDoc) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const upsert = (d: VaultDoc) => setDocs((l) => (l.some((x) => x.id === d.id) ? l.map((x) => (x.id === d.id ? d : x)) : [d, ...l]));
  const uploader = useUploader(upsert);
  const decks = docs.filter((d) => d.kind === "pdf" || d.kind === "slides");
  const doc = docs.find((d) => d.id === picked) ?? null;
  const ready = !!doc && (doc.kind === "pdf" || doc.kind === "slides") && doc.render_status === "ready" && doc.page_count > 0;
  const [googleOpen, setGoogleOpen] = useState(false);

  const close = () => { setPicked(null); onClose(); };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{doc ? "Before you send it" : "Which deck?"}</DialogTitle>
          <DialogDescription>{doc ? docTitle(doc) : "Upload the PDF you'd send an investor."}</DialogDescription>
        </DialogHeader>
        {!doc ? (
          <div className="space-y-3">
            <input ref={input} type="file" accept=".pdf,.pptx,.ppt,.odp" className="hidden"
              onChange={async (e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; const [d] = await uploader.run(f, { section: "overview" }); if (d) setPicked(d.id); }} />
            <div className="flex gap-2">
              <Button onClick={() => input.current?.click()} disabled={uploader.busy}>{uploader.busy ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Upload className="h-4 w-4 mr-1.5" />} Upload PDF</Button>
              <Button variant="outline" onClick={() => setGoogleOpen(true)}><Presentation className="h-4 w-4 mr-1.5" /> Google Slides</Button>
              <Button variant="outline" onClick={() => setImportOpen(true)}><Presentation className="h-4 w-4 mr-1.5" /> From Deck Master</Button>
            </div>
            <UploadJobs jobs={uploader.jobs} onClear={uploader.clear} />
            {decks.length > 0 && <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground pt-2">Or use one you've uploaded</p>}
            {decks.map((d) => (
              <button key={d.id} onClick={() => setPicked(d.id)} className="w-full flex items-center gap-3 rounded-lg border border-border/60 p-3 text-left hover:border-primary/30">
                <DocIcon doc={d} />
                <div className="min-w-0 flex-1"><p className="text-sm font-medium truncate">{docTitle(d)}</p><p className="text-[11px] text-muted-foreground">{docMeta(d)}</p></div>
              </button>
            ))}
            <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} onImported={(d) => { upsert(d); setPicked(d.id); }} />
            <GoogleDialog open={googleOpen} onClose={() => setGoogleOpen(false)} onImported={(d) => { upsert(d); setPicked(d.id); }} />
          </div>
        ) : (
          <div className="space-y-4">
            {ready ? <Preflight doc={doc} /> : (
              <p className={cn("text-sm rounded-lg p-3", doc.kind === "slides" && doc.render_status !== "processing" ? "bg-amber-500/10 text-amber-600" : "bg-muted")}>
                {doc.kind === "slides" && doc.render_status !== "processing"
                  ? "PowerPoint files can only be downloaded, not read in the browser, and you won't see page-by-page activity. Export to PDF and upload that instead if you can."
                  : doc.render_status === "processing" ? "Still preparing the pages…" : "This deck isn't ready for page-by-page reading, but you can still share it."}
              </p>
            )}
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => onShare(doc)}><Send className="h-4 w-4 mr-1.5" /> Create the investor link</Button>
              <Button variant="ghost" onClick={() => setPicked(null)}>Back</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Preflight({ doc }: { doc: VaultDoc }) {
  const s = useInsight<PreflightData>("preflight", doc.id);
  return (
    <div className="rounded-lg border border-border/60 p-3">
      <p className="text-sm font-semibold flex items-center gap-1.5"><Rocket className="h-4 w-4 text-primary" /> Pre-flight check <span className="text-[11px] text-muted-foreground font-normal">(optional)</span></p>
      <InsightShell {...s} has={!!s.insight} cta="Check my deck" when={s.insight?.created_at} onRun={() => s.run("preflight", { file_id: doc.id })}>
        {s.insight ? <PreflightView data={s.insight.data} /> : !s.running && <p className="text-xs text-muted-foreground">30 seconds: your weakest slides and what an investor will miss, before they see it.</p>}
      </InsightShell>
    </div>
  );
}
