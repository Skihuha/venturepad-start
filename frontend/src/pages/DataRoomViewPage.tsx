import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useLocation, useParams } from "react-router-dom";
import { appUrl, dataroomTokenFrom } from "@/lib/auth-redirect";
import { FileText, FileSpreadsheet, FolderOpen, Lock, CheckCircle2, Loader2, Eye, Download, Shield, AlertCircle, Star, Film, Image as ImageIcon, X, KeyRound, Mail, Link2, ExternalLink, MessageSquare, Search, Feather, Newspaper, ArrowLeft, UsersRound, Hourglass, Info, Banknote, ChevronDown } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  dataroom, viewerSession, RoomError, PageTracker, prefersLite, seen, seenEntry, seenStatus, isNewSince,
  type Room, type RoomFile, type RoomGates, type Branding, type SearchHit, type RoomUpdate, type SeenState,
} from "@/lib/dataroom";
import { CoverHero, FolderRow, SeenMark, isPitchFolder, isTractionFolder, roundBits, tileStyle, tint } from "@/components/dataroom/Welcome";
import { useAuthStore } from "@/stores/auth-store";
import { PageViewer, Watermark } from "@/components/dataroom/PageViewer";
import { SheetViewer } from "@/components/dataroom/SheetViewer";
import { QaPanel, type QaContext } from "@/components/dataroom/QaPanel";
import { InviteDialog, RoundCardView, TrackingNotice, VerifiedRevenueView } from "@/components/dataroom/RoomExtras";

// ── Helpers ───────────────────────────────────────────────────────────────────

function fileIcon(file: RoomFile) {
  const t = file.file_type || "";
  if (file.kind === "link") return <Link2 className="h-5 w-5 text-sky-400" />;
  if (file.kind === "sheet" || t.includes("sheet") || t.includes("excel") || t.includes("csv")) return <FileSpreadsheet className="h-5 w-5 text-green-400" />;
  if (t.includes("pdf")) return <FileText className="h-5 w-5 text-red-400" />;
  if (t.startsWith("video/")) return <Film className="h-5 w-5 text-blue-400" />;
  if (t.startsWith("image/")) return <ImageIcon className="h-5 w-5 text-amber-400" />;
  return <FileText className="h-5 w-5 text-muted-foreground" />;
}

function fileMeta(f: RoomFile) {
  if (f.kind === "link") { try { return new URL(f.external_url || "").hostname.replace(/^www\./, ""); } catch { return "Link"; } }
  if (f.preview === "pages") return `${f.page_count} page${f.page_count === 1 ? "" : "s"}`;
  if (f.preview === "sheet" && f.sheet_meta) return `${f.sheet_meta.length} sheet${f.sheet_meta.length === 1 ? "" : "s"}`;
  if (!f.file_size) return "";
  return f.file_size < 1048576 ? `${(f.file_size / 1024).toFixed(0)} KB` : `${(f.file_size / 1048576).toFixed(1)} MB`;
}

const validAccent = (b?: Branding | null) => (b?.accent && /^#[0-9a-fA-F]{6}$/.test(b.accent) ? b.accent : null);

function Centered({ children, accent }: { children: React.ReactNode; accent?: string | null }) {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      {accent && <div className="h-1 w-full" style={{ background: accent }} />}
      <div className="flex-1 flex items-center justify-center px-4">{children}</div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

type Phase = "loading" | "gate" | "room" | "error";

export default function DataRoomViewPage() {
  const params = useParams<{ token: string }>();
  const { search } = useLocation();
  const token = params.token ?? dataroomTokenFrom(search) ?? "";
  // "View as investor" from Founder Vault: the founder's own sign-in, nothing recorded.
  const wantsPreview = new URLSearchParams(search).get("preview") === "1";
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const authLoading = useAuthStore((s) => s.isLoading);
  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState<string | null>(null);
  const [gates, setGates] = useState<RoomGates | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [viewerToken, setViewerToken] = useState<string | null>(null);

  const enterRoom = useCallback((vt: string, r: Room, remember?: string) => {
    viewerSession.set(token, vt);
    if (remember) viewerSession.remember(token, remember);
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
    if (wantsPreview && authLoading) return; // wait to know who this is
    let cancelled = false;
    (async () => {
      if (wantsPreview && signedIn) {
        try {
          const [{ viewer_token, room: r }, g] = await Promise.all([dataroom.preview(token), dataroom.open(token, true)]);
          if (cancelled) return;
          setViewerToken(viewer_token);
          setRoom(r);
          if (g.cover) { setGates(g); setPhase("gate"); } else setPhase("room");
          return;
        } catch (e) {
          if (!cancelled) fail(e);
          return;
        }
      }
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
      // Returning on this device: the remember token stands in for email, code and password.
      const remembered = viewerSession.remembered(token);
      if (remembered) {
        try {
          const r = await dataroom.returning(token, remembered);
          if (!cancelled) enterRoom(r.viewer_token, r.room, r.remember_token);
          return;
        } catch (e) {
          if (e instanceof RoomError && ["not_found", "inactive", "expired"].includes(e.code)) { if (!cancelled) fail(e); return; }
          viewerSession.forget(token); // password changed, new NDA, or expired: ask again
        }
      }
      try {
        const g = await dataroom.open(token);
        if (cancelled) return;
        // A single shared deck with no gates opens straight on the deck. Rooms open on their welcome.
        if (!g.cover && !g.require_email && !g.verify_email && !g.has_password && !g.requires_nda) {
          const { viewer_token, remember_token, room: r } = await dataroom.access(token, {});
          if (!cancelled) enterRoom(viewer_token, r, remember_token);
          return;
        }
        setGates(g);
        setPhase("gate");
      } catch (e) {
        if (!cancelled) fail(e);
      }
    })();
    return () => { cancelled = true; };
  }, [token, enterRoom, wantsPreview, signedIn, authLoading]);

  // Going from the welcome screen into the room starts at the top ("Start here"), not where the cover was scrolled to.
  useEffect(() => { if (phase === "room") window.scrollTo(0, 0); }, [phase]);

  // Total time in the room: sent when the tab is hidden or closed (the server keeps the latest value).
  const openedAt = useRef<number>(0);
  useEffect(() => {
    if (phase !== "room" || !viewerToken || room?.preview) return;
    openedAt.current = Date.now();
    const send = () => dataroom.leave(token, viewerToken, (Date.now() - openedAt.current) / 1000);
    const onVis = () => { if (document.visibilityState === "hidden") send(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", send);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", send);
    };
  }, [phase, viewerToken, token, room?.preview]);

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
    // Preview: the founder sees the welcome exactly as investors do, then goes in without being counted.
    const previewEnter = room && viewerToken ? () => setPhase("room") : undefined;
    return <GateForm token={token} gates={gates} onEnter={enterRoom} onFatal={fail} previewEnter={previewEnter} />;
  }

  if (!room || !viewerToken) return null;
  return <RoomView token={token} viewerToken={viewerToken} room={room} />;
}

// ── Gate: only asks for what the founder switched on ──────────────────────────

function GateForm({ token, gates, onEnter, onFatal, previewEnter }: {
  token: string; gates: RoomGates;
  onEnter: (vt: string, r: Room, remember?: string) => void; onFatal: (e: unknown) => void;
  previewEnter?: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const accent = validAccent(gates.branding);
  const needsEmail = gates.require_email || gates.verify_email;
  // Rooms can ask for an email without requiring it: investors may skip it.
  const optionalEmail = !needsEmail && !!gates.cover?.ask_email;
  const awaitingCode = gates.verify_email && codeSentTo !== email.trim().toLowerCase();

  const canSubmit =
    (!needsEmail || email.trim().length > 3) &&
    (!gates.verify_email || awaitingCode || code.trim().length >= 6) &&
    (!gates.has_password || password.length > 0) &&
    (!gates.requires_nda || (agreed && name.trim().length >= 2));

  const isFatal = (err: unknown) => err instanceof RoomError && ["not_found", "inactive", "expired"].includes(err.code);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (previewEnter) { previewEnter(); return; }
    if (!canSubmit) return;
    setBusy(true);
    setFormError(null);
    try {
      if (awaitingCode) {
        await dataroom.sendCode(token, email.trim());
        setCodeSentTo(email.trim().toLowerCase());
        setCode("");
        return;
      }
      const { viewer_token, remember_token, room } = await dataroom.access(token, {
        name: name.trim() || undefined,
        email: email.trim() || undefined,
        code: gates.verify_email ? code.trim() : undefined,
        password: gates.has_password ? password : undefined,
        accept_nda: gates.requires_nda ? agreed : undefined,
      });
      onEnter(viewer_token, room, remember_token);
    } catch (err) {
      if (isFatal(err)) { onFatal(err); return; }
      if (err instanceof RoomError && err.code === "code_required") setCodeSentTo(null);
      setFormError(err instanceof RoomError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const fields = (
    <div className="space-y-3">
      {(needsEmail || optionalEmail) && (
        <div>
          <Label htmlFor="dr-email" className="flex items-center gap-1">
            <Mail className="h-3 w-3" /> Your email{optionalEmail && <span className="font-normal text-muted-foreground">(optional)</span>}
          </Label>
          <Input id="dr-email" type="email" autoComplete="email" inputMode="email" value={email} onChange={e => setEmail(e.target.value)}
            placeholder="you@fund.com" className="h-11" />
          {gates.restricted && <p className="text-xs text-muted-foreground mt-1">Use the email address this link was sent to.</p>}
          {optionalEmail && <p className="text-xs text-muted-foreground mt-1">So the founder knows who to follow up with. Leave it empty to go straight in.</p>}
        </div>
      )}
      {gates.verify_email && !awaitingCode && (
        <div>
          <Label htmlFor="dr-code">6-digit code</Label>
          <Input id="dr-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} className="h-11"
            onChange={e => setCode(e.target.value.replace(/\D/g, ""))} placeholder="Check your inbox" />
          <p className="text-xs text-muted-foreground mt-1">
            We emailed a code to {codeSentTo}.{" "}
            <button type="button" className="underline min-h-[40px]" onClick={() => setCodeSentTo(null)}>Send a new one</button>
          </p>
        </div>
      )}
      {gates.requires_nda && (
        <div>
          <Label htmlFor="dr-name">Your full name</Label>
          <Input id="dr-name" autoComplete="name" value={name} onChange={e => setName(e.target.value)} placeholder="Name to sign the NDA" className="h-11" />
        </div>
      )}
      {gates.has_password && (
        <div>
          <Label htmlFor="dr-pw" className="flex items-center gap-1"><KeyRound className="h-3 w-3" /> Password</Label>
          <Input id="dr-pw" type="password" autoComplete="off" value={password} onChange={e => setPassword(e.target.value)} className="h-11" />
        </div>
      )}
      {gates.requires_nda && (
        <label className="flex items-start gap-2 text-xs text-muted-foreground bg-muted/40 rounded-lg p-3 cursor-pointer">
          <input type="checkbox" className="mt-0.5 h-4 w-4" checked={agreed} onChange={e => setAgreed(e.target.checked)} />
          <span><span className="font-semibold text-foreground">Non-disclosure agreement. </span>{gates.nda_text}</span>
        </label>
      )}
    </div>
  );
  const enterLabel = awaitingCode ? "Email me a code" : gates.requires_nda ? "Agree & enter" : "Enter data room";
  const privacy = (
    <p className="text-xs text-center text-muted-foreground leading-relaxed">
      The founder can see which pages you view and for how long{needsEmail || optionalEmail ? ", and your email if you give it" : ""}. Nobody else can.{" "}
      <a href={appUrl("/dataroom-privacy")} target="_blank" rel="noreferrer" className="underline">Privacy notice</a>
    </p>
  );

  // ── Rooms: a welcome cover first ──
  if (gates.cover) {
    return (
      <div className="min-h-screen bg-background">
        <div className="h-1.5 w-full" style={{ background: accent ?? "hsl(var(--primary))" }} />
        {previewEnter && <PreviewBanner />}
        <div className="relative">
          <div className="absolute inset-x-0 top-0 h-56 pointer-events-none"
            style={{ background: `linear-gradient(180deg, ${tint(accent, "1a") ?? "hsl(var(--primary) / 0.08)"} 0%, transparent 100%)` }} />
          <form onSubmit={submit} className="relative max-w-xl mx-auto px-5 pt-10 pb-12 space-y-8">
            <CoverHero cover={gates.cover} name={gates.startup_name} title={gates.title} logoUrl={gates.branding?.logo_url ?? null}
              accent={accent} investorName={gates.investor_name} />
            <div className="space-y-4 rounded-2xl border border-border/60 bg-card p-5">
              {fields}
              {formError && <p className="text-sm text-destructive">{formError}</p>}
              <Button type="submit" size="lg" className="w-full h-12 text-base font-bold" disabled={busy || (!previewEnter && !canSubmit)}
                style={accent ? { background: accent, color: "#fff" } : undefined}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : awaitingCode ? <Mail className="h-4 w-4 mr-2" /> : <FolderOpen className="h-4 w-4 mr-2" />}
                {enterLabel}
              </Button>
              {privacy}
            </div>
            <p className="text-xs text-center text-muted-foreground/70">Shared securely with VenturePrep</p>
          </form>
        </div>
      </div>
    );
  }

  return (
    <Centered accent={accent}>
      <Card className="w-full max-w-md p-8">
        <form onSubmit={submit} className="space-y-6">
          <div className="text-center space-y-2">
            {gates.branding?.logo_url ? (
              <img src={gates.branding.logo_url} alt="" className="h-12 max-w-[160px] object-contain mx-auto" />
            ) : (
              <div className="flex items-center justify-center h-14 w-14 rounded-full bg-primary/10 mx-auto">
                {gates.requires_nda ? <Shield className="h-7 w-7 text-primary" /> : <Lock className="h-7 w-7 text-primary" />}
              </div>
            )}
            <h1 className="text-xl font-black">{gates.title || gates.startup_name || "Data Room"}</h1>
            {gates.startup_name && gates.title !== gates.startup_name && <p className="text-sm font-medium">{gates.startup_name}</p>}
            <p className="text-sm text-muted-foreground">
              {gates.investor_name ? `Shared with ${gates.investor_name}. ` : ""}
              The founder asked for the following before you open it.
            </p>
          </div>
          {fields}
          {formError && <p className="text-sm text-destructive">{formError}</p>}
          <Button type="submit" className="w-full h-11" disabled={busy || !canSubmit} style={accent ? { background: accent } : undefined}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : awaitingCode ? <Mail className="h-4 w-4 mr-2" /> : <Lock className="h-4 w-4 mr-2" />}
            {awaitingCode ? "Email me a code" : gates.requires_nda ? "Agree & open" : "Open"}
          </Button>
          {privacy}
        </form>
      </Card>
    </Centered>
  );
}

function PreviewBanner() {
  return (
    <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 text-center text-sm">
      <span className="font-semibold">Preview.</span> This is what investors see. Nothing you do here is recorded or sent to you.
    </div>
  );
}

// ── Room ──────────────────────────────────────────────────────────────────────

type Tab = "docs" | "updates";

function RoomView({ token, viewerToken, room }: { token: string; viewerToken: string; room: Room }) {
  const who = useMemo(() => ({ token, vt: viewerToken }), [token, viewerToken]);
  const [tracker, setTracker] = useState<PageTracker | null>(null);
  useEffect(() => {
    const t = new PageTracker(who);
    setTracker(t);
    return () => t.destroy();
  }, [who]);

  const single = room.kind === "document" && room.files.length === 1;
  const [openId, setOpenId] = useState<string | null>(single ? room.files[0].id : null);
  const [jump, setJump] = useState<{ page: number; seq: number } | null>(null);
  const [page, setPage] = useState<number | null>(null);
  const [lite, setLite] = useState(prefersLite);
  const [qaOpen, setQaOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("docs");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [roundOpen, setRoundOpen] = useState(false);
  const [openFolders, setOpenFolders] = useState<Set<string>>(() => new Set());
  // What this investor already opened here (this device), and when they were last here.
  const [seenState, setSeenState] = useState<SeenState>(() => seen.load(token));
  const lastVisit = useRef(seenState.lastVisit);
  useEffect(() => {
    if (room.preview) return;
    seen.save(token, { files: seen.load(token).files, lastVisit: new Date().toISOString() });
  }, [token, room.preview]);

  const accent = validAccent(room.branding);
  const openFile = room.files.find((f) => f.id === openId) ?? null;
  const mark = [room.viewer.email || room.viewer.name, room.startup_name, "Confidential"].filter(Boolean).join(" · ");
  const folderOf = (f: RoomFile) => f.folder || "Other";
  const folders = room.folders?.length ? room.folders : [...new Set(room.files.map(folderOf))];
  const filesIn = (name: string) => room.files.filter((f) => folderOf(f) === name);
  // "Start here": what the founder starred, else the deck (first file of the Pitch folder).
  const starred = room.files.filter((f) => f.is_featured);
  const pitch = folders.find(isPitchFolder);
  const startHere = starred.length ? starred.slice(0, 3) : pitch ? filesIn(pitch).slice(0, 1) : [];
  const tractionFolder = folders.find(isTractionFolder);
  const bits = roundBits(room.round ?? null);
  const fileState = (f: RoomFile) => ({ status: seenStatus(f, seenState.files), isNew: isNewSince(f, lastVisit.current) });
  const toggleFolder = (name: string) => {
    setOpenFolders((cur) => {
      const next = new Set(cur);
      if (next.has(name)) next.delete(name);
      else {
        next.add(name);
        if (!room.preview) dataroom.event(who, "folder_open", null, name);
      }
      return next;
    });
  };

  const onJump = useCallback((fileId: string, p: number) => {
    if (!room.files.some((f) => f.id === fileId)) return;
    setTab("docs");
    setOpenId(fileId);
    setJump({ page: p, seq: Date.now() });
    if (window.matchMedia("(max-width: 639px)").matches) setQaOpen(false);
  }, [room.files]);

  // On phones the questions panel is a bottom sheet over the content: get it out of the way when moving around.
  const smallScreen = () => window.matchMedia("(max-width: 639px)").matches;
  const open = (f: RoomFile) => {
    setOpenId(f.id); setJump(null); setPage(null); if (smallScreen()) setQaOpen(false);
    if (!room.preview) {
      setSeenState((st) => {
        const next = { ...st, files: [...st.files.filter((x) => !x.startsWith(`${f.id}@`)), seenEntry(f)] };
        seen.save(token, { files: next.files, lastVisit: seen.load(token).lastVisit });
        return next;
      });
    }
  };
  const close = () => { setOpenId(null); setPage(null); if (smallScreen()) setQaOpen(false); };

  const qaContext: QaContext | null = openFile
    ? { file_id: openFile.id, page_no: openFile.preview === "pages" ? page : null, title: openFile.display_name || openFile.filename }
    : null;

  const readUpdates = useRef(false);
  useEffect(() => {
    if (tab === "updates" && !readUpdates.current) { readUpdates.current = true; dataroom.event(who, "update_read"); }
  }, [tab, who]);

  const header = (
    <div className="border-b border-border/60 bg-card/80 backdrop-blur sticky top-0 z-20">
      {accent && <div className="h-1 w-full" style={{ background: accent }} />}
      <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-3">
        {openFile && !single && (
          <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" onClick={close} aria-label="Back to documents"><ArrowLeft className="h-4 w-4" /></Button>
        )}
        {room.branding?.logo_url && <img src={room.branding.logo_url} alt="" className="h-8 max-w-[120px] object-contain shrink-0" />}
        <div className="min-w-0 flex-1">
          <h1 className="text-base font-black truncate">{openFile ? openFile.display_name || openFile.filename : room.title || room.startup_name || "Data Room"}</h1>
          <p className="text-xs text-muted-foreground truncate">
            {room.startup_name}{openFile ? ` · ${fileMeta(openFile)}` : ` · ${room.total_files} document${room.total_files !== 1 ? "s" : ""}`}
          </p>
        </div>
        {room.files.length >= 8 && room.files.some((f) => f.preview === "pages" || f.preview === "sheet") && <SearchBox who={who} onJump={onJump} />}
        {!openFile && room.updates.length > 0 && (
          <Button size="sm" variant={tab === "updates" ? "secondary" : "ghost"} className="h-9 gap-1" onClick={() => setTab((t) => (t === "updates" ? "docs" : "updates"))}>
            <Newspaper className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Updates</span>
            <span className="text-xs tabular-nums">{room.updates.length}</span>
          </Button>
        )}
        {!openFile && room.cover && (
          <Button size="sm" variant="ghost" className="h-9 gap-1" onClick={() => setAboutOpen(true)} title="The founder's welcome">
            <Info className="h-3.5 w-3.5" /> <span className="hidden sm:inline">About</span>
          </Button>
        )}
        {openFile?.preview === "pages" && (
          <Button size="sm" variant={lite ? "secondary" : "ghost"} className="h-8 gap-1 hidden sm:inline-flex" onClick={() => setLite((l) => !l)}
            title="Smaller images for slow or expensive data">
            <Feather className="h-3.5 w-3.5" /> {lite ? "Lite on" : "Lite"}
          </Button>
        )}
        {room.can_invite && (
          <Button size="sm" variant="ghost" className="h-8 gap-1" onClick={() => setInviteOpen(true)} title="Give a colleague their own link">
            <UsersRound className="h-3.5 w-3.5" /> <span className="hidden md:inline">Share with my team</span>
          </Button>
        )}
        {(room.enable_qa || room.allow_comments) && (
          <Button size="sm" variant={qaOpen ? "secondary" : "outline"} className="h-8 gap-1" onClick={() => setQaOpen((o) => !o)}>
            <MessageSquare className="h-3.5 w-3.5" /> <span className="hidden sm:inline">{room.enable_qa ? "Ask" : "Comment"}</span>
          </Button>
        )}
        {room.nda_accepted && (
          <Badge variant="outline" className="text-xs border-purple-500/40 text-purple-400 gap-1 hidden md:inline-flex">
            <CheckCircle2 className="h-2.5 w-2.5" /> NDA Signed
          </Badge>
        )}
      </div>
    </div>
  );

  const qa = (room.enable_qa || room.allow_comments) && qaOpen && (
    <aside className="w-full sm:w-[340px] shrink-0 border-l border-border/60 bg-card fixed sm:static inset-0 top-auto h-[70vh] sm:h-auto z-30 rounded-t-xl sm:rounded-none shadow-xl sm:shadow-none flex flex-col">
      <div className="flex items-center justify-between px-3 py-2 border-b border-border/50">
        <p className="text-sm font-semibold">{room.enable_qa ? "Questions" : "Comments for the founder"}</p>
        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setQaOpen(false)} aria-label="Close questions"><X className="h-4 w-4" /></Button>
      </div>
      <div className="flex-1 min-h-0"><QaPanel who={who} aiEnabled={room.enable_ai_qa} questions={room.enable_qa} comments={!!room.allow_comments} context={qaContext} onJump={onJump} /></div>
    </aside>
  );

  if (openFile) {
    return (
      <div className="h-screen flex flex-col bg-muted/30">
        {header}
        <div className="flex-1 min-h-0 flex">
          <div className="flex-1 min-w-0">
            {tracker && <FileView key={openFile.id} who={who} file={openFile} room={room} tracker={tracker} jump={jump} lite={lite} mark={mark} onPage={setPage} />}
          </div>
          {qa}
        </div>
        <TrackingNotice token={token} />
        {inviteOpen && <InviteDialog who={who} onClose={() => setInviteOpen(false)} />}
      </div>
    );
  }

  const fileCard = (f: RoomFile) => {
    const st = fileState(f);
    return <FileCard key={f.id} file={f} onOpen={() => open(f)} status={st.status} isNew={st.isNew} />;
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {room.preview && <PreviewBanner />}
      {header}
      <div className="flex-1 flex min-h-0">
        <div className="flex-1 min-w-0">
          <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
            {tab === "updates" ? (
              <div className="space-y-4">
                <Button variant="ghost" size="sm" className="h-10 gap-1 -ml-2" onClick={() => setTab("docs")}><ArrowLeft className="h-4 w-4" /> Documents</Button>
                <Updates updates={room.updates} />
              </div>
            ) : (
              <>
                {(startHere.length > 0 || bits.length > 0) && (
                  <section className="space-y-2" aria-label="Start here">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground flex items-center gap-1.5">
                      <Star className="h-3.5 w-3.5 text-yellow-500" /> Start here
                    </p>
                    {startHere.map((f) => {
                      const st = fileState(f);
                      return (
                        <button key={f.id} type="button" onClick={() => open(f)}
                          className="w-full text-left flex items-center gap-4 p-4 rounded-2xl border-2 bg-card hover:shadow-md transition-shadow min-h-[72px]"
                          style={{ borderColor: accent ?? "hsl(var(--primary) / 0.4)" }}>
                          <span className={cn("h-12 w-12 rounded-xl flex items-center justify-center shrink-0", accent ? "" : "bg-primary/10")}
                            style={tileStyle(accent)}>{fileIcon(f)}</span>
                          <span className="flex-1 min-w-0">
                            <span className="flex items-center gap-2">
                              <span className="font-bold truncate">{f.display_name || f.filename}</span>
                              <SeenMark status={st.status} isNew={st.isNew} />
                            </span>
                            <span className="block text-xs text-muted-foreground mt-0.5">{fileMeta(f)}{f.description ? ` · ${f.description}` : ""}</span>
                          </span>
                          <span className="text-sm font-semibold shrink-0 hidden sm:inline underline underline-offset-4 decoration-2" style={accent ? { textDecorationColor: accent } : undefined}>
                            {st.status === "opened" ? "Open again" : "Open"}
                          </span>
                        </button>
                      );
                    })}
                    {bits.length > 0 && (
                      <div className="rounded-2xl border border-border/60 bg-card">
                        <button type="button" onClick={() => setRoundOpen((o) => !o)} aria-expanded={roundOpen}
                          className="w-full flex items-center gap-2 px-4 py-3 min-h-[48px] text-left text-sm">
                          <Banknote className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span className="flex-1 min-w-0 truncate"><span className="font-semibold">{bits[0]}</span>{bits.length > 1 ? ` · ${bits.slice(1).join(" · ")}` : ""}</span>
                          <span className="text-xs text-muted-foreground shrink-0">{roundOpen ? "Hide" : "Round details"}</span>
                          <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform motion-reduce:transition-none", roundOpen && "rotate-180")} />
                        </button>
                        {roundOpen && room.round && <div className="px-3 pb-3"><RoundCardView round={room.round} accent={accent} /></div>}
                      </div>
                    )}
                  </section>
                )}

                <section className="space-y-2" aria-label="Folders">
                  {folders.length > 1 && (
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Folders · tap one to open it</p>
                  )}
                  {folders.map((name) => {
                    const inFolder = filesIn(name);
                    const withRevenue = !!room.verified && name === tractionFolder;
                    return (
                      <FolderRow key={name} name={name} files={inFolder} accent={accent} extra={withRevenue ? 1 : 0}
                        open={openFolders.has(name) || folders.length === 1} onToggle={() => toggleFolder(name)}
                        newCount={inFolder.filter((f) => isNewSince(f, lastVisit.current)).length}>
                        {withRevenue && room.verified && <VerifiedRevenueView v={room.verified} />}
                        {inFolder.map(fileCard)}
                      </FolderRow>
                    );
                  })}
                  {room.verified && !tractionFolder && <VerifiedRevenueView v={room.verified} />}
                  {room.files.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-16 text-center">
                      <FolderOpen className="h-10 w-10 text-muted-foreground/40 mb-3" />
                      <p className="text-muted-foreground">No documents here yet</p>
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
          <div className="border-t border-border/40 mt-12 py-4 text-center text-xs text-muted-foreground/60 space-y-1 px-4">
            <p>Shared securely with VenturePrep · All materials are confidential</p>
            <p>The founder can see which pages you view and for how long. <a href={appUrl("/dataroom-privacy")} target="_blank" rel="noreferrer" className="underline">Privacy notice</a></p>
          </div>
        </div>
        {qa}
      </div>
      {aboutOpen && room.cover && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center" onClick={() => setAboutOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="About this data room"
            className="w-full sm:max-w-xl max-h-[90vh] overflow-y-auto bg-background rounded-t-2xl sm:rounded-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-end -mb-2">
              <Button size="icon" variant="ghost" className="h-10 w-10" onClick={() => setAboutOpen(false)} aria-label="Close"><X className="h-4 w-4" /></Button>
            </div>
            <CoverHero cover={room.cover} name={room.startup_name} title={room.title} logoUrl={room.branding?.logo_url ?? null} accent={accent} />
            <Button className="w-full h-11" onClick={() => setAboutOpen(false)} style={accent ? { background: accent, color: "#fff" } : undefined}>Back to the documents</Button>
          </div>
        </div>
      )}
      {!room.preview && <TrackingNotice token={token} />}
      {inviteOpen && <InviteDialog who={who} onClose={() => setInviteOpen(false)} />}
    </div>
  );
}

function FileCard({ file, onOpen, status = null, isNew = false }: {
  file: RoomFile; onOpen: () => void; status?: "opened" | "updated" | null; isNew?: boolean;
}) {
  return (
    <button type="button" onClick={onOpen}
      className="w-full text-left flex items-start gap-3 p-3.5 min-h-[56px] rounded-xl border border-border/60 bg-background hover:border-primary/30 hover:bg-primary/[0.02] transition-colors group">
      <div className="mt-0.5 flex-shrink-0">{fileIcon(file)}</div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className="font-medium text-sm truncate">{file.display_name || file.filename}</p>
          {file.is_featured && <Star className="h-3 w-3 text-yellow-500 fill-yellow-500 flex-shrink-0" />}
          {file.version > 1 && <Badge variant="outline" className="text-xs px-1 py-0">v{file.version}</Badge>}
          <span className="ml-auto"><SeenMark status={status} isNew={isNew} /></span>
        </div>
        {file.description && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{file.description}</p>}
        <p className="text-xs text-muted-foreground/60 mt-1">
          {fileMeta(file)}{file.updated_at ? ` · updated ${new Date(file.updated_at).toLocaleDateString()}` : ""}
        </p>
        {file.preparing && <p className="text-xs text-amber-600 mt-1 flex items-center gap-1"><Hourglass className="h-3 w-3" /> The founder is still preparing this one. Check back shortly.</p>}
      </div>
      <Eye className="h-4 w-4 text-muted-foreground/40 group-hover:text-primary/60 transition-colors flex-shrink-0 mt-0.5" />
    </button>
  );
}

function Updates({ updates }: { updates: RoomUpdate[] }) {
  return (
    <div className="space-y-4 max-w-3xl">
      {updates.map((u) => (
        <Card key={u.id} className="p-5 space-y-3">
          <div>
            <p className="text-xs text-muted-foreground">{new Date(u.published_at).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}</p>
            <h3 className="text-lg font-bold">{u.title}</h3>
          </div>
          {u.kpis && u.kpis.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {u.kpis.map((k, i) => (
                <div key={i} className="rounded-lg bg-muted/50 p-2.5">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground truncate">{k.label}</p>
                  <p className="text-base font-bold tabular-nums">{k.value}</p>
                  {k.change && <p className="text-xs text-emerald-500">{k.change}</p>}
                </div>
              ))}
            </div>
          )}
          <p className="text-sm text-muted-foreground whitespace-pre-line">{u.body}</p>
        </Card>
      ))}
    </div>
  );
}

// ── Search across every page the link shows ──────────────────────────────────

function SearchBox({ who, onJump }: { who: { token: string; vt: string }; onJump: (f: string, p: number) => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setHits(null); return; }
    let cancelled = false;
    const t = window.setTimeout(() => {
      setBusy(true);
      dataroom.search(who, term)
        .then((r) => { if (!cancelled) setHits(r.results); })
        .catch(() => { if (!cancelled) setHits([]); })
        .finally(() => { if (!cancelled) setBusy(false); });
    }, 350);
    return () => { cancelled = true; window.clearTimeout(t); };
  }, [q, who]);

  return (
    <div className="relative hidden sm:block">
      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
      <Input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 200)}
        placeholder="Search documents" className="h-8 w-44 md:w-60 pl-8 text-xs" />
      {open && q.trim().length >= 2 && (
        <div className="absolute right-0 top-10 w-80 max-h-96 overflow-y-auto rounded-lg border border-border bg-popover shadow-lg z-40">
          {busy && !hits && <div className="p-3 flex justify-center"><Loader2 className="h-4 w-4 animate-spin" /></div>}
          {hits?.length === 0 && <p className="p-3 text-xs text-muted-foreground">Nothing found.</p>}
          {hits?.map((h, i) => (
            <button key={i} onMouseDown={(e) => e.preventDefault()} onClick={() => { onJump(h.file_id, h.page_no); setOpen(false); }}
              className="w-full text-left px-3 py-2 hover:bg-muted/60 border-b border-border/40 last:border-0">
              <p className="text-xs font-medium truncate">{h.title} <span className="text-muted-foreground font-normal">· p.{h.page_no}</span></p>
              <p className="text-xs text-muted-foreground line-clamp-2">{h.snippet}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── One document, shown the best way we can ──────────────────────────────────

function FileView({ who, file, room, tracker, jump, lite, mark, onPage }: {
  who: { token: string; vt: string }; file: RoomFile; room: Room; tracker: PageTracker;
  jump: { page: number; seq: number } | null; lite: boolean; mark: string; onPage: (n: number) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [embed, setEmbed] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const rich = file.preview === "pages" || file.preview === "sheet";

  useEffect(() => {
    setUrl(null); setEmbed(null); setText(null); setMsg(null);
    if (rich) return;
    if (!file.preview && file.preparing) {
      setMsg("The founder is still preparing this document for reading. Check back in a few minutes.");
      return;
    }
    if (!file.preview) {
      setMsg(room.allow_download
        ? "This file type can't be previewed in the browser yet. You can download it."
        : "This file type can't be previewed in the browser yet, and the founder hasn't allowed downloads. Ask the founder for a PDF version.");
      return;
    }
    tracker.setActive(file.id, file.version, 1);
    let cancelled = false;
    setLoading(true);
    dataroom.file(who.token, who.vt, file.id)
      .then(async ({ url: u, preview, embed_url }) => {
        if (cancelled) return;
        if (preview === "text") {
          const t = await fetch(u).then(r => r.text()).catch(() => null);
          if (!cancelled) setText(t ?? "Couldn't load this text file.");
        } else {
          setUrl(u);
          setEmbed(embed_url ?? null);
        }
      })
      .catch(e => { if (!cancelled) setMsg(e instanceof RoomError ? e.message : "Couldn't open this document."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; tracker.clearActive(); };
  }, [file, who, room.allow_download, rich, tracker]);

  const download = async () => {
    setDownloading(true);
    try {
      const { url: u } = await dataroom.file(who.token, who.vt, file.id, true);
      window.location.href = u;
    } catch (e) {
      setMsg(e instanceof RoomError ? e.message : "Download failed.");
    } finally {
      setDownloading(false);
    }
  };

  const videoPlayed = useRef(false);

  return (
    <div className="relative h-full flex flex-col">
      {room.allow_download && file.kind !== "link" && (
        <div className="absolute right-3 top-3 z-10">
          <Button size="sm" variant="outline" className="bg-background/90" onClick={download} disabled={downloading}>
            {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Download className="h-3.5 w-3.5 mr-1" />} Download
          </Button>
        </div>
      )}
      <div className="relative flex-1 min-h-0 overflow-hidden" onContextMenu={e => e.preventDefault()}>
        {file.preview === "pages" && <PageViewer who={who} file={file} tracker={tracker} jumpTo={jump} lite={lite} mark={mark} onPageChange={onPage} />}
        {file.preview === "sheet" && <SheetViewer who={who} file={file} tracker={tracker} mark={mark} />}

        {loading && <div className="absolute inset-0 flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>}
        {msg && !loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center px-6">
            <FileText className="h-10 w-10 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground max-w-sm">{msg}</p>
          </div>
        )}
        {url && file.preview === "pdf" && (
          <iframe title={file.display_name} src={`${url}#toolbar=${room.allow_download ? 1 : 0}&navpanes=0`} className="w-full h-full border-0" />
        )}
        {url && file.preview === "image" && (
          <div className="w-full h-full overflow-auto flex items-center justify-center p-4">
            <img src={url} alt={file.display_name} className="max-w-full max-h-full object-contain select-none" draggable={false} />
          </div>
        )}
        {url && file.preview === "video" && (
          <div className="w-full h-full flex items-center justify-center bg-black">
            <video src={url} controls playsInline preload="metadata" className="max-w-full max-h-full"
              controlsList={room.allow_download ? undefined : "nodownload"}
              onPlay={() => { if (!videoPlayed.current) { videoPlayed.current = true; dataroom.event(who, "video_play", file.id); } }} />
          </div>
        )}
        {url && file.preview === "link" && (embed ? (
          <iframe title={file.display_name} src={embed} className="w-full h-full border-0 bg-black"
            allow="autoplay; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        ) : (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-center px-6">
            <Link2 className="h-10 w-10 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground max-w-sm">{file.description || "The founder shared a link to an outside page."}</p>
            <Button asChild onClick={() => dataroom.event(who, "link_open", file.id)}>
              <a href={url} target="_blank" rel="noopener noreferrer nofollow"><ExternalLink className="h-4 w-4 mr-2" /> Open {fileMeta(file)}</a>
            </Button>
          </div>
        ))}
        {text !== null && (
          <pre className="w-full h-full overflow-auto p-6 text-sm whitespace-pre-wrap font-mono bg-card">{text}</pre>
        )}
        {(url || text !== null) && (file.preview === "pdf" || file.preview === "image" || file.preview === "text") && <Watermark mark={mark} dense />}
      </div>
    </div>
  );
}
