// ── Data rooms: a checklist-driven builder instead of an empty folder ────────
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, CheckCircle2, Circle, FolderOpen, Loader2, Palette, Plus, Share2, Trash2, Upload, X, Newspaper, Send, ShieldAlert, Banknote, Eye, ChevronDown, ChevronUp } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { CHECKLIST, FOLDERS, ROOM_STAGES, checklistFor, completeness, type RoomStage } from "@/lib/dataroom-checklists";
import {
  addRoomItem, createRoom, deleteRoom, deleteUpdate, intel, listRoomItems, listShares, listUpdates, orderFolders, previewUrl,
  removeRoomItem, saveUpdate, updateRoom, updateRoomItem, uploadBrandLogo, VAULT_ACCEPT,
  type Room, type RoomItem, type Update, type VaultDoc,
} from "@/lib/vault-api";
import { DocIcon, docTitle, errMsg, fmtDate } from "./common";
import { UploadJobs, useUploader } from "./DocumentsPanel";
import { InsightShell, ShadowTab, useInsight } from "./DocWorkspace";
import { AuditView, type AuditData } from "./InsightViews";
import { RoundPanel } from "./RoundPanel";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { G_EMPTY, G_RESULTS } from "@/content/g-copy";
import { GEmptyState } from "@/components/g/GStates";

export function RoomsPanel({ rooms, setRooms, docs, setDocs, onShare, openRoomId, setOpenRoomId }: {
  rooms: Room[];
  setRooms: React.Dispatch<React.SetStateAction<Room[]>>;
  docs: VaultDoc[];
  setDocs: React.Dispatch<React.SetStateAction<VaultDoc[]>>;
  onShare: (room: Room) => void;
  openRoomId: string | null;
  setOpenRoomId: (id: string | null) => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [stage, setStage] = useState<RoomStage>("seed");
  const [busy, setBusy] = useState(false);
  const room = rooms.find((r) => r.id === openRoomId) ?? null;

  const create = async () => {
    setBusy(true);
    try {
      const r = await createRoom(name || `${ROOM_STAGES.find((s) => s.id === stage)?.label} data room`, stage);
      setRooms((l) => [r, ...l]);
      setName("");
      setOpenRoomId(r.id);
    } catch (e) { toast({ variant: "destructive", title: "Couldn't create the room", description: errMsg(e) }); }
    finally { setBusy(false); }
  };

  if (room) {
    return <RoomBuilder key={room.id} room={room} docs={docs} setDocs={setDocs}
      onBack={() => setOpenRoomId(null)} onShare={() => onShare(room)}
      onChanged={(r) => setRooms((l) => l.map((x) => (x.id === r.id ? r : x)))}
      onDeleted={() => { setRooms((l) => l.filter((x) => x.id !== room.id)); setOpenRoomId(null); }} />;
  }

  return (
    <div className="space-y-4">
      <Card className="p-4 space-y-3">
        <p className="font-semibold">New data room</p>
        <p className="text-xs text-muted-foreground">Pick your stage and we'll show exactly what investors expect to find, including the African registry, tax and licence documents they ask for.</p>
        <div className="flex flex-col sm:flex-row gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (e.g. Seed round 2027)" className="sm:flex-1" />
          <div className="flex gap-1">
            {ROOM_STAGES.map((s) => (
              <Button key={s.id} size="sm" variant={stage === s.id ? "default" : "outline"} onClick={() => setStage(s.id)}>{s.label}</Button>
            ))}
          </div>
          <Button onClick={create} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4 mr-1" />} Create</Button>
        </div>
      </Card>
      {rooms.length === 0 ? (
        <GEmptyState message={G_EMPTY.rooms}>
          <p className="text-xs text-muted-foreground max-w-sm">A data room is what you share once an investor is interested: the deck plus the documents for due diligence.</p>
        </GEmptyState>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3">
          {rooms.map((r) => (
            <button key={r.id} onClick={() => setOpenRoomId(r.id)} className="text-left rounded-xl border border-border/60 p-4 hover:border-primary/30 transition-colors">
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded-full shrink-0" style={{ background: r.branding?.accent || "hsl(var(--primary))" }} />
                <p className="font-semibold truncate">{r.name}</p>
                <Badge variant="outline" className="text-xs ml-auto">{ROOM_STAGES.find((s) => s.id === r.stage)?.label}</Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-1">Created {fmtDate(r.created_at)}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── One room ────────────────────────────────────────────────────────────────
function RoomBuilder({ room, docs, setDocs, onBack, onShare, onChanged, onDeleted }: {
  room: Room; docs: VaultDoc[]; setDocs: React.Dispatch<React.SetStateAction<VaultDoc[]>>;
  onBack: () => void; onShare: () => void; onChanged: (r: Room) => void; onDeleted: () => void;
}) {
  const { toast } = useToast();
  const [items, setItems] = useState<RoomItem[] | null>(null);
  const [name, setName] = useState(room.name);
  const reload = useCallback(() => listRoomItems(room.id).then(setItems).catch(() => setItems([])), [room.id]);
  useEffect(() => { void reload(); }, [reload]);

  const docsById = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs]);
  const present = (items ?? []).filter((i) => docsById.has(i.file_id));
  const filled = new Set(present.map((i) => i.checklist_key).filter(Boolean) as string[]);
  const c = completeness(room.stage, filled);
  const missingCount = c.items.filter((i) => !filled.has(i.key)).length;

  const patchRoom = async (patch: Partial<Pick<Room, "name" | "stage" | "description" | "branding" | "round" | "show_verified">>) => {
    try { onChanged(await updateRoom(room.id, patch)); } catch (e) { toast({ variant: "destructive", title: "Couldn't save", description: errMsg(e) }); }
  };

  // "View as investor" uses the newest working link to this room (it shows exactly what that link shows).
  const [previewToken, setPreviewToken] = useState<string | null>(null);
  useEffect(() => {
    listShares().then((all) => setPreviewToken(all.find((x) => x.room_id === room.id && x.is_active && !x.parent_share_id)?.token ?? null))
      .catch(() => setPreviewToken(null));
  }, [room.id]);

  const remove = async () => {
    if (!confirm(`Delete "${room.name}"? Its documents stay in your vault, but links to this room stop working.`)) return;
    try { await deleteRoom(room.id); onDeleted(); } catch (e) { toast({ variant: "destructive", title: errMsg(e) }); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onBack} aria-label="All rooms"><ArrowLeft className="h-4 w-4" /></Button>
        <Input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== room.name && patchRoom({ name: name.trim() })}
          className="h-9 font-semibold flex-1 min-w-[180px] max-w-sm" />
        <select value={room.stage} onChange={(e) => patchRoom({ stage: e.target.value as RoomStage })} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
          {ROOM_STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <div className="flex gap-2 ml-auto">
          <Button size="sm" variant="outline" disabled={!previewToken}
            title={previewToken ? "See the welcome screen and folders exactly as investors do. Nothing is recorded." : "Share the room once to preview it as an investor."}
            onClick={() => previewToken && window.open(previewUrl(previewToken), "_blank", "noopener")}>
            <Eye className="h-4 w-4 mr-1.5" /> View as investor
          </Button>
          <Button size="sm" onClick={onShare} disabled={!present.length}><Share2 className="h-4 w-4 mr-1.5" /> Share room</Button>
          <Button size="icon" variant="ghost" className="h-9 w-9 text-destructive" onClick={remove} aria-label="Delete room"><Trash2 className="h-4 w-4" /></Button>
        </div>
      </div>

      <Card className="p-4 space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold">Investor-ready: {c.score}%</span>
          <span className="text-xs text-muted-foreground">{present.length} document{present.length === 1 ? "" : "s"}</span>
        </div>
        <Progress value={c.score} className="h-2" />
        {items && (
          <GSpeechBubble className="pt-1" testId="g-room-status"
            message={missingCount === 0 ? G_RESULTS.roomComplete : G_RESULTS.roomMissing(missingCount)} />
        )}
        {c.missingCritical.length > 0 && (
          <p className="text-xs text-amber-500 flex gap-1"><AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" />
            Investors usually stop without: {c.missingCritical.map((m) => m.label.replace(/\s*\(.*\)$/, "")).join(", ")}</p>
        )}
      </Card>

      <Tabs defaultValue="contents">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="contents"><FolderOpen className="h-3.5 w-3.5 mr-1" /> Contents</TabsTrigger>
          <TabsTrigger value="round"><Banknote className="h-3.5 w-3.5 mr-1" /> Round & proof</TabsTrigger>
          <TabsTrigger value="checks"><ShieldAlert className="h-3.5 w-3.5 mr-1" /> AI checks</TabsTrigger>
          <TabsTrigger value="updates"><Newspaper className="h-3.5 w-3.5 mr-1" /> Investor updates</TabsTrigger>
          <TabsTrigger value="brand"><Palette className="h-3.5 w-3.5 mr-1" /> Look & welcome</TabsTrigger>
        </TabsList>
        <TabsContent value="contents">
          {items === null ? <div className="py-10 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div>
            : <Contents room={room} items={present} docs={docs} setDocs={setDocs} reload={reload} />}
        </TabsContent>
        <TabsContent value="round"><RoundPanel room={room} onSave={patchRoom} /></TabsContent>
        <TabsContent value="checks"><Checks room={room} docs={docs} items={present} /></TabsContent>
        <TabsContent value="updates"><Updates room={room} /></TabsContent>
        <TabsContent value="brand"><Brand room={room} onSave={patchRoom} docs={docs} folders={[...new Set(present.map((i) => i.folder || "Other"))]} /></TabsContent>
      </Tabs>
    </div>
  );
}

function Contents({ room, items, docs, setDocs, reload }: {
  room: Room; items: RoomItem[]; docs: VaultDoc[]; setDocs: React.Dispatch<React.SetStateAction<VaultDoc[]>>; reload: () => Promise<unknown>;
}) {
  const { toast } = useToast();
  const uploader = useUploader((d) => setDocs((l) => [d, ...l.filter((x) => x.id !== d.id)]));
  const fileInput = useRef<HTMLInputElement>(null);
  const [slot, setSlot] = useState<{ key: string | null; folder: string } | null>(null);
  const [picking, setPicking] = useState<{ key: string | null; folder: string } | null>(null);
  const docsById = new Map(docs.map((d) => [d.id, d]));
  const byKey = new Map(items.filter((i) => i.checklist_key).map((i) => [i.checklist_key!, i]));
  const extras = items.filter((i) => !i.checklist_key || !checklistFor(room.stage).some((c) => c.key === i.checklist_key));
  const inRoom = new Set(items.map((i) => i.file_id));

  const attach = async (fileId: string, target: { key: string | null; folder: string }) => {
    try {
      await addRoomItem(room.id, fileId, target.folder, target.key, items.length); await reload();
      const d = docs.find((x) => x.id === fileId);
      toast({ title: "Added to the room", description: d ? docTitle(d) : undefined });
    }
    catch (e) { toast({ variant: "destructive", title: "Couldn't add it", description: errMsg(e) }); }
  };
  const detach = async (fileId: string) => {
    try { await removeRoomItem(room.id, fileId); await reload(); } catch (e) { toast({ variant: "destructive", title: errMsg(e) }); }
  };
  const uploadInto = (target: { key: string | null; folder: string }) => { setSlot(target); fileInput.current?.click(); };
  const onFiles = async (files: File[]) => {
    const target = slot;
    if (!target) return;
    const section = target.folder === "Financials" ? "financials" : target.folder === "Company & Legal" ? "legal" : target.folder === "Team" ? "team"
      : target.folder === "Traction & Customers" ? "traction" : target.folder === "Product & Tech" ? "product" : target.folder === "Market" ? "market" : target.folder === "Pitch" ? "overview" : "other";
    const made = await uploader.run(files, { section });
    for (const [i, d] of made.entries()) await attach(d.id, i === 0 ? target : { key: null, folder: target.folder });
  };

  const stageItems = checklistFor(room.stage);
  return (
    <div className="space-y-5 pt-2">
      <input ref={fileInput} type="file" multiple className="hidden" accept={VAULT_ACCEPT}
        onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void onFiles(f); }} />
      <UploadJobs jobs={uploader.jobs} onClear={uploader.clear} />

      {FOLDERS.filter((f) => f !== "Other").map((folder) => {
        const slots = stageItems.filter((c) => c.folder === folder);
        const loose = extras.filter((i) => i.folder === folder);
        if (!slots.length && !loose.length) return null;
        return (
          <div key={folder} className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{folder}</p>
            {slots.map((c) => {
              const it = byKey.get(c.key);
              const d = it ? docsById.get(it.file_id) : undefined;
              return (
                <div key={c.key} className={cn("flex items-center gap-3 rounded-lg border p-2.5", d ? "border-border/60" : "border-dashed border-border")}>
                  {d ? <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" /> : <Circle className={cn("h-4 w-4 shrink-0", c.critical ? "text-amber-500" : "text-muted-foreground")} />}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm">{c.label}{c.critical && !d && <span className="text-xs text-amber-500 ml-1.5">expected</span>}</p>
                    {d ? <p className="text-xs text-muted-foreground truncate flex items-center gap-1"><DocIcon doc={d} className="h-3 w-3" /> {docTitle(d)}</p>
                      : <p className="text-xs text-muted-foreground">{c.why}</p>}
                  </div>
                  {d ? (
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => detach(d.id)} aria-label="Remove from room"><X className="h-3.5 w-3.5" /></Button>
                  ) : (
                    <div className="flex gap-1 shrink-0">
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => uploadInto({ key: c.key, folder })} disabled={uploader.busy}><Upload className="h-3 w-3 mr-1" /> Upload</Button>
                      {docs.length > 0 && <Button size="sm" variant="ghost" className="h-10 text-xs" onClick={() => setPicking({ key: c.key, folder })}>From vault</Button>}
                    </div>
                  )}
                </div>
              );
            })}
            {loose.map((it) => <ExtraRow key={it.file_id} room={room} item={it} doc={docsById.get(it.file_id)} onRemove={() => detach(it.file_id)} reload={reload} />)}
          </div>
        );
      })}

      <div className="space-y-1.5">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Anything else</p>
        {extras.filter((i) => !FOLDERS.slice(0, -1).includes(i.folder)).map((it) =>
          <ExtraRow key={it.file_id} room={room} item={it} doc={docsById.get(it.file_id)} onRemove={() => detach(it.file_id)} reload={reload} />)}
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => uploadInto({ key: null, folder: "Other" })} disabled={uploader.busy}><Upload className="h-3.5 w-3.5 mr-1" /> Upload</Button>
          <Button size="sm" variant="ghost" onClick={() => setPicking({ key: null, folder: "Other" })} disabled={!docs.length}><Plus className="h-3.5 w-3.5 mr-1" /> From vault</Button>
        </div>
      </div>

      {/* a dialog, so the list shows wherever the button was pressed (it used to open at the
          bottom of the room, off screen, and the button seemed to do nothing) */}
      <Dialog open={!!picking} onOpenChange={(o) => { if (!o) setPicking(null); }}>
        <DialogContent className="max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add from your Vault{picking?.key ? `: ${CHECKLIST.find((c) => c.key === picking.key)?.label}` : ""}</DialogTitle>
            <DialogDescription>Pick a document you've already uploaded. It stays in your Vault; the room only shows it.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {docs.filter((d) => !inRoom.has(d.id)).map((d) => (
              <button key={d.id} onClick={() => { const t = picking; setPicking(null); if (t) void attach(d.id, t); }}
                className="w-full min-h-[44px] flex items-center gap-2 rounded-md border border-border/60 p-2 text-left text-sm hover:border-primary/30">
                <DocIcon doc={d} className="h-4 w-4 shrink-0" /> <span className="truncate">{docTitle(d)}</span>
              </button>
            ))}
            {docs.every((d) => inRoom.has(d.id)) && <p className="text-sm text-muted-foreground">Everything in your Vault is already in this room.</p>}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ExtraRow({ room, item, doc, onRemove, reload }: { room: Room; item: RoomItem; doc?: VaultDoc; onRemove: () => void; reload: () => Promise<unknown> }) {
  if (!doc) return null;
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border/60 p-2.5">
      <DocIcon doc={doc} className="h-4 w-4" />
      <p className="text-sm truncate flex-1">{docTitle(doc)}</p>
      <select value={item.folder} onChange={async (e) => { await updateRoomItem(room.id, item.file_id, { folder: e.target.value }).catch(() => {}); await reload(); }}
        className="h-7 rounded-md border border-input bg-background px-1.5 text-xs">
        {FOLDERS.map((f) => <option key={f}>{f}</option>)}
      </select>
      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onRemove} aria-label="Remove from room"><X className="h-3.5 w-3.5" /></Button>
    </div>
  );
}

// ── AI checks across the whole room ─────────────────────────────────────────
function Checks({ room, docs, items }: { room: Room; docs: VaultDoc[]; items: RoomItem[] }) {
  const audit = useInsight<AuditData>("audit", room.id);
  const names = Object.fromEntries(docs.map((d) => [d.id, docTitle(d)]));
  const readable = items.filter((i) => { const d = docs.find((x) => x.id === i.file_id); return d && (d.kind === "pdf" || d.kind === "sheet" || d.page_count > 0) && d.render_status === "ready"; }).length;
  return (
    <div className="space-y-6 pt-2">
      <div className="space-y-2">
        <p className="font-semibold text-sm flex items-center gap-1.5"><ShieldAlert className="h-4 w-4 text-primary" /> Do your numbers match?</p>
        <p className="text-xs text-muted-foreground">Compares every number across your deck, model and accounts: the mismatch an analyst finds first, found by you before they do.</p>
        {readable < 1 ? <p className="text-xs text-amber-500">Add a PDF or spreadsheet to this room first.</p> : (
          <InsightShell {...audit} has={!!audit.insight} cta="Check consistency" when={audit.insight?.created_at} onRun={() => audit.run("audit", { room_id: room.id })}>
            {audit.insight && <AuditView data={audit.insight.data} />}
          </InsightShell>
        )}
      </div>
      <div className="space-y-2 border-t border-border/50 pt-5">
        <p className="font-semibold text-sm flex items-center gap-1.5"><Eye className="h-4 w-4 text-primary" /> How would this investor read it?</p>
        {readable < 1 ? <p className="text-xs text-amber-500">Add a PDF to this room first.</p> : <ShadowTab subject={{ room_id: room.id }} subjectId={room.id} names={names} />}
      </div>
    </div>
  );
}

// ── Investor updates ────────────────────────────────────────────────────────
type Kpi = { label: string; value: string; change?: string };
const blankKpis = (): Kpi[] => [{ label: "Monthly revenue", value: "", change: "" }, { label: "Customers", value: "", change: "" }, { label: "Runway (months)", value: "", change: "" }];

function Updates({ room }: { room: Room }) {
  const { toast } = useToast();
  const [list, setList] = useState<Update[] | null>(null);
  const [draft, setDraft] = useState<{ id?: string; title: string; body: string; kpis: Kpi[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => listUpdates().then((u) => setList(u.filter((x) => x.room_id === room.id))).catch(() => setList([])), [room.id]);
  useEffect(() => { void load(); }, [load]);

  const save = async (publish: false | "publish" | "email") => {
    if (!draft?.title.trim()) return;
    setBusy(publish || "save");
    try {
      const u = await saveUpdate({ id: draft.id, room_id: room.id, title: draft.title.trim(), body: draft.body, kpis: draft.kpis.filter((k) => k.label.trim() && k.value.trim()) });
      if (publish) {
        const r = await intel<{ sent: number; recipients: number }>("publish_update", { update_id: u.id, email: publish === "email" });
        toast({ title: "Published", description: publish === "email" ? `Emailed ${r.sent} of ${r.recipients} investors who opened this room.` : "Investors see it in the room's Updates tab." });
      } else toast({ title: "Draft saved" });
      setDraft(null);
      await load();
    } catch (e) { toast({ variant: "destructive", title: "Couldn't save the update", description: errMsg(e) }); }
    finally { setBusy(null); }
  };

  const del = async (u: Update) => {
    if (!confirm("Delete this update?")) return;
    try { await deleteUpdate(u.id); await load(); } catch (e) { toast({ variant: "destructive", title: errMsg(e) }); }
  };

  if (draft) {
    return (
      <Card className="p-4 space-y-3 mt-2">
        <div><Label htmlFor="rooms-panel-title" className="text-xs">Title</Label><Input id="rooms-panel-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="November update: first bank partner signed" /></div>
        <div role="group" aria-label="Key numbers" className="space-y-1.5">
          <p className="text-xs">Key numbers</p>
          {draft.kpis.map((k, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-1.5">
              <Input className="h-8 text-xs" value={k.label} placeholder="Metric" onChange={(e) => setDraft({ ...draft, kpis: draft.kpis.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
              <Input className="h-8 text-xs" value={k.value} placeholder="Value" onChange={(e) => setDraft({ ...draft, kpis: draft.kpis.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} />
              <Input className="h-8 text-xs" value={k.change ?? ""} placeholder="Change (+18% MoM)" onChange={(e) => setDraft({ ...draft, kpis: draft.kpis.map((x, j) => (j === i ? { ...x, change: e.target.value } : x)) })} />
              <Button aria-label="Remove this number" size="icon" variant="ghost" className="h-8 w-8" onClick={() => setDraft({ ...draft, kpis: draft.kpis.filter((_, j) => j !== i) })}><X className="h-3.5 w-3.5" /></Button>
            </div>
          ))}
          {draft.kpis.length < 8 && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setDraft({ ...draft, kpis: [...draft.kpis, { label: "", value: "", change: "" }] })}><Plus className="h-3 w-3 mr-1" /> Add number</Button>}
        </div>
        <div><Label htmlFor="rooms-panel-update" className="text-xs">Update</Label><Textarea id="rooms-panel-update" rows={6} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} placeholder="Wins, lowlights, what you need help with…" /></div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => save("email")} disabled={!!busy || !draft.title.trim()}>{busy === "email" ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Send className="h-3.5 w-3.5 mr-1" />} Publish & email</Button>
          <Button size="sm" variant="secondary" onClick={() => save("publish")} disabled={!!busy || !draft.title.trim()}>{busy === "publish" && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}Publish only</Button>
          <Button size="sm" variant="ghost" onClick={() => save(false)} disabled={!!busy || !draft.title.trim()}>Save draft</Button>
          <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
        </div>
        <p className="text-xs text-muted-foreground">Emails go only to investors who left an email when opening this room.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-3 pt-2">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">Regular updates keep interested investors warm between meetings. They appear inside the room.</p>
        <Button size="sm" onClick={() => setDraft({ title: "", body: "", kpis: blankKpis() })}><Plus className="h-3.5 w-3.5 mr-1" /> New update</Button>
      </div>
      {list === null ? <div className="py-6 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div>
        : list.length === 0 ? <p className="text-sm text-muted-foreground py-4 text-center">No updates yet.</p>
        : list.map((u) => (
          <div key={u.id} className="flex items-center gap-3 rounded-lg border border-border/60 p-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{u.title}</p>
              <p className="text-xs text-muted-foreground">{u.published_at ? `Published ${fmtDate(u.published_at)}` : "Draft"}{u.emailed_at ? " · emailed" : ""}</p>
            </div>
            {!u.published_at && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setDraft({ id: u.id, title: u.title, body: u.body, kpis: u.kpis?.length ? u.kpis : blankKpis() })}>Edit</Button>}
            <Button aria-label="Delete this update" size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => del(u)}><Trash2 className="h-3.5 w-3.5" /></Button>
          </div>
        ))}
    </div>
  );
}

// ── Branding, welcome and folder order ──────────────────────────────────────
function Brand({ room, onSave, docs, folders }: {
  room: Room; onSave: (p: Partial<Pick<Room, "description" | "branding">>) => Promise<void>; docs: VaultDoc[]; folders: string[];
}) {
  const { toast } = useToast();
  const [accent, setAccent] = useState(room.branding?.accent || "#C9A84C");
  const [welcome, setWelcome] = useState(room.branding?.welcome || "");
  const [description, setDescription] = useState(room.description || "");
  const [logoPath, setLogoPath] = useState(room.branding?.logo_path || "");
  const [videoUrl, setVideoUrl] = useState(room.branding?.video_url || "");
  const [videoFile, setVideoFile] = useState(room.branding?.video_file_id || "");
  const [order, setOrder] = useState<string[]>(() => orderFolders(folders, room.branding?.folder_order ?? []));
  useEffect(() => { setOrder((cur) => orderFolders(folders, cur)); }, [folders.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const videos = docs.filter((d) => d.kind === "video");
  const videoLinkOk = !videoUrl.trim() || /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be|loom\.com|vimeo\.com)\//i.test(videoUrl.trim());

  const upload = async (f: File) => {
    try { setLogoPath(await uploadBrandLogo(room.id, f)); toast({ title: "Logo uploaded. Save to apply." }); }
    catch (e) { toast({ variant: "destructive", title: errMsg(e) }); }
  };
  const move = (i: number, d: -1 | 1) => setOrder((cur) => {
    const next = [...cur]; const j = i + d;
    if (j < 0 || j >= next.length) return cur;
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });
  const save = async () => {
    if (!videoLinkOk) { toast({ variant: "destructive", title: "Use a YouTube, Loom or Vimeo link for the video" }); return; }
    setBusy(true);
    const url = videoUrl.trim() ? (/^https?:\/\//i.test(videoUrl.trim()) ? videoUrl.trim() : `https://${videoUrl.trim()}`) : undefined;
    await onSave({
      description: description.trim() || null,
      branding: {
        accent, welcome: welcome.trim() || undefined, logo_path: logoPath || undefined,
        video_url: url, video_file_id: !url && videoFile ? videoFile : undefined,
        folder_order: order.length ? order : undefined,
      },
    });
    setBusy(false);
    toast({ title: "Saved" });
  };
  return (
    <div className="space-y-5 pt-2 max-w-lg">
      <div className="flex items-center gap-3">
        <Label htmlFor="rooms-panel-accent-colour" className="text-xs w-24">Accent colour</Label>
        <input id="rooms-panel-accent-colour" type="color" value={accent} onChange={(e) => setAccent(e.target.value)} className="h-10 w-14 rounded border border-input bg-background" />
        <span className="text-xs text-muted-foreground">{accent}</span>
      </div>
      <div className="flex items-center gap-3">
        <Label className="text-xs w-24">Logo</Label>
        <input aria-label="Logo" ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        <Button size="sm" variant="outline" className="h-10" onClick={() => input.current?.click()}><Upload className="h-3.5 w-3.5 mr-1" /> {logoPath ? "Replace" : "Upload"}</Button>
        {logoPath && <Button size="sm" variant="ghost" className="h-10" onClick={() => setLogoPath("")}>Remove</Button>}
      </div>

      <div className="space-y-1">
        <Label htmlFor="rooms-panel-welcome-message" className="text-xs">Welcome message</Label>
        <Textarea id="rooms-panel-welcome-message" rows={3} value={welcome} maxLength={600} onChange={(e) => setWelcome(e.target.value)}
          placeholder="Thanks for taking a look. Start with the deck, then the model. Ask me anything with the Ask button." />
        <p className="text-xs text-muted-foreground">Investors see this first. Leave it empty and we write a short welcome from your company profile and this room: your name, sector, country, stage, round and folders. Nothing is made up.</p>
      </div>
      <div className="space-y-1">
        <Label htmlFor="rooms-panel-about-this-room" className="text-xs">About this room</Label>
        <Textarea id="rooms-panel-about-this-room" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Raising $1.5M seed. Closing March 2027." />
      </div>

      <div role="group" aria-label="Welcome video (optional)" className="space-y-2">
        <p className="text-xs">Welcome video (optional)</p>
        <Input value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="YouTube, Loom or Vimeo link" className="h-10" />
        {!videoLinkOk && <p className="text-xs text-destructive">Use a YouTube, Loom or Vimeo link.</p>}
        {videos.length > 0 && !videoUrl.trim() && (
          <select value={videoFile} onChange={(e) => setVideoFile(e.target.value)} className="w-full h-10 rounded-md border border-input bg-background px-2 text-sm">
            <option value="">Or pick a video from your vault…</option>
            {videos.map((v) => <option key={v.id} value={v.id}>{docTitle(v)}</option>)}
          </select>
        )}
        <p className="text-xs text-muted-foreground">A minute from you on camera, shown on the welcome screen. No video, nothing shows.</p>
      </div>

      {order.length > 1 && (
        <div role="group" aria-label="Folder order" className="space-y-2">
          <p className="text-xs">Folder order</p>
          <div className="rounded-lg border border-border/60 divide-y divide-border/50">
            {order.map((name, i) => (
              <div key={name} className="flex items-center gap-2 px-3 min-h-[44px]">
                <span className="text-xs text-muted-foreground tabular-nums w-4">{i + 1}</span>
                <span className="text-sm flex-1 truncate">{name}</span>
                <Button size="icon" variant="ghost" className="h-10 w-10" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${name} up`}><ChevronUp className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" className="h-10 w-10" disabled={i === order.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${name} down`}><ChevronDown className="h-4 w-4" /></Button>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Investors see folders in this order, all closed, with your deck under “Start here”. The default puts the pitch first and legal last.</p>
        </div>
      )}

      <Button onClick={save} disabled={busy} className="h-10">{busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Save</Button>
    </div>
  );
}
