// ── One document, founder side: pages + voice notes, pre-flight, versions, shadow read ──
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Mic, Play, Square, Trash2, Rocket, GitCompare, Send, UserSearch, Upload } from "@/components/icons";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  intel, latestInsight, listPages, pageThumbs, removeVoice, replaceDoc, saveVoice, voiceUrl, validateUpload, VAULT_ACCEPT,
  type Insight, type PageRow, type VaultDoc,
} from "@/lib/vault-api";
import { ChangesView, PreflightView, ShadowView, type ChangesData, type PreflightData, type ShadowData } from "./InsightViews";
import { docTitle, errMsg } from "./common";

const MAX_VOICE_S = 90;

export type DocTab = "pages" | "preflight" | "versions" | "shadow";

export function DocWorkspace({ doc, initialTab = "pages", onClose, onChanged }: {
  doc: VaultDoc | null; initialTab?: DocTab; onClose: () => void; onChanged: (d: VaultDoc) => void;
}) {
  const [tab, setTab] = useState<DocTab>(initialTab);
  useEffect(() => { if (doc) setTab(initialTab); }, [doc?.id, initialTab]); // eslint-disable-line react-hooks/exhaustive-deps
  const paged = !!doc && doc.kind === "pdf" && doc.render_status === "ready";
  return (
    <Dialog open={!!doc} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl w-[96vw] max-h-[92vh] overflow-y-auto">
        {doc && (
          <>
            <DialogHeader>
              <DialogTitle className="truncate">{docTitle(doc)}</DialogTitle>
              <DialogDescription>Version {doc.version}{doc.page_count ? ` · ${doc.page_count} pages` : ""}</DialogDescription>
            </DialogHeader>
            <Tabs value={tab} onValueChange={(v) => setTab(v as DocTab)}>
              <TabsList className="flex-wrap h-auto">
                {paged && <TabsTrigger value="pages"><Mic className="h-3.5 w-3.5 mr-1" /> Pages & voice notes</TabsTrigger>}
                {paged && <TabsTrigger value="preflight"><Rocket className="h-3.5 w-3.5 mr-1" /> Pre-flight</TabsTrigger>}
                {paged && <TabsTrigger value="shadow"><UserSearch className="h-3.5 w-3.5 mr-1" /> Investor read</TabsTrigger>}
                <TabsTrigger value="versions"><GitCompare className="h-3.5 w-3.5 mr-1" /> Versions</TabsTrigger>
              </TabsList>
              {paged && <TabsContent value="pages"><PagesTab doc={doc} /></TabsContent>}
              {paged && <TabsContent value="preflight"><PreflightTab doc={doc} /></TabsContent>}
              {paged && <TabsContent value="shadow"><ShadowTab subject={{ file_id: doc.id }} subjectId={doc.id} /></TabsContent>}
              <TabsContent value="versions"><VersionsTab doc={doc} onChanged={onChanged} /></TabsContent>
            </Tabs>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ── Pages & voice notes ─────────────────────────────────────────────────────
function PagesTab({ doc }: { doc: VaultDoc }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<PageRow[] | null>(null);
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [recording, setRecording] = useState<number | null>(null);
  const [saving, setSaving] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const rec = useRef<{ mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; started: number; timer: number } | null>(null);

  const load = useCallback(async () => {
    const r = await listPages(doc);
    setRows(r);
    setThumbs(await pageThumbs(doc, r.map((p) => p.page_no)));
  }, [doc]);
  useEffect(() => { load().catch(() => setRows([])); }, [load]);
  useEffect(() => () => { rec.current?.stream.getTracks().forEach((t) => t.stop()); if (rec.current) window.clearInterval(rec.current.timer); }, []);

  const stop = () => rec.current?.mr.state === "recording" && rec.current.mr.stop();

  const start = async (page: number) => {
    if (rec.current) stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t));
      const mr = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
      const chunks: Blob[] = [];
      const started = Date.now();
      const timer = window.setInterval(() => {
        const s = (Date.now() - started) / 1000;
        setElapsed(s);
        if (s >= MAX_VOICE_S) stop();
      }, 250);
      rec.current = { mr, stream, chunks, started, timer };
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      mr.onstop = async () => {
        window.clearInterval(timer);
        stream.getTracks().forEach((t) => t.stop());
        const seconds = (Date.now() - started) / 1000;
        rec.current = null;
        setRecording(null);
        if (seconds < 1) return;
        setSaving(page);
        try {
          await saveVoice(doc, page, new Blob(chunks, { type: mr.mimeType || "audio/webm" }), seconds);
          await load();
          toast({ title: `Voice note saved on page ${page}` });
        } catch (e) {
          toast({ variant: "destructive", title: "Couldn't save the voice note", description: errMsg(e) });
        } finally { setSaving(null); }
      };
      mr.start(1000);
      setElapsed(0);
      setRecording(page);
    } catch {
      toast({ variant: "destructive", title: "Microphone unavailable", description: "Allow microphone access in your browser to record." });
    }
  };

  const play = async (path: string) => {
    const u = await voiceUrl(path);
    if (u) new Audio(u).play().catch(() => {});
  };

  const remove = async (page: number) => {
    try { await removeVoice(doc, page); await load(); } catch (e) { toast({ variant: "destructive", title: "Couldn't remove it", description: errMsg(e) }); }
  };

  if (!rows) return <div className="py-10 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  return (
    <div className="space-y-3 pt-2">
      <p className="text-xs text-muted-foreground">
        Record a short note (up to {MAX_VOICE_S}s) on the pages that need context: the traction chart, the ask. Investors hear it right under that page.
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {rows.map((p) => (
          <div key={p.page_no} className="rounded-lg border border-border/60 overflow-hidden bg-card">
            <div className="relative bg-muted aspect-[16/10]">
              {thumbs[p.page_no] && <img src={thumbs[p.page_no]} alt={`Page ${p.page_no}`} className="w-full h-full object-contain" />}
              <span className="absolute top-1 left-1 rounded bg-background/80 px-1 text-[10px]">{p.page_no}</span>
            </div>
            <div className="p-1.5 flex items-center gap-1">
              {recording === p.page_no ? (
                <Button size="sm" variant="destructive" className="h-7 flex-1 text-xs" onClick={stop}>
                  <Square className="h-3 w-3 mr-1" /> {Math.floor(elapsed)}s / {MAX_VOICE_S}s
                </Button>
              ) : saving === p.page_no ? (
                <Button size="sm" variant="outline" className="h-7 flex-1 text-xs" disabled><Loader2 className="h-3 w-3 animate-spin mr-1" /> Saving</Button>
              ) : p.voice_path ? (
                <>
                  <Button size="sm" variant="secondary" className="h-7 flex-1 text-xs" onClick={() => play(p.voice_path!)}>
                    <Play className="h-3 w-3 mr-1" /> {p.voice_seconds ?? ""}s
                  </Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7" title="Re-record" onClick={() => start(p.page_no)} disabled={recording !== null}><Mic className="h-3 w-3" /></Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" title="Remove" onClick={() => remove(p.page_no)}><Trash2 className="h-3 w-3" /></Button>
                </>
              ) : (
                <Button size="sm" variant="ghost" className="h-7 flex-1 text-xs" onClick={() => start(p.page_no)} disabled={recording !== null}>
                  <Mic className="h-3 w-3 mr-1" /> Add voice note
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Insight runner: show the last result, run again on demand ───────────────
export function useInsight<T>(kind: string, subjectId: string | null) {
  const [insight, setInsight] = useState<Insight<T> | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!subjectId) { setLoading(false); return; }
    setLoading(true); setInsight(null); setError(null);
    latestInsight<T>(kind, subjectId).then(setInsight).catch(() => {}).finally(() => setLoading(false));
  }, [kind, subjectId]);
  const run = async (action: string, args: Record<string, unknown>) => {
    setRunning(true); setError(null);
    try { setInsight(await intel<Insight<T>>(action, args)); }
    catch (e) { setError(errMsg(e)); }
    finally { setRunning(false); }
  };
  return { insight, loading, running, error, run, setInsight };
}

export function InsightShell({ loading, running, error, has, cta, onRun, when, children }: {
  loading: boolean; running: boolean; error: string | null; has: boolean; cta: string; onRun: () => void; when?: string; children?: React.ReactNode;
}) {
  if (loading) return <div className="py-10 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  return (
    <div className="space-y-3 pt-2">
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={onRun} disabled={running}>{running && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}{has ? "Run again" : cta}</Button>
        {when && <span className="text-[11px] text-muted-foreground">Last run {new Date(when).toLocaleString()}</span>}
        {running && <span className="text-[11px] text-muted-foreground">This takes 10–30 seconds…</span>}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {children}
    </div>
  );
}

function PreflightTab({ doc }: { doc: VaultDoc }) {
  const s = useInsight<PreflightData>("preflight", doc.id);
  return (
    <InsightShell {...s} has={!!s.insight} cta="Check before I send" when={s.insight?.created_at} onRun={() => s.run("preflight", { file_id: doc.id })}>
      {s.insight ? <PreflightView data={s.insight.data} /> : !s.running && (
        <p className="text-sm text-muted-foreground">A quick partner-style read of this deck before it goes out: your weakest pages and what to fix.</p>
      )}
    </InsightShell>
  );
}

export function ShadowTab({ subject, subjectId, names }: { subject: Record<string, string>; subjectId: string; names?: Record<string, string> }) {
  const s = useInsight<ShadowData>("shadow", subjectId);
  const [personas, setPersonas] = useState<{ archetypes: Array<{ id: string; name: string; bio: string }>; investors: Array<{ id: string; name: string; firm: string | null }> } | null>(null);
  const [who, setWho] = useState("a:pan_african_seed");
  useEffect(() => { intel<typeof personas>("personas").then(setPersonas).catch(() => setPersonas({ archetypes: [], investors: [] })); }, []);
  const args = who.startsWith("i:") ? { investor_listing_id: who.slice(2) } : { archetype: who.slice(2) };
  return (
    <InsightShell {...s} has={!!s.insight} cta="Simulate their read" when={s.insight?.created_at} onRun={() => s.run("shadow", { ...subject, ...args })}>
      <div className="flex items-center gap-2 text-xs">
        <span className="text-muted-foreground shrink-0">Read as</span>
        <select value={who} onChange={(e) => setWho(e.target.value)} className="h-8 rounded-md border border-input bg-background px-2 text-sm flex-1 min-w-0">
          <optgroup label="Investor types">
            {(personas?.archetypes ?? []).map((a) => <option key={a.id} value={`a:${a.id}`}>{a.name}</option>)}
          </optgroup>
          {!!personas?.investors.length && (
            <optgroup label="Investors in your CRM">
              {personas.investors.map((i) => <option key={i.id} value={`i:${i.id}`}>{i.name}{i.firm ? ` · ${i.firm}` : ""}</option>)}
            </optgroup>
          )}
        </select>
      </div>
      {s.insight ? <ShadowView data={s.insight.data} names={names} /> : !s.running && (
        <p className="text-sm text-muted-foreground">See where a specific investor is likely to lose interest, and the questions they'll ask, before you send it.</p>
      )}
    </InsightShell>
  );
}

// ── Versions: replace the file, summarise and tell investors ───────────────
function VersionsTab({ doc, onChanged }: { doc: VaultDoc; onChanged: (d: VaultDoc) => void }) {
  const { toast } = useToast();
  const s = useInsight<ChangesData>("changes", doc.id);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [pushNote, setPushNote] = useState("");
  const [pushing, setPushing] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const upload = async (file: File) => {
    try { validateUpload(file); } catch (e) { toast({ variant: "destructive", title: errMsg(e) }); return; }
    setBusy(true); setProgress("Uploading…");
    try {
      const { doc: next, result } = await replaceDoc(doc, file, note.trim(), (d, t) => setProgress(`Preparing pages ${d}/${t}`));
      onChanged(next);
      setNote("");
      toast({ title: `Version ${next.version} is live`, description: result.message || "Every existing link now shows the new version." });
    } catch (e) {
      toast({ variant: "destructive", title: "Upload failed", description: errMsg(e) });
    } finally { setBusy(false); setProgress(null); if (input.current) input.current.value = ""; }
  };

  const push = async () => {
    setPushing(true);
    try {
      const r = await intel<{ sent: number; recipients: number; message?: string }>("push_changes", { file_id: doc.id, note: pushNote.trim() || undefined });
      toast({ title: r.recipients ? `Sent to ${r.sent} of ${r.recipients} investors` : "Nobody to tell yet", description: r.message });
      setPushNote("");
      if (s.insight) s.setInsight({ ...s.insight, data: { ...s.insight.data, pushed_at: new Date().toISOString(), pushed_count: r.sent } });
    } catch (e) {
      toast({ variant: "destructive", title: "Couldn't send", description: errMsg(e) });
    } finally { setPushing(false); }
  };

  return (
    <div className="space-y-5 pt-2">
      <div className="rounded-lg border border-border/60 p-3 space-y-2">
        <p className="text-sm font-medium">Upload a new version</p>
        <p className="text-xs text-muted-foreground">Links you've already sent keep working and show the new version. Old versions are kept.</p>
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What changed? (optional, e.g. 'Updated Q3 revenue')" className="text-sm" />
        <input ref={input} type="file" className="hidden" accept={VAULT_ACCEPT} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        <Button size="sm" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Upload className="h-3.5 w-3.5 mr-1.5" />} {progress ?? "Choose file"}
        </Button>
      </div>

      {doc.version > 1 && (
        <InsightShell {...s} has={!!s.insight && s.insight.data.to_version === doc.version} cta="Summarise what changed"
          when={s.insight?.created_at} onRun={() => s.run("changes", { file_id: doc.id })}>
          {s.insight && <ChangesView data={s.insight.data} />}
          <div className="rounded-lg border border-border/60 p-3 space-y-2">
            <p className="text-sm font-medium">Tell investors who read the old version</p>
            <Textarea rows={2} value={pushNote} onChange={(e) => setPushNote(e.target.value)} className="text-sm"
              placeholder={s.insight ? "Optional: write your own note instead of the summary" : "Write a short note, or summarise the changes first"} />
            <Button size="sm" variant="secondary" onClick={push} disabled={pushing || (!pushNote.trim() && !(s.insight && s.insight.data.to_version === doc.version))}>
              {pushing ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Send className="h-3.5 w-3.5 mr-1.5" />} Email them
            </Button>
            <p className="text-[10px] text-muted-foreground">Only goes to investors who left an email when opening. At most once every 12 hours.</p>
          </div>
        </InsightShell>
      )}
    </div>
  );
}
