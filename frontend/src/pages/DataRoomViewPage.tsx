import { useState, useEffect, useRef, useCallback } from "react";
import { useParams } from "react-router-dom";
import {
  Building2, FileText, FileSpreadsheet, FolderOpen, Lock, CheckCircle2, Loader2, Eye,
  Download, Shield, AlertCircle, BarChart2, Users, Globe, TrendingUp, Cpu, ShieldCheck,
  Star, Film, Image as ImageIcon, X, KeyRound, Mail,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  dataroom, viewerSession, RoomError, type Room, type RoomFile, type RoomGates,
} from "@/lib/dataroom";

// ── Section config ────────────────────────────────────────────────────────────

const SECTIONS = [
  { key: "overview",   label: "Company Overview", icon: Building2 },
  { key: "financials", label: "Financials",        icon: BarChart2 },
  { key: "legal",      label: "Legal",             icon: ShieldCheck },
  { key: "team",       label: "Team",              icon: Users },
  { key: "product",    label: "Product",           icon: Cpu },
  { key: "market",     label: "Market",            icon: Globe },
  { key: "traction",   label: "Traction",          icon: TrendingUp },
  { key: "other",      label: "Other",             icon: FolderOpen },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function fileIcon(fileType: string) {
  const t = fileType || "";
  if (t.includes("pdf")) return <FileText className="h-5 w-5 text-red-400" />;
  if (t.includes("sheet") || t.includes("excel") || t.includes("csv")) return <FileSpreadsheet className="h-5 w-5 text-green-400" />;
  if (t.startsWith("video/")) return <Film className="h-5 w-5 text-blue-400" />;
  if (t.startsWith("image/")) return <ImageIcon className="h-5 w-5 text-amber-400" />;
  return <FileText className="h-5 w-5 text-muted-foreground" />;
}

function fmtBytes(b: number) {
  if (!b) return "—";
  if (b < 1048576) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1048576).toFixed(1)} MB`;
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen flex items-center justify-center bg-background px-4">{children}</div>;
}

// ── Page ──────────────────────────────────────────────────────────────────────

type Phase = "loading" | "gate" | "room" | "error";

export default function DataRoomViewPage() {
  const { token = "" } = useParams<{ token: string }>();
  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState<string | null>(null);
  const [gates, setGates] = useState<RoomGates | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [viewerToken, setViewerToken] = useState<string | null>(null);

  const enterRoom = useCallback((vt: string, r: Room) => {
    viewerSession.set(token, vt);
    setViewerToken(vt);
    setRoom(r);
    setPhase("room");
  }, [token]);

  const fail = (e: unknown) => {
    setError(e instanceof RoomError ? e.message : "This data room could not be loaded.");
    setPhase("error");
  };

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      // Returning in the same tab: reuse the server-signed viewer token.
      const stored = viewerSession.get(token);
      if (stored) {
        try {
          const { room: r } = await dataroom.room(token, stored);
          if (!cancelled) enterRoom(stored, r);
          return;
        } catch (e) {
          if (!(e instanceof RoomError && e.code === "gate_required")) { if (!cancelled) fail(e); return; }
          viewerSession.clear(token);
        }
      }
      try {
        const g = await dataroom.open(token);
        if (cancelled) return;
        // No gates switched on: go straight in, we don't ask for anything.
        if (!g.require_email && !g.has_password && !g.requires_nda) {
          const { viewer_token, room: r } = await dataroom.access(token, {});
          if (!cancelled) enterRoom(viewer_token, r);
          return;
        }
        setGates(g);
        setPhase("gate");
      } catch (e) {
        if (!cancelled) fail(e);
      }
    })();
    return () => { cancelled = true; };
  }, [token, enterRoom]);

  // Time spent: sent when the tab is hidden or closed (the server keeps the latest value).
  const openedAt = useRef<number>(0);
  useEffect(() => {
    if (phase !== "room" || !viewerToken) return;
    openedAt.current = Date.now();
    const send = () => dataroom.leave(token, viewerToken, (Date.now() - openedAt.current) / 1000);
    const onVis = () => { if (document.visibilityState === "hidden") send(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", send);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", send);
    };
  }, [phase, viewerToken, token]);

  if (phase === "loading") {
    return <Centered><Loader2 className="h-8 w-8 animate-spin text-primary" /></Centered>;
  }

  if (phase === "error") {
    return (
      <Centered>
        <div className="text-center max-w-sm space-y-3">
          <AlertCircle className="h-12 w-12 text-destructive mx-auto" />
          <h1 className="text-xl font-bold">Data Room Unavailable</h1>
          <p className="text-sm text-muted-foreground">{error || "This link is invalid or has been deactivated."}</p>
        </div>
      </Centered>
    );
  }

  if (phase === "gate" && gates) {
    return <GateForm token={token} gates={gates} onEnter={enterRoom} onFatal={fail} />;
  }

  if (!room || !viewerToken) return null;
  return <RoomView token={token} viewerToken={viewerToken} room={room} />;
}

// ── Gate: only asks for what the founder switched on ──────────────────────────

function GateForm({ token, gates, onEnter, onFatal }: {
  token: string; gates: RoomGates;
  onEnter: (vt: string, r: Room) => void; onFatal: (e: unknown) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const canSubmit =
    (!gates.require_email || email.trim().length > 3) &&
    (!gates.has_password || password.length > 0) &&
    (!gates.requires_nda || (agreed && name.trim().length >= 2));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setFormError(null);
    try {
      const { viewer_token, room } = await dataroom.access(token, {
        name: name.trim() || undefined,
        email: email.trim() || undefined,
        password: gates.has_password ? password : undefined,
        accept_nda: gates.requires_nda ? agreed : undefined,
      });
      onEnter(viewer_token, room);
    } catch (err) {
      if (err instanceof RoomError && ["not_found", "inactive", "expired"].includes(err.code)) { onFatal(err); return; }
      setFormError(err instanceof RoomError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Centered>
      <Card className="w-full max-w-md p-8">
        <form onSubmit={submit} className="space-y-6">
          <div className="text-center space-y-2">
            <div className="flex items-center justify-center h-14 w-14 rounded-full bg-primary/10 mx-auto">
              {gates.requires_nda ? <Shield className="h-7 w-7 text-primary" /> : <Lock className="h-7 w-7 text-primary" />}
            </div>
            <h1 className="text-xl font-black">{gates.startup_name || "Data Room"}</h1>
            <p className="text-sm text-muted-foreground">
              {gates.investor_name ? `Shared with ${gates.investor_name}. ` : ""}
              The founder asked for the following before you open it.
            </p>
          </div>

          <div className="space-y-3">
            {gates.require_email && (
              <div>
                <Label htmlFor="dr-email" className="flex items-center gap-1"><Mail className="h-3 w-3" /> Email address</Label>
                <Input id="dr-email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@fund.com" />
              </div>
            )}
            {gates.requires_nda && (
              <div>
                <Label htmlFor="dr-name">Your full name</Label>
                <Input id="dr-name" autoComplete="name" value={name} onChange={e => setName(e.target.value)} placeholder="Name to sign the NDA" />
              </div>
            )}
            {gates.has_password && (
              <div>
                <Label htmlFor="dr-pw" className="flex items-center gap-1"><KeyRound className="h-3 w-3" /> Password</Label>
                <Input id="dr-pw" type="password" autoComplete="off" value={password} onChange={e => setPassword(e.target.value)} />
              </div>
            )}
          </div>

          {gates.requires_nda && (
            <label className="flex items-start gap-2 text-xs text-muted-foreground bg-muted/40 rounded-lg p-3 cursor-pointer">
              <input type="checkbox" className="mt-0.5" checked={agreed} onChange={e => setAgreed(e.target.checked)} />
              <span><span className="font-semibold text-foreground">Non-disclosure agreement. </span>{gates.nda_text}</span>
            </label>
          )}

          {formError && <p className="text-sm text-destructive">{formError}</p>}

          <Button type="submit" className="w-full" disabled={busy || !canSubmit}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Lock className="h-4 w-4 mr-2" />}
            {gates.requires_nda ? "Agree & open" : "Open"}
          </Button>
        </form>
      </Card>
    </Centered>
  );
}

// ── Room ──────────────────────────────────────────────────────────────────────

function RoomView({ token, viewerToken, room }: { token: string; viewerToken: string; room: Room }) {
  const [activeSection, setActiveSection] = useState<string>("all");
  const [openFile, setOpenFile] = useState<RoomFile | null>(null);

  const sectionKeys = [...new Set(room.files.map(f => f.section || "other"))];
  const filteredFiles = activeSection === "all" ? room.files : room.files.filter(f => (f.section || "other") === activeSection);
  const featuredFiles = room.files.filter(f => f.is_featured);
  const card = (file: RoomFile) => <FileCard key={file.id} file={file} onOpen={() => setOpenFile(file)} />;

  return (
    <div className="min-h-screen bg-background">
      <div className="border-b border-border/60 bg-card/50 backdrop-blur sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-black">{room.startup_name || "Data Room"}</h1>
            <p className="text-xs text-muted-foreground">{room.total_files} document{room.total_files !== 1 ? "s" : ""} available</p>
          </div>
          <div className="flex items-center gap-2">
            {room.nda_accepted && (
              <Badge variant="outline" className="text-[10px] border-purple-500/40 text-purple-400 gap-1">
                <CheckCircle2 className="h-2.5 w-2.5" /> NDA Signed
              </Badge>
            )}
            <Badge variant="outline" className="text-[10px] gap-1"><Eye className="h-2.5 w-2.5" /> Confidential</Badge>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-[200px_1fr] gap-6">
          <div className="space-y-1">
            <button
              onClick={() => setActiveSection("all")}
              className={cn("w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors", activeSection === "all" ? "bg-primary/10 text-primary" : "hover:bg-muted/60 text-muted-foreground")}
            >
              <FolderOpen className="h-4 w-4" /> All Documents
              <span className="ml-auto text-xs opacity-60">{room.files.length}</span>
            </button>
            {SECTIONS.filter(s => sectionKeys.includes(s.key)).map(s => (
              <button
                key={s.key}
                onClick={() => setActiveSection(s.key)}
                className={cn("w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors", activeSection === s.key ? "bg-primary/10 text-primary" : "hover:bg-muted/60 text-muted-foreground")}
              >
                <s.icon className="h-4 w-4" /> {s.label}
                <span className="ml-auto text-xs opacity-60">{room.files.filter(f => (f.section || "other") === s.key).length}</span>
              </button>
            ))}
          </div>

          <div className="space-y-4">
            {activeSection === "all" && featuredFiles.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground flex items-center gap-1">
                  <Star className="h-3 w-3 text-yellow-500" /> Featured
                </p>
                {featuredFiles.map(card)}
              </div>
            )}
            {(activeSection !== "all" || featuredFiles.length < filteredFiles.length) && (
              <div className="space-y-2">
                {activeSection === "all" && featuredFiles.length > 0 && (
                  <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">All Documents</p>
                )}
                {filteredFiles.filter(f => activeSection !== "all" || !f.is_featured).map(card)}
              </div>
            )}
            {filteredFiles.length === 0 && (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <FolderOpen className="h-10 w-10 text-muted-foreground/40 mb-3" />
                <p className="text-muted-foreground">No documents in this section</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="border-t border-border/40 mt-12 py-4 text-center text-xs text-muted-foreground/50">
        Powered by VenturePrep · All materials are confidential
      </div>

      <DocumentViewer
        token={token}
        viewerToken={viewerToken}
        file={openFile}
        room={room}
        onClose={() => setOpenFile(null)}
      />
    </div>
  );
}

function FileCard({ file, onOpen }: { file: RoomFile; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full text-left flex items-start gap-3 p-4 rounded-xl border border-border/60 hover:border-primary/20 hover:bg-primary/[0.02] transition-colors group"
    >
      <div className="mt-0.5 flex-shrink-0">{fileIcon(file.file_type)}</div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className="font-medium text-sm truncate">{file.display_name || file.filename}</p>
          {file.is_featured && <Star className="h-3 w-3 text-yellow-500 fill-yellow-500 flex-shrink-0" />}
        </div>
        {file.description && <p className="text-xs text-muted-foreground mt-0.5">{file.description}</p>}
        <p className="text-[10px] text-muted-foreground/50 mt-1">{fmtBytes(file.file_size)}</p>
      </div>
      <Eye className="h-4 w-4 text-muted-foreground/40 group-hover:text-primary/60 transition-colors flex-shrink-0 mt-0.5" />
    </button>
  );
}

// ── Viewer: PDF / image / video / text inline; everything else download-if-allowed ──

function DocumentViewer({ token, viewerToken, file, room, onClose }: {
  token: string; viewerToken: string; file: RoomFile | null; room: Room; onClose: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    setUrl(null); setText(null); setMsg(null);
    if (!file) return;
    if (!file.preview) {
      setMsg(room.allow_download
        ? "This file type can't be previewed in the browser yet. You can download it."
        : "This file type can't be previewed in the browser yet, and the founder hasn't allowed downloads. Ask the founder for a PDF version.");
      return;
    }
    let cancelled = false;
    setLoading(true);
    dataroom.file(token, viewerToken, file.id)
      .then(async ({ url: u, preview }) => {
        if (cancelled) return;
        if (preview === "text") {
          const t = await fetch(u).then(r => r.text()).catch(() => null);
          if (!cancelled) setText(t ?? "Couldn't load this text file.");
        } else {
          setUrl(u);
        }
      })
      .catch(e => { if (!cancelled) setMsg(e instanceof RoomError ? e.message : "Couldn't open this document."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [file, token, viewerToken, room.allow_download]);

  const download = async () => {
    if (!file) return;
    setDownloading(true);
    try {
      const { url: u } = await dataroom.file(token, viewerToken, file.id, true);
      window.location.href = u;
    } catch (e) {
      setMsg(e instanceof RoomError ? e.message : "Download failed.");
    } finally {
      setDownloading(false);
    }
  };

  const mark = [room.viewer.email || room.viewer.name, room.startup_name, "Confidential"].filter(Boolean).join(" · ");

  return (
    <Dialog open={!!file} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-5xl w-[96vw] h-[90vh] flex flex-col p-0 gap-0 [&>button]:hidden">
        <DialogHeader className="flex-row items-center justify-between space-y-0 px-4 py-3 border-b">
          <div className="min-w-0">
            <DialogTitle className="text-sm truncate">{file?.display_name || file?.filename}</DialogTitle>
            <DialogDescription className="text-xs">{file ? fmtBytes(file.file_size) : ""}</DialogDescription>
          </div>
          <div className="flex items-center gap-1">
            {room.allow_download && (
              <Button size="sm" variant="outline" onClick={download} disabled={downloading}>
                {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Download className="h-3.5 w-3.5 mr-1" />} Download
              </Button>
            )}
            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></Button>
          </div>
        </DialogHeader>
        <div className="relative flex-1 min-h-0 bg-muted/30 overflow-hidden" onContextMenu={e => e.preventDefault()}>
          {loading && <div className="absolute inset-0 flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>}
          {msg && !loading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center px-6">
              <FileText className="h-10 w-10 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground max-w-sm">{msg}</p>
            </div>
          )}
          {url && file?.preview === "pdf" && (
            <iframe title={file.display_name} src={`${url}#toolbar=${room.allow_download ? 1 : 0}&navpanes=0`} className="w-full h-full border-0" />
          )}
          {url && file?.preview === "image" && (
            <div className="w-full h-full overflow-auto flex items-center justify-center p-4">
              <img src={url} alt={file.display_name} className="max-w-full max-h-full object-contain select-none" draggable={false} />
            </div>
          )}
          {url && file?.preview === "video" && (
            <div className="w-full h-full flex items-center justify-center bg-black">
              <video src={url} controls playsInline preload="metadata" className="max-w-full max-h-full"
                controlsList={room.allow_download ? undefined : "nodownload"} />
            </div>
          )}
          {text !== null && (
            <pre className="w-full h-full overflow-auto p-6 text-sm whitespace-pre-wrap font-mono">{text}</pre>
          )}
          {(url || text !== null) && file?.preview !== "video" && (
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden select-none">
              <div className="absolute inset-[-50%] flex flex-wrap content-center gap-x-24 gap-y-20 rotate-[-30deg] opacity-[0.07]">
                {Array.from({ length: 40 }).map((_, i) => (
                  <span key={i} className="text-sm font-semibold whitespace-nowrap">{mark}</span>
                ))}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
