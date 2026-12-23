import { LoadError } from "@/components/layout/LoadError";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Database, FolderLock, Home, Loader2, MessageSquare, Save, Share2, Files, Fingerprint } from "@/components/icons";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAuthStore } from "@/stores/auth-store";
import { cn } from "@/lib/utils";
import { listDocs, listQuestions, listRooms, listShares, needsRedraw, redrawOutdated, type Room, type Share, type VaultDoc } from "@/lib/vault-api";
import { RENDER_ENGINE } from "@/lib/vault-processing";
import { ShareHome } from "@/components/vault/ShareHome";
import { DocumentsPanel } from "@/components/vault/DocumentsPanel";
import { DocWorkspace, type DocTab } from "@/components/vault/DocWorkspace";
import { RoomsPanel } from "@/components/vault/RoomsPanel";
import { LinksPanel } from "@/components/vault/LinksPanel";
import { QuestionsPanel } from "@/components/vault/QuestionsPanel";
import { ShareDialog, type ShareTarget } from "@/components/vault/ShareDialog";

// ── Founder Vault: share a deck or a data room, then see what investors did ──

type Tab = "home" | "documents" | "rooms" | "activity" | "questions" | "identity";
const TABS: { id: Tab; label: string; icon: typeof Home }[] = [
  { id: "home", label: "Share", icon: Home },
  { id: "documents", label: "Documents", icon: Files },
  { id: "rooms", label: "Data rooms", icon: FolderLock },
  { id: "activity", label: "Links & activity", icon: Share2 },
  { id: "questions", label: "Questions", icon: MessageSquare },
  { id: "identity", label: "Startup identity", icon: Fingerprint },
];

export default function FounderVaultPage() {
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some((t) => t.id === params.get("tab")) ? params.get("tab") : "home") as Tab;
  const linkParam = params.get("link");
  // On phones, Questions lives inside "Links & activity" as a second view (one less tab to scroll to).
  const isMobile = useIsMobile();
  const tabs = isMobile ? TABS.filter((t) => t.id !== "questions") : TABS;
  const activeTab: Tab = isMobile && tab === "questions" ? "activity" : tab;
  useEffect(() => {
    document.getElementById(`vault-tab-${activeTab}`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeTab]);
  const roomParam = params.get("room");

  const [loading, setLoading] = useState(true);
  const [docs, setDocs] = useState<VaultDoc[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [shares, setShares] = useState<Share[]>([]);
  const [openQuestions, setOpenQuestions] = useState(0);
  const [startupName, setStartupName] = useState("");
  const [workspace, setWorkspace] = useState<{ id: string; tab: DocTab } | null>(null);
  const [shareDlg, setShareDlg] = useState<{ target: ShareTarget | null; share?: Share | null } | null>(null);

  const go = useCallback((t: Tab, extra: Record<string, string> = {}) => setParams({ tab: t, ...extra }, { replace: false }), [setParams]);

  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setFailed(false);
    Promise.all([listDocs(), listRooms(), listShares()])
      .then(([d, r, s]) => { if (!cancelled) { setDocs(d); setRooms(r); setShares(s); } })
      .catch(() => { if (!cancelled) setFailed(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    listQuestions()
      .then((q) => { if (!cancelled) setOpenQuestions(q.filter((x) => (x.status === "open" || x.status === "ai_draft")).length); }).catch(() => {});
    apiClient.get<{ profile?: { startup_name?: string } }>("/vault/identity").then((r) => { if (!cancelled) setStartupName(r?.profile?.startup_name || ""); }).catch(() => {});
    return () => { cancelled = true; };
  }, [attempt]);

  // Pages drawn by the old renderer (it painted some gradients pink) are redrawn as soon as the
  // founder opens Founder Vault, whichever tab: one document at a time, still shared meanwhile.
  const [redraw, setRedraw] = useState<{ total: number; done: number; failed: number } | null>(null);
  const redrawStarted = useRef(false);
  useEffect(() => {
    if (loading || redrawStarted.current) return;
    const todo = docs.filter(needsRedraw);
    if (!todo.length) return;
    redrawStarted.current = true;
    setRedraw({ total: todo.length, done: 0, failed: 0 });
    void redrawOutdated(todo, (id, ok) => {
      setRedraw((r) => r && { ...r, done: r.done + 1, failed: r.failed + (ok ? 0 : 1) });
      if (ok) setDocs((l) => l.map((x) => (x.id === id ? { ...x, render_engine: RENDER_ENGINE } : x)));
    });
  }, [loading, docs]);

  const onSavedShare = (s: Share) => setShares((l) => (l.some((x) => x.id === s.id) ? l.map((x) => (x.id === s.id ? s : x)) : [s, ...l]));
  const shareDoc = (d: VaultDoc) => setShareDlg({ target: { file_id: d.id } });
  const workspaceDoc = workspace ? docs.find((d) => d.id === workspace.id) ?? null : null;

  return (
    <div className="max-w-6xl mx-auto space-y-4 sm:space-y-6 p-2 sm:p-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black flex items-center gap-2">
            <Database className="h-5 w-5 sm:h-6 sm:w-6 text-primary shrink-0" /> Founder Vault
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">Share your deck or data room with investors, and see what they actually read.</p>
        </div>
      </div>

      {redraw && (redraw.done < redraw.total || redraw.failed > 0) && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm space-y-2" role="status">
          {redraw.done < redraw.total ? (
            <>
              <p className="flex items-center gap-2 font-medium"><Loader2 className="h-4 w-4 animate-spin shrink-0" />
                Sharpening how your documents look to investors: {redraw.done} of {redraw.total} done. Keep this tab open.</p>
              <div className="h-1.5 rounded-full bg-muted overflow-hidden"><div className="h-full bg-amber-500 transition-all" style={{ width: `${Math.round((redraw.done / redraw.total) * 100)}%` }} /></div>
              <p className="text-xs text-muted-foreground">Some PDFs showed colour gradients wrongly (pink) to investors. Your links keep working while each one is redrawn.</p>
            </>
          ) : (
            <p className="text-xs">{redraw.failed} document{redraw.failed === 1 ? "" : "s"} couldn't be redrawn here. We'll try again next time you open Founder Vault.</p>
          )}
        </div>
      )}

      <div className="flex gap-1 border-b border-border/60 overflow-x-auto mobile-scroll-x">
        {tabs.map((t) => (
          <button aria-pressed={activeTab === t.id} key={t.id} id={`vault-tab-${t.id}`} onClick={() => go(t.id)}
            className={cn("flex items-center gap-1.5 px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0",
              activeTab === t.id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
            <t.icon className="h-4 w-4" /> {t.label}
            {(t.id === "questions" || (isMobile && t.id === "activity")) && openQuestions > 0 && <Badge className="h-4 px-1 text-xs ml-0.5">{openQuestions}</Badge>}
          </button>
        ))}
      </div>

      {loading && tab !== "identity" ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin mr-2" /> Loading your vault…</div>
      ) : failed && tab !== "identity" ? (
        <LoadError what="your vault" onRetry={() => setAttempt((n) => n + 1)} />
      ) : (
        <>
          {tab === "home" && (
            <ShareHome docs={docs} setDocs={setDocs} rooms={rooms} shares={shares} openQuestions={openQuestions}
              onShareDoc={shareDoc} onGoRooms={() => go("rooms")} onOpenLink={(id) => go("activity", { link: id })} onGoQuestions={() => go("questions")} />
          )}
          {tab === "documents" && (
            <DocumentsPanel docs={docs} loading={false} setDocs={setDocs} onShare={shareDoc} onOpen={(d, t) => setWorkspace({ id: d.id, tab: t })} />
          )}
          {tab === "rooms" && (
            <RoomsPanel rooms={rooms} setRooms={setRooms} docs={docs} setDocs={setDocs}
              onShare={(r) => setShareDlg({ target: { room_id: r.id } })}
              openRoomId={roomParam} setOpenRoomId={(id) => go("rooms", id ? { room: id } : {})} />
          )}
          {isMobile && activeTab === "activity" && !linkParam && (
            <div className="flex rounded-lg border border-border/60 p-0.5 text-xs font-medium">
              {([["activity", "Links"], ["questions", "Questions"]] as const).map(([id, label]) => (
                <button aria-pressed={tab === id} key={id} onClick={() => go(id)}
                  className={cn("flex-1 rounded-md py-1.5 flex items-center justify-center gap-1", tab === id ? "bg-primary/10 text-primary" : "text-muted-foreground")}>
                  {label}{id === "questions" && openQuestions > 0 && <Badge className="h-4 px-1 text-xs">{openQuestions}</Badge>}
                </button>
              ))}
            </div>
          )}
          {tab === "activity" && (
            <LinksPanel shares={shares} setShares={setShares} docs={docs} rooms={rooms}
              selectedId={linkParam} setSelectedId={(id) => go("activity", id ? { link: id } : {})}
              onEdit={(s) => setShareDlg({ target: null, share: s })} onNew={() => go("home")} />
          )}
          {tab === "questions" && <QuestionsPanel shares={shares} docs={docs} focusShareId={linkParam} onCount={setOpenQuestions} />}
        </>
      )}
      {tab === "identity" && <IdentityPanel />}

      <DocWorkspace doc={workspaceDoc} initialTab={workspace?.tab} onClose={() => setWorkspace(null)}
        onChanged={(d) => setDocs((l) => l.map((x) => (x.id === d.id ? d : x)))} />
      <ShareDialog open={!!shareDlg} onClose={() => setShareDlg(null)} target={shareDlg?.target ?? null} share={shareDlg?.share}
        docs={docs} rooms={rooms} startupName={startupName} onSaved={onSavedShare} />
    </div>
  );
}

// ── Startup identity: the context every agent reads ──────────────────────────

type Dna = {
  problem: string; solution: string; target_market: string; business_model: string; traction: string;
  revenue_monthly: number | null; team: string; fundraising_ask_usd: number | null; use_of_funds: string;
  geography: string; startup_name: string; sector: string;
};

function IdentityPanel() {
  const { toast } = useToast();
  const { user } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState({ startup_name: "", sector: user?.sector || "", stage: user?.stage || "", full_name: user?.full_name || "", country: user?.country || "" });
  const [dna, setDna] = useState<Dna>({ problem: "", solution: "", target_market: "", business_model: "", traction: "", revenue_monthly: null, team: "", fundraising_ask_usd: null, use_of_funds: "", geography: "", startup_name: "", sector: "" });

  useEffect(() => {
    type Identity = { profile?: Record<string, string>; dna?: Partial<Dna> };
    type Pz = { startup_name?: string; sector?: string; stage?: string; country?: string } | null;
    Promise.all([
      apiClient.get<Identity>("/vault/identity").catch(() => ({ profile: {}, dna: {} }) as Identity),
      apiClient.get<Pz>("/personalization/profile").catch(() => null),
    ]).then(([id, pzRes]) => {
      const pz = pzRes || {};
      const p = id.profile || {};
      setProfile({ startup_name: p.startup_name || pz.startup_name || "", sector: p.sector || pz.sector || user?.sector || "", stage: p.stage || pz.stage || user?.stage || "", full_name: p.full_name || user?.full_name || "", country: p.country || pz.country || user?.country || "" });
      setDna((prev) => ({ ...prev, ...(id.dna || {}), geography: id.dna?.geography || p.country || pz.country || "", sector: id.dna?.sector || p.sector || pz.sector || "", startup_name: id.dna?.startup_name || p.startup_name || "" }));
    }).finally(() => setLoading(false));
  }, [user]);

  const save = async () => {
    setSaving(true);
    try { await apiClient.post("/vault/identity", { dna, profile }); toast({ title: "Saved", description: "MyGee now uses this in every tool." }); }
    catch { toast({ variant: "destructive", title: "Couldn't save" }); }
    finally { setSaving(false); }
  };

  if (loading) return <div className="flex items-center justify-center py-20 text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  const text = (k: keyof Dna, label: string) => (
    <div><Label htmlFor="project-knowledge-field">{label}</Label><Textarea id="project-knowledge-field" value={(dna[k] as string) ?? ""} onChange={(e) => setDna((d) => ({ ...d, [k]: e.target.value }))} rows={2} /></div>
  );
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Fingerprint className="h-5 w-5 text-primary" /> Startup Identity
          <Badge variant="outline" className="text-xs ml-auto">Used by all agents</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">Fill this in once (or use "Read into my Startup Identity" on a document) and every coach, simulation and review uses it.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label htmlFor="project-knowledge-startup-name">Startup Name</Label><Input id="project-knowledge-startup-name" value={profile.startup_name} onChange={(e) => setProfile((p) => ({ ...p, startup_name: e.target.value }))} /></div>
          <div><Label htmlFor="project-knowledge-stage">Stage</Label><Input id="project-knowledge-stage" value={profile.stage} onChange={(e) => setProfile((p) => ({ ...p, stage: e.target.value }))} placeholder="Pre-seed, Seed, Series A…" /></div>
          <div><Label htmlFor="project-knowledge-sector">Sector</Label><Input id="project-knowledge-sector" value={profile.sector} onChange={(e) => setProfile((p) => ({ ...p, sector: e.target.value }))} /></div>
          <div><Label htmlFor="project-knowledge-country">Country</Label><Input id="project-knowledge-country" value={profile.country} onChange={(e) => setProfile((p) => ({ ...p, country: e.target.value }))} /></div>
        </div>
        {text("problem", "Problem")}
        {text("solution", "Solution")}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {text("target_market", "Target Market")}
          {text("business_model", "Business Model")}
          {text("traction", "Traction")}
          {text("team", "Team")}
          <div><Label htmlFor="project-knowledge-monthly-revenue">Monthly Revenue (USD)</Label><Input id="project-knowledge-monthly-revenue" type="number" value={dna.revenue_monthly ?? ""} onChange={(e) => setDna((d) => ({ ...d, revenue_monthly: e.target.value ? Number(e.target.value) : null }))} placeholder="0" /></div>
          <div><Label htmlFor="project-knowledge-fundraising-ask">Fundraising Ask (USD)</Label><Input id="project-knowledge-fundraising-ask" type="number" value={dna.fundraising_ask_usd ?? ""} onChange={(e) => setDna((d) => ({ ...d, fundraising_ask_usd: e.target.value ? Number(e.target.value) : null }))} placeholder="0" /></div>
        </div>
        {text("use_of_funds", "Use of Funds")}
        <div className="flex justify-end">
          <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}Sync to All Agents</Button>
        </div>
      </CardContent>
    </Card>
  );
}
