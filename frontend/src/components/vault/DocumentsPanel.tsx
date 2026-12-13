// ── The founder's documents: upload, prepare for investors, manage ───────────
import { RENDER_ENGINE } from "@/lib/vault-processing";
import { useEffect, useRef, useState } from "react";
import { Upload, Link2, Loader2, MoreHorizontal, Share2, Rocket, Mic, Trash2, Pencil, RefreshCw, Star, GitCompare, FolderOpen, Presentation, CheckCircle2, AlertCircle, ScanText, Fingerprint } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  addLink, deleteDoc, docsByIds, importGoogle, intel, isStale, needsRedraw, readScannedPages, redrawOutdated, reprocessDoc, updateDoc, uploadDoc,
  validateUpload, vaultStatus, VAULT_ACCEPT, type VaultDoc,
} from "@/lib/vault-api";
import { DocIcon, EmptyState, RenderBadge, SECTIONS, docMeta, docTitle, errMsg } from "./common";
import type { DocTab } from "./DocWorkspace";

export interface UploadJob { name: string; status: string; done: boolean; error?: string }

/** Upload several files one after another, rendering each in the browser. Returns the new docs. */
export function useUploader(onDoc: (d: VaultDoc) => void) {
  const { toast } = useToast();
  const [jobs, setJobs] = useState<UploadJob[]>([]);
  const busy = jobs.some((j) => !j.done);
  const run = async (files: File[], opts: { section?: string } = {}): Promise<VaultDoc[]> => {
    const ok: File[] = [];
    for (const f of files) {
      try { validateUpload(f); ok.push(f); }
      catch (e) { toast({ variant: "destructive", title: f.name, description: errMsg(e) }); }
    }
    if (!ok.length) return [];
    setJobs((j) => [...j.filter((x) => !x.done), ...ok.map((f) => ({ name: f.name, status: "Waiting…", done: false }))]);
    const out: VaultDoc[] = [];
    for (const f of ok) {
      const patch = (p: Partial<UploadJob>) => setJobs((j) => j.map((x) => (x.name === f.name && !x.done ? { ...x, ...p } : x)));
      patch({ status: "Uploading…" });
      try {
        const { doc, result } = await uploadDoc(f, opts, (d, t) => patch({ status: `Preparing pages ${d}/${t}` }));
        onDoc(doc);
        out.push(doc);
        patch({ done: true, status: result.status === "ready" ? "Ready" : result.message || "Uploaded" });
      } catch (e) {
        patch({ done: true, status: "Failed", error: errMsg(e) });
      }
    }
    window.setTimeout(() => setJobs((j) => j.filter((x) => !x.done || x.error)), 6000);
    return out;
  };
  return { jobs, busy, run, clear: () => setJobs((j) => j.filter((x) => !x.done)) };
}

export function UploadJobs({ jobs, onClear }: { jobs: UploadJob[]; onClear: () => void }) {
  if (!jobs.length) return null;
  return (
    <div className="rounded-lg border border-border/60 divide-y divide-border/50 text-xs">
      {jobs.map((j, i) => (
        <div key={i} className="flex items-center gap-2 px-3 py-2">
          {!j.done ? <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" /> : j.error ? <AlertCircle className="h-3.5 w-3.5 text-destructive" /> : <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
          <span className="truncate flex-1">{j.name}</span>
          <span className={cn("shrink-0", j.error ? "text-destructive" : "text-muted-foreground")} title={j.error}>{j.error ?? j.status}</span>
        </div>
      ))}
      {jobs.some((j) => j.error) && <button className="w-full px-3 py-1.5 text-left text-muted-foreground hover:text-foreground" onClick={onClear}>Clear</button>}
    </div>
  );
}

export function DocumentsPanel({ docs, loading, setDocs, onShare, onOpen }: {
  docs: VaultDoc[];
  loading: boolean;
  setDocs: React.Dispatch<React.SetStateAction<VaultDoc[]>>;
  onShare: (doc: VaultDoc) => void;
  onOpen: (doc: VaultDoc, tab: DocTab) => void;
}) {
  const { toast } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [section, setSection] = useState<string>("all");
  const [edit, setEdit] = useState<VaultDoc | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [googleOpen, setGoogleOpen] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const [server, setServer] = useState(false);
  useEffect(() => { void vaultStatus().then((s) => setServer(s.render_service)); }, []);
  const upsert = (d: VaultDoc) => setDocs((list) => (list.some((x) => x.id === d.id) ? list.map((x) => (x.id === d.id ? d : x)) : [d, ...list]));
  const uploader = useUploader(upsert);

  // Pages drawn by the old renderer (it painted some gradients pink) are redrawn
  // quietly, once per visit; the documents stay shared while it happens.
  const redrawn = useRef(false);
  useEffect(() => {
    if (loading || redrawn.current || !docs.some(needsRedraw)) return;
    redrawn.current = true;
    void redrawOutdated(docs, (id) => setDocs((l) => l.map((x) => (x.id === id ? { ...x, render_engine: RENDER_ENGINE } : x))));
  }, [loading, docs]); // eslint-disable-line react-hooks/exhaustive-deps

  // Documents being prepared on the server (or having scanned pages read) update themselves.
  const pending = docs.filter((d) => (d.render_status === "processing" && !isStale(d)) || d.ocr_status === "running").map((d) => d.id).join(",");
  useEffect(() => {
    if (!pending || uploader.busy) return;
    const t = window.setInterval(() => {
      docsByIds(pending.split(",")).then((rows) => rows.forEach((r) => upsert(r))).catch(() => {});
    }, 5000);
    return () => window.clearInterval(t);
  }, [pending, uploader.busy]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = section === "all" ? docs : docs.filter((d) => (d.section || "other") === section);

  const retry = async (d: VaultDoc) => {
    setWorking(d.id);
    try {
      const r = await reprocessDoc(d);
      upsert({ ...d, render_status: r.status, render_error: r.message ?? null, page_count: r.pages });
      toast({ title: r.status === "ready" ? "Ready to share" : "Done", description: r.message });
    } catch (e) { toast({ variant: "destructive", title: "Couldn't prepare it", description: errMsg(e) }); }
    finally { setWorking(null); }
  };

  const remove = async (d: VaultDoc) => {
    if (!confirm(`Delete "${docTitle(d)}"? Links that show it will stop showing it.`)) return;
    try { await deleteDoc(d); setDocs((l) => l.filter((x) => x.id !== d.id)); }
    catch (e) { toast({ variant: "destructive", title: "Delete failed", description: errMsg(e) }); }
  };

  const toggleStar = async (d: VaultDoc) => {
    try { upsert(await updateDoc(d.id, { is_featured: !d.is_featured })); } catch (e) { toast({ variant: "destructive", title: errMsg(e) }); }
  };

  const readScans = async (d: VaultDoc) => {
    setWorking(d.id);
    try {
      const r = await readScannedPages(d);
      if (r.started) { upsert({ ...d, ocr_status: "running" }); toast({ title: `Reading ${r.pages} scanned page${r.pages === 1 ? "" : "s"}`, description: "This takes a minute or two. You can keep working." }); }
      else toast({ title: r.message || "Nothing to read" });
    } catch (e) { toast({ variant: "destructive", title: "Couldn't read the scanned pages", description: errMsg(e) }); }
    finally { setWorking(null); }
  };

  const extract = async (d: VaultDoc) => {
    setWorking(d.id);
    try {
      const { filled } = await intel<{ filled: string[] }>("identity", { file_id: d.id });
      toast({ title: "Read into your Startup Identity", description: filled.length ? `Filled: ${filled.join(", ")}` : "Nothing new: those fields are already filled in." });
    } catch (e) { toast({ variant: "destructive", title: "Couldn't read this document", description: errMsg(e) }); }
    finally { setWorking(null); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input ref={fileInput} type="file" multiple className="hidden" accept={VAULT_ACCEPT}
          onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void uploader.run(f, { section: section === "all" ? undefined : section }); }} />
        <Button size="sm" onClick={() => fileInput.current?.click()} disabled={uploader.busy}>
          {uploader.busy ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Upload className="h-4 w-4 mr-1.5" />} Upload
        </Button>
        <Button size="sm" variant="outline" onClick={() => setLinkOpen(true)}><Link2 className="h-4 w-4 mr-1.5" /> Add a link</Button>
        <Button size="sm" variant="outline" onClick={() => setGoogleOpen(true)}><Presentation className="h-4 w-4 mr-1.5" /> From Google</Button>
        <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}><Presentation className="h-4 w-4 mr-1.5" /> From Deck Master</Button>
        <p className="text-xs text-muted-foreground basis-full sm:basis-auto sm:ml-auto">PDF works best: investors read it page by page and you see which pages they read.</p>
      </div>
      <UploadJobs jobs={uploader.jobs} onClear={uploader.clear} />

      <div className="flex gap-1 overflow-x-auto pb-1">
        {[{ key: "all", label: "All" }, ...SECTIONS].map((s) => {
          const n = s.key === "all" ? docs.length : docs.filter((d) => (d.section || "other") === s.key).length;
          if (s.key !== "all" && !n) return null;
          return (
            <button key={s.key} onClick={() => setSection(s.key)}
              className={cn("px-3 py-1 rounded-full text-xs whitespace-nowrap border", section === s.key ? "bg-primary/10 border-primary/30 text-primary" : "border-border/60 text-muted-foreground hover:text-foreground")}>
              {s.label} <span className="opacity-60">{n}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading…</div>
      ) : shown.length === 0 ? (
        <EmptyState icon={FolderOpen} title="Nothing here yet" body="Upload your deck first. Everything else can come later, when an investor asks." />
      ) : (
        <div className="space-y-2">
          {shown.map((d) => {
            const paged = (d.kind === "pdf" || d.kind === "slides" || d.kind === "doc") && d.render_status === "ready" && d.page_count > 0;
            const office = d.kind === "slides" || d.kind === "doc";
            const canRetry = ((d.kind === "pdf" || d.kind === "sheet") && (d.render_status === "failed" || d.render_status === "none" || isStale(d)))
              || (office && server && d.render_status !== "processing" && !paged);
            const canOcr = server && paged && (d.low_text_pages ?? 0) > 0 && d.ocr_status !== "running" && d.ocr_status !== "done";
            return (
              <div key={d.id} className={cn("flex items-center gap-3 p-3 rounded-xl border transition-colors",
                d.is_featured ? "border-yellow-500/30 bg-yellow-500/[0.03]" : "border-border/60 hover:border-primary/20")}>
                <DocIcon doc={d} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-medium text-sm truncate max-w-full">{docTitle(d)}</p>
                    {d.is_featured && <Star className="h-3 w-3 text-yellow-500 fill-yellow-500" />}
                    <RenderBadge doc={d} />
                    {d.source === "deck_master" && <Badge variant="outline" className="text-xs">Deck Master</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5 truncate">{docMeta(d)}{d.render_error ? ` · ${d.render_error}` : ""}{d.ocr_status === "running" ? " · reading scanned pages…" : ""}</p>
                </div>
                {working === d.id && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                <Button size="sm" variant="outline" className="h-8 hidden sm:inline-flex" onClick={() => onShare(d)}><Share2 className="h-3.5 w-3.5 mr-1" /> Share</Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-8 w-8" aria-label="More"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem className="sm:hidden" onClick={() => onShare(d)}><Share2 className="h-4 w-4 mr-2" /> Share</DropdownMenuItem>
                    {paged && <DropdownMenuItem onClick={() => onOpen(d, "preflight")}><Rocket className="h-4 w-4 mr-2" /> Pre-flight check</DropdownMenuItem>}
                    {paged && <DropdownMenuItem onClick={() => onOpen(d, "pages")}><Mic className="h-4 w-4 mr-2" /> Pages & voice notes</DropdownMenuItem>}
                    {d.kind !== "link" && <DropdownMenuItem onClick={() => onOpen(d, "versions")}><GitCompare className="h-4 w-4 mr-2" /> New version</DropdownMenuItem>}
                    {canRetry && <DropdownMenuItem onClick={() => retry(d)}><RefreshCw className="h-4 w-4 mr-2" /> {office && !paged ? "Make readable page by page" : "Prepare again"}</DropdownMenuItem>}
                    {canOcr && <DropdownMenuItem onClick={() => readScans(d)}><ScanText className="h-4 w-4 mr-2" /> Read scanned pages</DropdownMenuItem>}
                    <DropdownMenuItem onClick={() => setEdit({ ...d })}><Pencil className="h-4 w-4 mr-2" /> Rename & describe</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => toggleStar(d)}><Star className="h-4 w-4 mr-2" /> {d.is_featured ? "Unfeature" : "Feature (show first)"}</DropdownMenuItem>
                    {(paged || d.kind === "sheet") && d.render_status === "ready" && (
                      <DropdownMenuItem onClick={() => extract(d)}><Fingerprint className="h-4 w-4 mr-2" /> Read into my Startup Identity</DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive" onClick={() => remove(d)}><Trash2 className="h-4 w-4 mr-2" /> Delete</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            );
          })}
        </div>
      )}

      <EditDialog doc={edit} onClose={() => setEdit(null)} onSaved={(d) => { upsert(d); setEdit(null); }} />
      <LinkDialog open={linkOpen} onClose={() => setLinkOpen(false)} onSaved={(d) => { upsert(d); setLinkOpen(false); }} />
      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} onImported={upsert} />
      <GoogleDialog open={googleOpen} onClose={() => setGoogleOpen(false)} onImported={upsert} />
    </div>
  );
}

/** Google Slides/Docs/Sheets or a Drive PDF, shared "anyone with the link". */
export function GoogleDialog({ open, onClose, onImported }: { open: boolean; onClose: () => void; onImported: (d: VaultDoc) => void }) {
  const { toast } = useToast();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const go = async () => {
    setBusy(true);
    setStatus("Copying from Google…");
    try {
      const { doc, result } = await importGoogle(url.trim(), (d, t) => setStatus(t ? `Preparing pages ${d}/${t}` : "Preparing on our server…"));
      onImported(doc);
      toast({ title: "Added to your vault", description: result.status === "ready" ? "It's ready to share." : result.message });
      setUrl("");
      onClose();
    } catch (e) {
      toast({ variant: "destructive", title: "Couldn't import that", description: errMsg(e) });
    } finally { setBusy(false); setStatus(""); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add from Google</DialogTitle>
          <DialogDescription>Paste a Google Slides, Docs or Sheets link (or a PDF in Drive). In Google, set Share → General access to "Anyone with the link" first. We take a copy; edits in Google later need a new version here.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://docs.google.com/presentation/d/…" />
          <Button className="w-full" onClick={go} disabled={busy || !/google\.com\//.test(url)}>
            {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}{busy ? status : "Import"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({ doc, onClose, onSaved }: { doc: VaultDoc | null; onClose: () => void; onSaved: (d: VaultDoc) => void }) {
  const { toast } = useToast();
  const [d, setD] = useState<VaultDoc | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setD(doc); }, [doc]);
  const save = async () => {
    if (!d) return;
    setBusy(true);
    try { onSaved(await updateDoc(d.id, { display_name: d.display_name || null, description: d.description || null, section: d.section })); }
    catch (e) { toast({ variant: "destructive", title: "Couldn't save", description: errMsg(e) }); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={!!doc} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Document details</DialogTitle><DialogDescription>Investors see the name and description.</DialogDescription></DialogHeader>
        {d && (
          <div className="space-y-3">
            <div><Label className="text-xs">Name</Label><Input value={d.display_name ?? ""} placeholder={d.filename} onChange={(e) => setD({ ...d, display_name: e.target.value })} /></div>
            <div><Label className="text-xs">Description</Label><Textarea rows={2} value={d.description ?? ""} onChange={(e) => setD({ ...d, description: e.target.value })} /></div>
            <div><Label className="text-xs">Section</Label>
              <select value={d.section || "other"} onChange={(e) => setD({ ...d, section: e.target.value })} className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm">
                {SECTIONS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </div>
            <Button className="w-full" onClick={save} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Save</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function LinkDialog({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (d: VaultDoc) => void }) {
  const { toast } = useToast();
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { onSaved(await addLink(url, title)); setUrl(""); setTitle(""); }
    catch (e) { toast({ variant: "destructive", title: "Couldn't add the link", description: errMsg(e) }); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add a link</DialogTitle>
          <DialogDescription>Loom, YouTube or Vimeo videos play inside the data room. Notion, Google Drive, Figma and others open in a new tab.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div><Label className="text-xs">Link</Label><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.loom.com/share/…" /></div>
          <div><Label className="text-xs">Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Product demo (3 min)" /></div>
          <Button className="w-full" onClick={save} disabled={busy || !url.trim()}>{busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Add</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface DeckRow { id: string; original_filename: string | null; slide_count: number | null; created_at: string; score: number | null; imported: boolean }

export function ImportDialog({ open, onClose, onImported }: { open: boolean; onClose: () => void; onImported: (d: VaultDoc) => void }) {
  const { toast } = useToast();
  const [decks, setDecks] = useState<DeckRow[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setDecks(null);
    intel<{ decks: DeckRow[] }>("decks").then((r) => setDecks(r.decks)).catch(() => setDecks([]));
  }, [open]);

  const pick = async (deck: DeckRow) => {
    setBusy(deck.id);
    try {
      const { doc } = await intel<{ doc: VaultDoc }>("import_deck", { deck_id: deck.id });
      onImported(doc);
      const r = await reprocessDoc(doc); // render pages in this browser, same as an upload
      onImported({ ...doc, render_status: r.status, render_error: r.message ?? null, page_count: r.pages });
      toast({ title: "Deck added to your vault", description: r.status === "ready" ? "It's ready to share." : r.message });
      onClose();
    } catch (e) {
      toast({ variant: "destructive", title: "Couldn't import that deck", description: errMsg(e) });
    } finally { setBusy(null); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Use a deck from Deck Master</DialogTitle><DialogDescription>Its review scores carry over to the pre-flight check.</DialogDescription></DialogHeader>
        {!decks ? <div className="py-8 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div>
          : decks.length === 0 ? <p className="text-sm text-muted-foreground py-4">No decks yet. Review one in Deck Doctor, or upload the PDF here.</p>
          : (
            <div className="space-y-2 max-h-[60vh] overflow-y-auto">
              {decks.map((d) => (
                <button key={d.id} disabled={!!busy} onClick={() => pick(d)}
                  className="w-full flex items-center gap-3 rounded-lg border border-border/60 p-3 text-left hover:border-primary/30 disabled:opacity-60">
                  <Presentation className="h-5 w-5 text-orange-400 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{d.original_filename || "Pitch deck"}</p>
                    <p className="text-xs text-muted-foreground">{new Date(d.created_at).toLocaleDateString()}{d.slide_count ? ` · ${d.slide_count} slides` : ""}{d.score !== null ? ` · score ${Math.round(d.score)}` : ""}{d.imported ? " · already in vault" : ""}</p>
                  </div>
                  {busy === d.id && <Loader2 className="h-4 w-4 animate-spin" />}
                </button>
              ))}
            </div>
          )}
      </DialogContent>
    </Dialog>
  );
}
