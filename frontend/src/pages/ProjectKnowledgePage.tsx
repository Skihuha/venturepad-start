import { useState, useEffect, useRef } from "react";
import {
  Building2, Target, TrendingUp, Globe, Users, Cpu, Save, Zap, Database,
  Search, CheckCircle2, FileText, Upload, Plus, Trash2, Loader2, Info,
  ShieldCheck, FileCode, FileSpreadsheet, X, ChevronRight, BrainCircuit,
  Sparkles, Share2, Eye, Lock, LinkIcon, Copy, ToggleLeft, ToggleRight,
  Clock, BarChart2, Download, FolderOpen, Star, AlertCircle, ExternalLink,
  RefreshCw, Shield
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useAuthStore } from "@/stores/auth-store";
import { cn } from "@/lib/utils";

// ── Types ─────────────────────────────────────────────────────────────────────

interface VaultFile {
  id: string;
  filename: string;
  display_name?: string;
  description?: string;
  file_type: string;
  file_size: number;
  category: string;
  section?: string;
  is_featured?: boolean;
  created_at: string;
}

interface DataRoomShare {
  id: string;
  token: string;
  label?: string;
  investor_name?: string;
  investor_email?: string;
  investor_firm?: string;
  requires_nda: boolean;
  require_email: boolean;
  allow_download: boolean;
  has_password: boolean;
  is_active: boolean;
  expires_at?: string;
  total_views: number;
  last_viewed_at?: string;
  created_at: string;
  visible_sections: string[];
  allowed_file_ids: string[];
}

interface ViewEvent {
  id: string;
  share_id: string;
  viewer_name?: string;
  viewer_email?: string;
  event: string;
  files_viewed: string[];
  duration_seconds?: number;
  created_at: string;
}

interface Intelligence {
  summary: string;
  findings: string[];
  confidence: number;
  auto_populated?: string[];
}

// ── Data room sections ────────────────────────────────────────────────────────

const SECTIONS = [
  { key: "overview",    label: "Company Overview",  icon: Building2,     color: "text-blue-500",   desc: "Pitch deck, executive summary, one-pager" },
  { key: "financials",  label: "Financials",         icon: BarChart2,     color: "text-green-500",  desc: "P&L, projections, cap table, burn rate" },
  { key: "legal",       label: "Legal",              icon: ShieldCheck,   color: "text-purple-500", desc: "Incorporation, IP, contracts, compliance" },
  { key: "team",        label: "Team",               icon: Users,         color: "text-orange-500", desc: "Bios, org chart, advisory board" },
  { key: "product",     label: "Product",            icon: Cpu,           color: "text-cyan-500",   desc: "Screenshots, demo, roadmap, architecture" },
  { key: "market",      label: "Market",             icon: Globe,         color: "text-indigo-500", desc: "TAM/SAM/SOM, competitive analysis" },
  { key: "traction",    label: "Traction",           icon: TrendingUp,    color: "text-rose-500",   desc: "Metrics, MRR, growth charts, testimonials" },
  { key: "other",       label: "Other",              icon: FolderOpen,    color: "text-gray-400",   desc: "Miscellaneous supporting documents" },
] as const;

type SectionKey = typeof SECTIONS[number]["key"];

// ── Helpers ───────────────────────────────────────────────────────────────────

function fileIcon(fileType: string) {
  if (fileType?.includes("pdf"))   return <FileText className="h-4 w-4 text-red-400" />;
  if (fileType?.includes("sheet") || fileType?.includes("excel") || fileType?.includes("xlsx"))
    return <FileSpreadsheet className="h-4 w-4 text-green-400" />;
  if (fileType?.includes("csv"))   return <FileSpreadsheet className="h-4 w-4 text-teal-400" />;
  if (fileType?.includes("image")) return <FileCode className="h-4 w-4 text-yellow-400" />;
  return <FileText className="h-4 w-4 text-muted-foreground" />;
}

function fmtBytes(b: number) {
  if (!b) return "—";
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1048576).toFixed(1)} MB`;
}

function fmtDate(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function completenessScore(files: VaultFile[]) {
  const sections = SECTIONS.map(s => s.key);
  const covered = sections.filter(s => files.some(f => f.section === s));
  return Math.round((covered.length / sections.length) * 100);
}

// ── Main Component ─────────────────────────────────────────────────────────────

export default function FounderVaultPage() {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { user } = useAuthStore();

  const [tab, setTab] = useState<"vault" | "dataroom" | "analytics">("vault");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [extracting, setExtracting] = useState<string | null>(null);
  const [files, setFiles] = useState<VaultFile[]>([]);
  const [shares, setShares] = useState<DataRoomShare[]>([]);
  const [viewEvents, setViewEvents] = useState<ViewEvent[]>([]);
  const [activeSection, setActiveSection] = useState<SectionKey | "all">("all");
  const [selectedFile, setSelectedFile] = useState<VaultFile | null>(null);
  const [intell, setIntell] = useState<Intelligence | null>(null);
  const [editFile, setEditFile] = useState<VaultFile | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [creatingShare, setCreatingShare] = useState(false);

  // Share form state
  const [shareForm, setShareForm] = useState({
    label: "", investor_name: "", investor_email: "", investor_firm: "",
    requires_nda: false, require_email: false, allow_download: false, password: "",
    visible_sections: [] as string[], allowed_file_ids: [] as string[], expires_at: "",
  });

  // Identity / DNA state
  const [profile, setProfile] = useState({ startup_name: "", sector: user?.sector || "", stage: user?.stage || "", full_name: user?.full_name || "", country: user?.country || "" });
  const [dna, setDna] = useState({ problem: "", solution: "", target_market: "", business_model: "", traction: "", revenue_monthly: null as number | null, team: "", fundraising_ask_usd: null as number | null, use_of_funds: "", geography: "", startup_name: "", sector: "" });
  const [savingIdentity, setSavingIdentity] = useState(false);

  useEffect(() => { loadAll(); }, []);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [filesRes, identityRes, pzRes] = await Promise.all([
        apiClient.get<VaultFile[]>("/vault/files").catch(() => [] as VaultFile[]),
        apiClient.get<any>("/vault/identity").catch(() => ({ profile: {}, dna: {}, voice: {} })),
        apiClient.get<any>("/personalization/profile").catch(() => null),
      ]);
      setFiles(filesRes);
      const pz = pzRes || {};
      setProfile({ startup_name: identityRes.profile?.startup_name || pz.startup_name || "", sector: identityRes.profile?.sector || pz.sector || user?.sector || "", stage: identityRes.profile?.stage || pz.stage || user?.stage || "", full_name: identityRes.profile?.full_name || user?.full_name || "", country: identityRes.profile?.country || pz.country || user?.country || "" });
      setDna(prev => ({ ...prev, ...(identityRes.dna || {}), geography: identityRes.dna?.geography || identityRes.profile?.country || pz.country || "", sector: identityRes.dna?.sector || identityRes.profile?.sector || pz.sector || "", startup_name: identityRes.dna?.startup_name || identityRes.profile?.startup_name || "" }));
    } catch {}
    finally { setLoading(false); }
  };

  const loadShares = async () => {
    const res = await apiClient.get<DataRoomShare[]>("/vault/dataroom/shares").catch(() => [] as DataRoomShare[]);
    setShares(res);
  };

  const loadAnalytics = async () => {
    const res = await apiClient.get<ViewEvent[]>("/vault/dataroom/analytics").catch(() => [] as ViewEvent[]);
    setViewEvents(res);
  };

  useEffect(() => {
    if (tab === "dataroom") loadShares();
    if (tab === "analytics") { loadShares(); loadAnalytics(); }
  }, [tab]);

  // ── File upload ──────────────────────────────────────────────────────────────

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("category", "general");
      const uploaded = await apiClient.upload<VaultFile>("/vault/upload", formData);
      setFiles(prev => [uploaded, ...prev]);
      toast({ title: "Uploaded", description: `${file.name} is in your vault.` });
      // Auto-set section to "other" if not set
      if (!uploaded.section || uploaded.section === "other") {
        setEditFile({ ...uploaded, section: "other" });
      }
    } catch (err) {
      toast({ variant: "destructive", title: "Upload Failed", description: (err as { detail?: string })?.detail });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDelete = async (fileId: string) => {
    if (!confirm("Delete this file?")) return;
    try {
      await apiClient.delete(`/vault/files/${fileId}`);
      setFiles(prev => prev.filter(f => f.id !== fileId));
      toast({ title: "Deleted" });
    } catch {
      toast({ variant: "destructive", title: "Delete failed", description: "Please try again." });
    }
  };

  const handleExtract = async (file: VaultFile) => {
    setExtracting(file.id);
    setIntell(null);
    setSelectedFile(file);
    try {
      const res = await apiClient.post<any>(`/vault/files/${file.id}/extract`);
      setIntell(res.intelligence);
      if (res.intelligence?.auto_populated?.length) {
        toast({ title: "DNA Updated", description: `Auto-populated: ${res.intelligence.auto_populated.join(", ")}` });
      }
    } catch {
      toast({ variant: "destructive", title: "Extraction Failed" });
    } finally {
      setExtracting(null);
    }
  };

  const handleSaveFileEdit = async () => {
    if (!editFile) return;
    try {
      await apiClient.patch(`/vault/files/${editFile.id}`, {
        display_name: editFile.display_name,
        description: editFile.description,
        section: editFile.section,
        is_featured: editFile.is_featured,
      });
      setFiles(prev => prev.map(f => f.id === editFile.id ? { ...f, ...editFile } : f));
      setEditFile(null);
      toast({ title: "File updated" });
    } catch {
      toast({ variant: "destructive", title: "Update failed", description: "Please try again." });
    }
  };

  const handleSaveIdentity = async () => {
    setSavingIdentity(true);
    try {
      await apiClient.post("/vault/identity", { dna, profile });
      toast({ title: "Vault synced", description: "Context updated across all agents." });
    } catch {
      toast({ variant: "destructive", title: "Sync failed" });
    } finally {
      setSavingIdentity(false);
    }
  };

  // ── Data room share management ───────────────────────────────────────────────

  const handleCreateShare = async () => {
    setCreatingShare(true);
    try {
      const payload: any = { ...shareForm };
      if (!payload.expires_at) delete payload.expires_at;
      if (!payload.password) delete payload.password;
      const share = await apiClient.post<DataRoomShare>("/vault/dataroom/shares", payload);
      setShares(prev => [share, ...prev]);
      setShowShareModal(false);
      setShareForm({ label: "", investor_name: "", investor_email: "", investor_firm: "", requires_nda: false, require_email: false, allow_download: false, password: "", visible_sections: [], allowed_file_ids: [], expires_at: "" });
      toast({ title: "Data room link created" });
    } catch (err) {
      toast({ variant: "destructive", title: "Failed to create link", description: (err as { detail?: string })?.detail });
    } finally {
      setCreatingShare(false);
    }
  };

  const handleToggleShare = async (share: DataRoomShare) => {
    try {
      await apiClient.patch(`/vault/dataroom/shares/${share.id}`, { is_active: !share.is_active });
      setShares(prev => prev.map(s => s.id === share.id ? { ...s, is_active: !s.is_active } : s));
    } catch {
      toast({
        variant: "destructive",
        title: share.is_active ? "Couldn't deactivate link" : "Couldn't reactivate link",
        description: "The link's status was not changed — please try again.",
      });
    }
  };

  const handleDeleteShare = async (shareId: string) => {
    if (!confirm("Delete this share link? Investors with this link will lose access.")) return;
    try {
      await apiClient.delete(`/vault/dataroom/shares/${shareId}`);
      setShares(prev => prev.filter(s => s.id !== shareId));
      toast({ title: "Share deleted" });
    } catch {
      toast({ variant: "destructive", title: "Delete failed", description: "The link is still active — please try again." });
    }
  };

  const copyLink = (token: string) => {
    const url = `${window.location.origin}/dataroom/${token}`;
    navigator.clipboard.writeText(url).then(() => toast({ title: "Link copied!" }));
  };

  // ── Derived ──────────────────────────────────────────────────────────────────

  const score = completenessScore(files);
  const filteredFiles = activeSection === "all" ? files : files.filter(f => (f.section || "other") === activeSection);

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="max-w-6xl mx-auto space-y-4 sm:space-y-6 p-2 sm:p-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black flex items-center gap-2">
            <Database className="h-5 w-5 sm:h-6 sm:w-6 text-primary shrink-0" />
            <span>Founder Vault & Data Room</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Organize your startup documents and share a curated investor data room.
          </p>
        </div>
        {/* Completeness pill */}
        <div className={cn("flex items-center gap-2 px-3 py-1.5 rounded-full text-xs sm:text-sm font-semibold border w-fit shrink-0", score >= 75 ? "border-green-500/30 text-green-500 bg-green-500/5" : score >= 40 ? "border-yellow-500/30 text-yellow-500 bg-yellow-500/5" : "border-red-500/30 text-red-500 bg-red-500/5")}>
          {score >= 75 ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          {score}% complete
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-border/60 overflow-x-auto mobile-scroll-x">
        {[
          { id: "vault",     label: "Vault & Documents", icon: Database },
          { id: "dataroom",  label: "Data Room Links",   icon: Share2 },
          { id: "analytics", label: "Investor Tracking", icon: Eye },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as any)}
            className={cn("flex items-center gap-1.5 px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0", tab === t.id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            <t.icon className="h-4 w-4" />
            {t.label}
          </button>
        ))}
      </div>

      {/* ── TAB: Vault & Documents ──────────────────────────────────────────── */}
      {tab === "vault" && (
        <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-4 sm:gap-6">
          {/* Section sidebar - chips on mobile, sidebar on desktop */}
          <div className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible pb-2 lg:pb-0 mobile-scroll-x shrink-0">
            <button
              onClick={() => setActiveSection("all")}
              className={cn("whitespace-nowrap shrink-0 lg:w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors", activeSection === "all" ? "bg-primary/10 text-primary" : "hover:bg-muted/60 text-muted-foreground")}
            >
              <FolderOpen className="h-4 w-4 shrink-0" />
              All Documents
              <span className="ml-1.5 lg:ml-auto text-xs opacity-60">{files.length}</span>
            </button>
            {SECTIONS.map(s => {
              const count = files.filter(f => (f.section || "other") === s.key).length;
              return (
                <button
                  key={s.key}
                  onClick={() => setActiveSection(s.key)}
                  className={cn("whitespace-nowrap shrink-0 lg:w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors", activeSection === s.key ? "bg-primary/10 text-primary" : "hover:bg-muted/60 text-muted-foreground")}
                >
                  <s.icon className={cn("h-4 w-4 shrink-0", s.color)} />
                  {s.label}
                  {count > 0 && <span className="ml-1.5 lg:ml-auto text-xs opacity-60">{count}</span>}
                </button>
              );
            })}

            {/* Completeness breakdown */}
            <div className="hidden lg:block mt-4 pt-4 border-t border-border/40 space-y-2">
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold px-3">Coverage</p>
              {SECTIONS.map(s => {
                const has = files.some(f => (f.section || "other") === s.key);
                return (
                  <div key={s.key} className="flex items-center gap-2 px-3 text-xs text-muted-foreground">
                    {has ? <CheckCircle2 className="h-3 w-3 text-green-500 flex-shrink-0" /> : <div className="h-3 w-3 rounded-full border border-muted-foreground/40 flex-shrink-0" />}
                    <span className={has ? "text-foreground/70" : ""}>{s.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Main file area */}
          <div className="space-y-4">
            {/* Upload + section header */}
            <div className="flex items-center justify-between">
              <div>
                {activeSection !== "all" && (
                  <div>
                    <p className="font-semibold">{SECTIONS.find(s => s.key === activeSection)?.label}</p>
                    <p className="text-xs text-muted-foreground">{SECTIONS.find(s => s.key === activeSection)?.desc}</p>
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                <input ref={fileInputRef} type="file" className="hidden" accept=".pdf,.pptx,.ppt,.docx,.doc,.odt,.odp,.xlsx,.xls,.ods,.csv,.txt,.md,.png,.jpg,.jpeg,.webp,.gif,.mp4,.webm,.mov" onChange={handleFileUpload} />
                <Button size="sm" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Upload className="h-4 w-4 mr-1" />}
                  Upload File
                </Button>
              </div>
            </div>

            {/* File list */}
            {loading ? (
              <div className="flex items-center justify-center py-16 text-muted-foreground">
                <Loader2 className="h-6 w-6 animate-spin mr-2" /> Loading vault…
              </div>
            ) : filteredFiles.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center border-2 border-dashed border-border/50 rounded-xl">
                <FolderOpen className="h-10 w-10 text-muted-foreground/40 mb-3" />
                <p className="font-medium text-muted-foreground">No documents here yet</p>
                <p className="text-xs text-muted-foreground/60 mt-1">Upload a file to get started</p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredFiles.map(file => (
                  <div key={file.id} className={cn("flex items-start gap-3 p-3 rounded-xl border transition-colors group hover:border-primary/20 hover:bg-primary/[0.02]", file.is_featured ? "border-yellow-500/30 bg-yellow-500/[0.03]" : "border-border/60")}>
                    <div className="mt-0.5 flex-shrink-0">{fileIcon(file.file_type)}</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-sm truncate">{file.display_name || file.filename}</p>
                        {file.is_featured && <Star className="h-3 w-3 text-yellow-500 fill-yellow-500 flex-shrink-0" />}
                        {file.section && file.section !== "other" && (
                          <Badge variant="outline" className="text-[10px] py-0 px-1.5 flex-shrink-0">
                            {SECTIONS.find(s => s.key === file.section)?.label || file.section}
                          </Badge>
                        )}
                      </div>
                      {file.description && <p className="text-xs text-muted-foreground mt-0.5 truncate">{file.description}</p>}
                      <p className="text-[10px] text-muted-foreground/50 mt-0.5">{fmtBytes(file.file_size)} · {fmtDate(file.created_at)}</p>
                    </div>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditFile({ ...file })}>
                        <FileCode className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => handleExtract(file)} disabled={extracting === file.id}>
                        {extracting === file.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BrainCircuit className="h-3.5 w-3.5 text-primary" />}
                      </Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => handleDelete(file.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── TAB: Data Room Links ──────────────────────────────────────────────── */}
      {tab === "dataroom" && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold">Shareable Investor Links</p>
              <p className="text-xs text-muted-foreground">Create unique links for each investor or firm. Track who viewed what.</p>
            </div>
            <Button size="sm" onClick={() => setShowShareModal(true)}>
              <Plus className="h-4 w-4 mr-1" /> New Link
            </Button>
          </div>

          {shares.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 border-2 border-dashed border-border/50 rounded-xl text-center">
              <Share2 className="h-10 w-10 text-muted-foreground/40 mb-3" />
              <p className="font-medium text-muted-foreground">No data room links yet</p>
              <p className="text-xs text-muted-foreground/60 mt-1">Create a link to share your vault with an investor</p>
              <Button size="sm" className="mt-4" onClick={() => setShowShareModal(true)}>Create First Link</Button>
            </div>
          ) : (
            <div className="space-y-3">
              {shares.map(share => (
                <Card key={share.id} className={cn("p-4", !share.is_active && "opacity-50")}>
                  <div className="flex items-start gap-3">
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-sm">{share.label || share.investor_name || "Unnamed Link"}</p>
                        {share.investor_firm && <span className="text-xs text-muted-foreground">· {share.investor_firm}</span>}
                        <Badge variant={share.is_active ? "default" : "secondary"} className="text-[10px] py-0">
                          {share.is_active ? "Active" : "Inactive"}
                        </Badge>
                        {share.requires_nda && (
                          <Badge variant="outline" className="text-[10px] py-0 border-purple-500/40 text-purple-400">
                            <Lock className="h-2.5 w-2.5 mr-1" /> NDA
                          </Badge>
                        )}
                        {share.require_email && <Badge variant="outline" className="text-[10px] py-0">Email asked</Badge>}
                        {share.has_password && <Badge variant="outline" className="text-[10px] py-0">Password</Badge>}
                        <Badge variant="outline" className="text-[10px] py-0">{share.allow_download ? "Downloads on" : "View only"}</Badge>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1"><Eye className="h-3 w-3" /> {share.total_views} view{share.total_views !== 1 ? "s" : ""}</span>
                        {share.last_viewed_at && <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> Last viewed {fmtDate(share.last_viewed_at)}</span>}
                        <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> Created {fmtDate(share.created_at)}</span>
                        {share.expires_at && <span className="flex items-center gap-1"><AlertCircle className="h-3 w-3 text-yellow-500" /> Expires {fmtDate(share.expires_at)}</span>}
                      </div>
                      <div className="flex items-center gap-1 mt-1">
                        <code className="text-[10px] bg-muted px-2 py-0.5 rounded font-mono truncate max-w-xs">
                          {window.location.origin}/dataroom/{share.token}
                        </code>
                        <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => copyLink(share.token)}>
                          <Copy className="h-3 w-3" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-6 w-6" asChild>
                          <a href={`/dataroom/${share.token}`} target="_blank" rel="noreferrer">
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </Button>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => handleToggleShare(share)} title={share.is_active ? "Deactivate" : "Activate"}>
                        {share.is_active ? <ToggleRight className="h-4 w-4 text-primary" /> : <ToggleLeft className="h-4 w-4 text-muted-foreground" />}
                      </Button>
                      <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => handleDeleteShare(share.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── TAB: Investor Tracking ───────────────────────────────────────────── */}
      {tab === "analytics" && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold">Investor Activity</p>
              <p className="text-xs text-muted-foreground">See who opened your data room and what they looked at.</p>
            </div>
            <Button size="sm" variant="outline" onClick={() => { loadShares(); loadAnalytics(); }}>
              <RefreshCw className="h-3.5 w-3.5 mr-1" /> Refresh
            </Button>
          </div>

          {/* Per-share summary */}
          {shares.filter(s => s.total_views > 0).length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {shares.filter(s => s.total_views > 0).map(share => (
                <Card key={share.id} className="p-4">
                  <p className="font-semibold text-sm">{share.label || share.investor_name || "Unnamed"}</p>
                  {share.investor_firm && <p className="text-xs text-muted-foreground">{share.investor_firm}</p>}
                  <div className="mt-2 flex items-center gap-3 text-sm">
                    <span className="flex items-center gap-1 font-semibold text-primary"><Eye className="h-3.5 w-3.5" />{share.total_views}</span>
                    <span className="text-xs text-muted-foreground">Last: {fmtDate(share.last_viewed_at)}</span>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {/* View event log */}
          {viewEvents.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 border-2 border-dashed border-border/50 rounded-xl text-center">
              <Eye className="h-10 w-10 text-muted-foreground/40 mb-3" />
              <p className="font-medium text-muted-foreground">No investor views yet</p>
              <p className="text-xs text-muted-foreground/60 mt-1">Share a data room link to start tracking engagement</p>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Event Log</p>
              {viewEvents.map(ev => (
                <div key={ev.id} className="flex items-center gap-3 p-3 rounded-lg border border-border/50 text-sm">
                  <div className={cn("h-2 w-2 rounded-full flex-shrink-0", ev.event === "room_open" ? "bg-blue-500" : ev.event === "nda_accept" ? "bg-purple-500" : ev.event === "download" ? "bg-green-500" : "bg-muted-foreground/40")} />
                  <div className="flex-1 min-w-0">
                    <span className="font-medium">{ev.viewer_name || "Anonymous"}</span>
                    {ev.viewer_email && <span className="text-muted-foreground text-xs ml-1">({ev.viewer_email})</span>}
                    <span className="text-muted-foreground ml-2 text-xs capitalize">{ev.event.replace("_", " ")}</span>
                    {ev.files_viewed?.length > 0 && <span className="text-muted-foreground text-xs ml-1">· {ev.files_viewed.length} file(s)</span>}
                  </div>
                  <span className="text-xs text-muted-foreground flex-shrink-0">{fmtDate(ev.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Edit File Dialog ──────────────────────────────────────────────────── */}
      <Dialog open={!!editFile} onOpenChange={open => !open && setEditFile(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Document</DialogTitle>
            <DialogDescription>Set section, display name, and description for investor view.</DialogDescription>
          </DialogHeader>
          {editFile && (
            <div className="space-y-4 pt-2">
              <div>
                <Label>Display Name</Label>
                <Input value={editFile.display_name || ""} onChange={e => setEditFile(f => f ? { ...f, display_name: e.target.value } : f)} placeholder={editFile.filename} />
              </div>
              <div>
                <Label>Section</Label>
                <select
                  value={editFile.section || "other"}
                  onChange={e => setEditFile(f => f ? { ...f, section: e.target.value } : f)}
                  className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  {SECTIONS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </div>
              <div>
                <Label>Description <span className="text-muted-foreground text-xs">(optional)</span></Label>
                <Textarea value={editFile.description || ""} onChange={e => setEditFile(f => f ? { ...f, description: e.target.value } : f)} placeholder="Brief note about this document..." rows={2} />
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="featured" checked={!!editFile.is_featured} onChange={e => setEditFile(f => f ? { ...f, is_featured: e.target.checked } : f)} />
                <Label htmlFor="featured" className="cursor-pointer">Pin to top of data room</Label>
              </div>
              <div className="flex gap-2 pt-2">
                <Button className="flex-1" onClick={handleSaveFileEdit}>Save</Button>
                <Button variant="outline" onClick={() => setEditFile(null)}>Cancel</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Intelligence Dialog ───────────────────────────────────────────────── */}
      <Dialog open={!!selectedFile && !!intell} onOpenChange={open => { if (!open) { setSelectedFile(null); setIntell(null); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><BrainCircuit className="h-5 w-5 text-primary" /> AI Extraction</DialogTitle>
            <DialogDescription>{selectedFile?.display_name || selectedFile?.filename}</DialogDescription>
          </DialogHeader>
          {intell && (
            <div className="space-y-4 pt-1">
              <p className="text-sm">{intell.summary}</p>
              {intell.findings?.length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-2">Key Findings</p>
                  <ul className="space-y-1.5">
                    {intell.findings.map((f, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm">
                        <CheckCircle2 className="h-3.5 w-3.5 text-green-500 mt-0.5 flex-shrink-0" />
                        {f}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {intell.auto_populated?.length ? (
                <div className="p-3 bg-primary/5 rounded-lg">
                  <p className="text-xs text-primary font-medium">Auto-populated DNA fields: {intell.auto_populated.join(", ")}</p>
                </div>
              ) : null}
              <div className="text-right">
                <Badge variant="outline" className="text-xs">Confidence: {Math.round((intell.confidence || 0) * 100)}%</Badge>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Create Share Modal ────────────────────────────────────────────────── */}
      <Dialog open={showShareModal} onOpenChange={setShowShareModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Share2 className="h-5 w-5 text-primary" /> Create Data Room Link</DialogTitle>
            <DialogDescription>Generate a unique link for an investor or firm.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Investor Name</Label>
                <Input value={shareForm.investor_name} onChange={e => setShareForm(f => ({ ...f, investor_name: e.target.value }))} placeholder="e.g. Sarah Okonkwo" />
              </div>
              <div>
                <Label>Firm</Label>
                <Input value={shareForm.investor_firm} onChange={e => setShareForm(f => ({ ...f, investor_firm: e.target.value }))} placeholder="e.g. Novastar VC" />
              </div>
            </div>
            <div>
              <Label>Email <span className="text-muted-foreground text-xs">(optional)</span></Label>
              <Input type="email" value={shareForm.investor_email} onChange={e => setShareForm(f => ({ ...f, investor_email: e.target.value }))} placeholder="investor@firm.com" />
            </div>
            <div>
              <Label>Link Label <span className="text-muted-foreground text-xs">(internal note)</span></Label>
              <Input value={shareForm.label} onChange={e => setShareForm(f => ({ ...f, label: e.target.value }))} placeholder="e.g. Sent to Novastar VC — June 2026" />
            </div>
            <div>
              <Label>Visible Sections <span className="text-muted-foreground text-xs">(leave empty for all)</span></Label>
              <div className="grid grid-cols-2 gap-1.5 mt-1.5">
                {SECTIONS.map(s => (
                  <label key={s.key} className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={shareForm.visible_sections.includes(s.key)}
                      onChange={e => setShareForm(f => ({ ...f, visible_sections: e.target.checked ? [...f.visible_sections, s.key] : f.visible_sections.filter(x => x !== s.key) }))}
                    />
                    {s.label}
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-2.5 rounded-lg border border-border/60 p-3">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">What investors see first</p>
              <label className="flex items-start gap-2 text-sm cursor-pointer">
                <input type="checkbox" className="mt-1" checked={shareForm.require_email} onChange={e => setShareForm(f => ({ ...f, require_email: e.target.checked }))} />
                <span>Ask for their email
                  <span className="block text-xs text-muted-foreground">Off: anyone with the link opens it straight away. Some investors prefer not to leave an email.</span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm cursor-pointer">
                <input type="checkbox" className="mt-1" checked={shareForm.requires_nda} onChange={e => setShareForm(f => ({ ...f, requires_nda: e.target.checked }))} />
                <span className="flex items-center gap-1"><Lock className="h-3 w-3" /> Require an NDA
                  <span className="text-xs text-muted-foreground">(each viewer signs with their name)</span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm cursor-pointer">
                <input type="checkbox" className="mt-1" checked={shareForm.allow_download} onChange={e => setShareForm(f => ({ ...f, allow_download: e.target.checked }))} />
                <span>Allow downloads
                  <span className="block text-xs text-muted-foreground">Off: documents open in the browser only.</span>
                </span>
              </label>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <Label className="text-xs text-muted-foreground">Password (optional)</Label>
                  <Input type="text" autoComplete="off" value={shareForm.password} onChange={e => setShareForm(f => ({ ...f, password: e.target.value }))} placeholder="At least 4 characters" className="h-8 text-sm" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Expires (optional)</Label>
                  <Input type="date" value={shareForm.expires_at} onChange={e => setShareForm(f => ({ ...f, expires_at: e.target.value }))} className="h-8 text-sm" />
                </div>
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <Button className="flex-1" onClick={handleCreateShare} disabled={creatingShare || (shareForm.password.length > 0 && shareForm.password.length < 4)}>
                {creatingShare ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <LinkIcon className="h-4 w-4 mr-2" />}
                Generate Link
              </Button>
              <Button variant="outline" onClick={() => setShowShareModal(false)}>Cancel</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Startup Identity / DNA (always at bottom of vault tab) ──────────── */}
      {tab === "vault" && (
        <Card className="mt-4">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <BrainCircuit className="h-5 w-5 text-primary" />
              Startup Identity
              <Badge variant="outline" className="text-[10px] ml-auto">Used by all agents</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><Label>Startup Name</Label><Input value={profile.startup_name} onChange={e => setProfile(p => ({ ...p, startup_name: e.target.value }))} /></div>
              <div><Label>Stage</Label><Input value={profile.stage} onChange={e => setProfile(p => ({ ...p, stage: e.target.value }))} placeholder="Pre-seed, Seed, Series A…" /></div>
              <div><Label>Sector</Label><Input value={profile.sector} onChange={e => setProfile(p => ({ ...p, sector: e.target.value }))} /></div>
              <div><Label>Country</Label><Input value={profile.country} onChange={e => setProfile(p => ({ ...p, country: e.target.value }))} /></div>
            </div>
            <div><Label>Problem</Label><Textarea value={dna.problem} onChange={e => setDna(d => ({ ...d, problem: e.target.value }))} rows={2} /></div>
            <div><Label>Solution</Label><Textarea value={dna.solution} onChange={e => setDna(d => ({ ...d, solution: e.target.value }))} rows={2} /></div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><Label>Target Market</Label><Textarea value={dna.target_market} onChange={e => setDna(d => ({ ...d, target_market: e.target.value }))} rows={2} /></div>
              <div><Label>Business Model</Label><Textarea value={dna.business_model} onChange={e => setDna(d => ({ ...d, business_model: e.target.value }))} rows={2} /></div>
              <div><Label>Traction</Label><Textarea value={dna.traction} onChange={e => setDna(d => ({ ...d, traction: e.target.value }))} rows={2} /></div>
              <div><Label>Team</Label><Textarea value={dna.team} onChange={e => setDna(d => ({ ...d, team: e.target.value }))} rows={2} /></div>
              <div><Label>Monthly Revenue (USD)</Label><Input type="number" value={dna.revenue_monthly ?? ""} onChange={e => setDna(d => ({ ...d, revenue_monthly: e.target.value ? Number(e.target.value) : null }))} placeholder="0" /></div>
              <div><Label>Fundraising Ask (USD)</Label><Input type="number" value={dna.fundraising_ask_usd ?? ""} onChange={e => setDna(d => ({ ...d, fundraising_ask_usd: e.target.value ? Number(e.target.value) : null }))} placeholder="0" /></div>
            </div>
            <div><Label>Use of Funds</Label><Textarea value={dna.use_of_funds} onChange={e => setDna(d => ({ ...d, use_of_funds: e.target.value }))} rows={2} /></div>
            <div className="flex justify-end">
              <Button onClick={handleSaveIdentity} disabled={savingIdentity}>
                {savingIdentity ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
                Sync to All Agents
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
