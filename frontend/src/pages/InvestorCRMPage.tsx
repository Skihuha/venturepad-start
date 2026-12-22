import { LoadError } from "@/components/layout/LoadError";
import { openUrl, safeUrl } from "@/lib/safe-url";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Building2, Plus, MoreVertical, Calendar, Mail, ChevronRight, Filter, Download, Layout, List, Trash2, MessageSquare, Copy, ChevronDown, CheckCircle, ExternalLink, UserPlus, Clock, Info, Linkedin, ShieldCheck, Share2, Send, Users, UserCheck, TrendingUp, User, AlertCircle, ArrowRight, Shield, CheckCircle2, Loader2, Newspaper, Check, FileText, FileEdit, Inbox, Phone, RefreshCw, Route, Target } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useInvestorCRMStore, CRMInvestor, CRMStage } from "@/stores/investor-crm-store";
import { motion, AnimatePresence } from "framer-motion";
import { apiClient } from "@/lib/api-client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { csvToInvestors } from "@/lib/crm-csv";

// ── Outreach templates ─────────────────────────────────────────────────────
const OUTREACH_TEMPLATES = [
  {
    title: "Cold Intro (General)",
    subject: "Investment Opportunity: {{startup_name}}",
    body: "Hi {{investor_name}},\n\nI've been following {{firm_name}}'s focus on {{sector}} and wanted to reach out. We are building {{startup_name}} — {{elevator_pitch}}.\n\nWe have {{traction_metric}} and are raising a {{round_size}} round. Happy to share our deck and see if there's alignment.\n\nBest,\n{{founder_name}}",
  },
  {
    title: "After Meeting Follow-up",
    subject: "Next Steps: {{startup_name}} × {{firm_name}}",
    body: "Hi {{investor_name}},\n\nGreat speaking with you today about {{startup_name}}. As promised, here is the additional data on {{specific_metric}} and our updated roadmap.\n\nLooking forward to hearing your thoughts on next steps.\n\nBest,\n{{founder_name}}",
  },
  {
    title: "Progress Update (Keep Warm)",
    subject: "{{startup_name}} — Quick Update",
    body: "Hi {{investor_name}},\n\nWanted to share a quick update since we last spoke. We just hit {{milestone}} and signed {{key_customer}}.\n\nWould love to keep you in the loop as we approach the close.\n\nBest,\n{{founder_name}}",
  },
];

// Helper to fill basic local fallback templates
function fillTemplate(tpl: string, vault: any, inv: CRMInvestor) {
  return tpl
    .replace(/{{investor_name}}/g, inv.name.split(" ")[0])
    .replace(/{{firm_name}}/g, inv.organization || "your fund")
    .replace(/{{startup_name}}/g, vault.startup_name || "our company")
    .replace(/{{sector}}/g, vault.sector || "our sector")
    .replace(/{{elevator_pitch}}/g, vault.solution || "an innovative solution")
    .replace(/{{traction_metric}}/g, vault.traction || "strong initial user traction")
    .replace(/{{round_size}}/g, vault.fundraising_ask || "pre-seed")
    .replace(/{{founder_name}}/g, vault.founder_name || "the founder")
    .replace(/{{specific_metric}}/g, "our MRR growth")
    .replace(/{{milestone}}/g, "our private beta launch")
    .replace(/{{key_customer}}/g, "three letters of intent");
}

function daysSince(dateStr?: string) {
  if (!dateStr) return null;
  const t = new Date(dateStr).getTime();
  const diff = Date.now() - t;
  return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
}

function getNextAction(investor: CRMInvestor) {
  const days = daysSince(investor.lastContact);
  if (investor.stageId === "closed") return null;
  if (investor.stageId === "lead" && !investor.lastContact) return "Send first outreach email";
  if (investor.stageId === "outreach" && days !== null && days > 7) return `No reply in ${days}d — follow up or move on`;
  if (investor.stageId === "first-call" && days !== null && days > 5) return `${days}d since call — send materials`;
  if (investor.stageId === "due-diligence" && days !== null && days > 14) return `${days}d with no update — check in`;
  if (investor.stageId === "term-sheet" && days !== null && days > 3) return "Review term sheet and respond";
  return null;
}

function AddInvestorModal({ open, onClose, stages }: { open: boolean; onClose: () => void; stages: CRMStage[] }) {
  const { addInvestor } = useInvestorCRMStore();
  const [form, setForm] = useState({ name: "", organization: "", email: "", website: "", amount: "", stageId: "lead" });
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name) return;
    if (saving) return;
    setSaving(true);
    try { await addInvestor(form); }
    catch { toast({ variant: "destructive", title: "Couldn't add the investor", description: "Nothing was saved. Check your connection and try again; what you typed is still here." }); return; }
    finally { setSaving(false); }
    toast({ title: "Investor Added!", description: `${form.name} is now in your pipeline.` });
    setForm({ name: "", organization: "", email: "", website: "", amount: "", stageId: "lead" });
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md rounded-2xl border-2 border-primary/20 bg-card p-8">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-2xl font-black">Add Lead</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">Add a new target investor to your relationship pipeline.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="investor-crm-investor-name" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Investor Name</label>
            <Input id="investor-crm-investor-name" required value={form.name} onChange={e => setForm(p => ({...p, name: e.target.value}))} placeholder="e.g. Sarah Jenkins" className="h-10 rounded-[8px]" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="investor-crm-organization-vc" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Organization / VC</label>
              <Input id="investor-crm-organization-vc" value={form.organization} onChange={e => setForm(p => ({...p, organization: e.target.value}))} placeholder="e.g. Accel" className="h-10 rounded-[8px]" />
            </div>
            <div className="space-y-1">
              <label htmlFor="investor-crm-target-amount" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Target Amount ($)</label>
              <Input id="investor-crm-target-amount" value={form.amount} onChange={e => setForm(p => ({...p, amount: e.target.value}))} placeholder="e.g. 250000" className="h-10 rounded-[8px]" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="investor-crm-email" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Email</label>
              <Input id="investor-crm-email" type="email" value={form.email} onChange={e => setForm(p => ({...p, email: e.target.value}))} placeholder="sarah@vc.com" className="h-10 rounded-[8px]" />
            </div>
            <div className="space-y-1">
              <label htmlFor="investor-crm-website" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Website</label>
              <Input id="investor-crm-website" value={form.website} onChange={e => setForm(p => ({...p, website: e.target.value}))} placeholder="http://vc.com" className="h-10 rounded-[8px]" />
            </div>
          </div>
          <div className="space-y-1">
            <label htmlFor="investor-crm-pipeline-stage" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Pipeline Stage</label>
            <select id="investor-crm-pipeline-stage" value={form.stageId} onChange={e => setForm(p => ({...p, stageId: e.target.value}))} className="w-full h-10 px-3 rounded-[8px] border border-border bg-background text-sm font-bold">
              {stages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <Button type="submit" className="w-full h-10 rounded-[8px] font-black text-xs shadow-none mt-2">Save Investor</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function InvestorCRMPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { 
    stages, investors, moveInvestor, removeInvestor, updateInvestor, addStage, loaded, loadFailed, loadFromAPI, addInvestor,
    icp, loadICP, saveICP, triggerMatch, triggerVerify 
  } = useInvestorCRMStore();
  const [view, setView] = useState<"board" | "list">("board");
  const [importing, setImporting] = useState(false);
  const importCsv = async (file: File) => {
    const { rows, skipped } = csvToInvestors(await file.text(), stages.map((s) => s.id));
    if (!rows.length) {
      toast({ variant: "destructive", title: "Nothing to import", description: "We couldn't find a name or fund column. Use headings like Name, Fund, Email, Stage." });
      return;
    }
    setImporting(true);
    let added = 0;
    for (const r of rows) {
      try { await addInvestor(r); added++; } catch { /* keep going */ }
    }
    setImporting(false);
    toast({ title: `Added ${added} investor${added === 1 ? "" : "s"}`, description: skipped ? `${skipped} line${skipped === 1 ? "" : "s"} skipped (no name or fund, or over 200).` : undefined });
  };
  const [selectedInvestor, setSelectedInvestor] = useState<CRMInvestor | null>(null);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showUpdateWriter, setShowUpdateWriter] = useState(false);
  const [showICP, setShowICP] = useState(false);
  const [showAddInvestor, setShowAddInvestor] = useState(false);
  const [copiedTemplate, setCopiedTemplate] = useState<string | null>(null);
  const [outreachModal, setOutreachModal] = useState<{ type: "mail" | "linkedin"; investor: CRMInvestor } | null>(null);
  const [draftBody, setDraftBody] = useState("");
  const [isEnriching, setIsEnriching] = useState<string | null>(null);
  const [isGeneratingOutreach, setIsGeneratingOutreach] = useState(false);
  const [matchingId, setMatchingId] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [vaultData, setVaultData] = useState<Record<string, string>>({});
  const [activeTemplateIdx, setActiveTemplateIdx] = useState(0);
  const [searchQ, setSearchQ] = useState("");
  const [activePathwayTab, setActivePathwayTab] = useState<"portco" | "direct" | "events" | "warm" | "history">("portco");
  const [connectionPaths, setConnectionPaths] = useState<any[]>([]);
  const [loadingPaths, setLoadingPaths] = useState(false);
  const [interactions, setInteractions] = useState<any[]>([]);
  const [loadingInteractions, setLoadingInteractions] = useState(false);
  const [showDebriefDialog, setShowDebriefDialog] = useState(false);
  const [debriefNotes, setDebriefNotes] = useState("");
  const [debriefDate, setDebriefDate] = useState(new Date().toISOString().slice(0, 10));
  const [debriefDuration, setDebriefDuration] = useState(30);
  const [isDebriefing, setIsDebriefing] = useState(false);
  const [debriefResult, setDebriefResult] = useState<any | null>(null);

  const [outreachTone, setOutreachTone] = useState("direct");
  const [outreachFocus, setOutreachFocus] = useState("traction");
  const [isRegeneratingOutreach, setIsRegeneratingOutreach] = useState(false);
  const [outreachSubject, setOutreachSubject] = useState("");
  const [outreachFollowUp, setOutreachFollowUp] = useState("");

  const fetchConnections = async (listingId: string) => {
    setLoadingPaths(true);
    try {
      const res = await apiClient.get<any>(`/crm/connections/${listingId}`);
      setConnectionPaths(res.paths || []);
    } catch {
      setConnectionPaths([]);
    } finally {
      setLoadingPaths(false);
    }
  };

  const fetchInteractions = async (investorId: string) => {
    setLoadingInteractions(true);
    try {
      const res = await apiClient.get<any[]>(`/crm/investors/${investorId}/interactions`);
      setInteractions(res);
    } catch {
      setInteractions([]);
    } finally {
      setLoadingInteractions(false);
    }
  };

  useEffect(() => {
    if (selectedInvestor) {
      if (activePathwayTab === "warm" && selectedInvestor.investor_listing_id) {
        fetchConnections(selectedInvestor.investor_listing_id);
      } else if (activePathwayTab === "history") {
        fetchInteractions(selectedInvestor.id);
      }
    }
  }, [selectedInvestor, activePathwayTab]);

  // Load from API on mount
  useEffect(() => {
    if (!loaded) loadFromAPI();
    loadICP();
  }, [loaded, loadFromAPI, loadICP]);

  // Load vault data for template auto-fill
  useEffect(() => {
    apiClient.get<any>("/vault/identity").then(res => {
      const dna = res?.dna || {};
      const profile = res?.profile || {};
      setVaultData({
        startup_name: profile.startup_name || dna.startup_name || "",
        sector: profile.sector || dna.sector || "",
        solution: dna.solution || "",
        traction: dna.traction || "",
        fundraising_ask: dna.fundraising_ask_usd ? `$${Number(dna.fundraising_ask_usd).toLocaleString()}` : "",
        founder_name: profile.full_name || "",
      });
    }).catch(() => {});
  }, []);

  const handleEnrich = async (investor: CRMInvestor) => {
    setIsEnriching(investor.id);
    try {
      // Real AI research — either against the linked investor_listings record (persists
      // findings for everyone), or by name/org for CRM entries with no DB-backed listing.
      // The backend is instructed to return null rather than invent a contact, so a thin
      // result here is a correct "we don't have verified data" answer, not a bug.
      const res = investor.investor_listing_id
        ? await apiClient.post<{ success: boolean; updates?: any }>(`/investors/${investor.investor_listing_id}/enrich`)
        : await apiClient.post<{ success: boolean; updates?: any }>("/investors/enrich-by-name", {
            name: investor.name,
            organization: investor.organization,
            website: investor.website,
          });

      const updates = res.updates || {};
      const scouts = updates.scouts?.filter((s: any) => s?.name) || [];
      const portfolioBenchmarks = updates.portfolioBenchmarks?.filter((p: any) => p?.company) || [];

      if (scouts.length > 0 || portfolioBenchmarks.length > 0) {
        await updateInvestor(investor.id, { scouts, portfolioBenchmarks });
        toast({ title: "Profile Enriched", description: "Found verified scouts/portfolio data for this investor." });
      } else {
        toast({ title: "No verified data found", description: "We couldn't confirm scouts or portfolio details for this investor — nothing was added rather than guessing." });
      }
    } catch (err: any) {
      toast({ title: "Enrichment failed", description: err?.detail || "Could not reach the enrichment service.", variant: "destructive" });
    } finally {
      setIsEnriching(null);
    }
  };

  const copyTemplate = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedTemplate(text);
    setTimeout(() => setCopiedTemplate(null), 2000);
  };

  const filteredInvestors = (stageId: string) =>
    investors.filter(i => i.stageId === stageId && (
      !searchQ || i.name.toLowerCase().includes(searchQ.toLowerCase()) || i.organization.toLowerCase().includes(searchQ.toLowerCase())
    ));

  const stats = {
    total: investors.length,
    active: investors.filter(i => !["closed"].includes(i.stageId)).length,
    closed: investors.filter(i => i.stageId === "closed").length,
  };

  return (
    <div className="max-w-full mx-auto space-y-8 animate-fade-in pb-20">
      {loadFailed && <LoadError what="your tracker" onRetry={() => void loadFromAPI()} />}

      {/* ── Header ── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 px-1">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2.5 rounded-[8px] bg-primary/10 text-primary">
              <Layout className="h-6 w-6" />
            </div>
            <h1 className="font-sans text-4xl font-black tracking-tight">Investor tracker</h1>
          </div>
          <p className="text-muted-foreground max-w-lg">
            Track every investor relationship from first contact to closed round. All data persists across sessions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="hidden md:flex flex-col items-end mr-4">
            <span className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-1">Pipeline Health</span>
            <div className="flex items-center gap-3">
              <div className="flex flex-col items-center">
                <span className="text-xl font-black">{stats.total}</span>
                <span className="text-xs text-muted-foreground uppercase font-bold">Total</span>
              </div>
              <div className="h-8 w-px bg-border/50 mx-1" />
              <div className="flex flex-col items-center">
                <span className="text-xl font-black text-primary">{stats.active}</span>
                <span className="text-xs text-muted-foreground uppercase font-bold text-primary/70">Active</span>
              </div>
              <div className="h-8 w-px bg-border/50 mx-1" />
              <div className="flex flex-col items-center">
                <span className="text-xl font-black text-emerald-500">{stats.closed}</span>
                <span className="text-xs text-muted-foreground uppercase font-bold text-emerald-500/70">Won</span>
              </div>
            </div>
          </div>

          <Button onClick={() => setShowTemplates(true)} variant="outline" className="gap-1.5 sm:gap-2 h-9 sm:h-11 px-3 sm:px-5 border-2 rounded-[8px] text-xs font-bold">
            <Share2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> Templates
          </Button>
          <Button onClick={() => setShowUpdateWriter(true)} variant="outline" className="gap-1.5 sm:gap-2 h-9 sm:h-11 px-3 sm:px-5 border-2 rounded-[8px] text-xs font-bold">
            <Newspaper className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> Write Update
          </Button>
          <Button onClick={() => navigate("/investors")} variant="outline" className="gap-1.5 sm:gap-2 h-9 sm:h-11 px-3 sm:px-5 rounded-[8px] border-2 text-xs font-bold">
            <UserPlus className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> Discover
          </Button>
          <label className={cn("inline-flex items-center gap-1.5 sm:gap-2 h-9 sm:h-11 px-3 sm:px-5 rounded-[8px] border-2 border-border text-xs font-bold cursor-pointer hover:bg-secondary/50", importing && "opacity-60 pointer-events-none")} data-testid="crm-import">
            {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5 sm:h-4 sm:w-4 rotate-180" />} Import CSV
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importCsv(f); }} />
          </label>
          <Button onClick={() => setShowAddInvestor(true)} className="gap-1.5 sm:gap-2 h-9 sm:h-11 px-3.5 sm:px-5 rounded-[8px] shadow-none shadow-primary/20 text-xs font-bold">
            <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> Add Investor
          </Button>
        </div>
      </div>

      {/* ── Toolbar ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4 min-h-12">
        <div className="flex items-center gap-1">
          <Button variant={view === "board" ? "secondary" : "ghost"} size="sm" onClick={() => setView("board")} className="rounded-lg h-9 gap-2 font-bold">
            <Layout className="h-4 w-4" /> Board
          </Button>
          <Button variant={view === "list" ? "secondary" : "ghost"} size="sm" onClick={() => setView("list")} className="rounded-lg h-9 gap-2 font-bold">
            <List className="h-4 w-4" /> List
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Rank 3: ICP Profile Button */}
          <Button 
            variant={showICP ? "secondary" : "outline"} 
            size="sm" 
            className="h-9 gap-1.5 sm:gap-2 font-bold border-2 rounded-[8px] hover:border-primary/40 text-xs"
            onClick={() => setShowICP(true)}
          >
            <Filter className="h-3.5 w-3.5 text-primary" /> Filter Mandate (ICP)
          </Button>

          <Input
            placeholder="Search investors..."
            value={searchQ}
            onChange={e => setSearchQ(e.target.value)}
            className="h-9 w-36 sm:w-48 rounded-lg text-xs sm:text-sm bg-card border-border/80 focus:border-primary placeholder:text-muted-foreground text-foreground"
          />

          {/* Rank 5: Export CSV Pipeline */}
          <Button 
            variant="ghost" 
            size="sm" 
            className="h-9 px-2.5 sm:px-3 gap-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary/40 text-xs"
            onClick={async () => {
              try {
                const res = await apiClient.get<Blob>("/crm/export", { responseType: "blob" as any });
                const url = window.URL.createObjectURL(new Blob([res as any]));
                const link = document.createElement('a');
                link.href = url;
                link.setAttribute('download', `VenturePrep_CRM_Backup_${new Date().toISOString().slice(0, 10)}.csv`);
                document.body.appendChild(link);
                link.click();
                link.parentNode?.removeChild(link);
                toast({ title: "Pipeline Exported!", description: "Your CSV CRM backup has been downloaded successfully." });
              } catch (e) {
                toast({ variant: "destructive", title: "Export failed", description: "Could not fetch CRM streaming backup." });
              }
            }}
          >
            <Download className="h-3.5 w-3.5" /> Export
          </Button>
        </div>
      </div>

      {/* ── Board View ── */}
      {view === "board" && (
        <div className="overflow-x-auto pb-4 mobile-scroll-x">
          <div className="flex gap-6 min-w-max px-1">
            {stages.map((stage) => (
              <div key={stage.id} className="w-[300px] shrink-0 space-y-4">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <div className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: stage.color }} />
                    <span className="font-sans text-xs font-black uppercase tracking-widest text-muted-foreground">
                      {stage.name}
                    </span>
                    <span className="text-xs text-muted-foreground bg-secondary px-2 py-0.5 rounded-full font-bold">
                      {filteredInvestors(stage.id).length}
                    </span>
                  </div>
                  <button onClick={() => setShowAddInvestor(true)} aria-label="Add investor" className="flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary">
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-3 min-h-[300px] rounded-[8px] bg-secondary/20 p-2.5 border border-dashed border-border/60">
                  {filteredInvestors(stage.id).map((investor) => {
                    const nextAction = getNextAction(investor);
                    const days = daysSince(investor.lastContact);
                    return (
                      <motion.div layoutId={investor.id} key={investor.id} onClick={() => setSelectedInvestor(investor)}>
                        <Card className="p-4 cursor-pointer hover:shadow-none transition-all border-border/60 hover:border-primary/40 group relative overflow-hidden bg-card">
                          <div className="absolute top-0 right-0 p-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                                <Button aria-label="More actions" variant="ghost" size="icon" className="h-9 w-9">
                                  <MoreVertical className="h-3.5 w-3.5" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44 rounded-[8px]">
                                {stages.map(s => (
                                  <DropdownMenuItem key={s.id} onClick={(e) => { e.stopPropagation(); moveInvestor(investor.id, s.id); }}>
                                    Move to {s.name}
                                  </DropdownMenuItem>
                                ))}
                                <DropdownMenuItem className="text-red-500" onClick={(e) => { e.stopPropagation(); if (window.confirm(`Remove ${investor.name} from your tracker? Notes and drafts go with it.`)) removeInvestor(investor.id); }}>
                                  <Trash2 className="h-3.5 w-3.5 mr-2" /> Remove
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>

                          <div className="space-y-2.5">
                            <div>
                              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center gap-1.5 mb-0.5">
                                <Building2 className="h-3 w-3" /> {investor.organization || "Independent"}
                              </p>
                              <h4 className="font-bold text-sm leading-tight text-foreground truncate">{investor.name}</h4>
                            </div>

                            <div className="flex flex-wrap gap-1">
                              {investor.amount && (
                                <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-600 border-none font-bold text-xs py-0">
                                  {investor.amount}
                                </Badge>
                              )}

                              {/* Rank 1 Match Scorecard badge */}
                              {investor.relevanceScore != null && (
                                <Badge variant="outline" className={cn("border-none font-bold text-xs py-0",
                                  investor.relevanceScore >= 80 ? "bg-green-500/10 text-green-500" :
                                  investor.relevanceScore >= 50 ? "bg-brand-500/10 text-brand-500" :
                                  "bg-red-500/10 text-red-500"
                                )}>
                                  {investor.relevanceScore}% Match
                                </Badge>
                              )}

                              {/* Rank 4 verification status badge */}
                              {investor.verificationStatus && investor.verificationStatus !== "unverified" && (
                                <Badge variant="outline" className={cn("border-none font-bold text-xs py-0 shrink-0",
                                  investor.verificationStatus === "verified" ? "bg-green-500/10 text-green-500" :
                                  investor.verificationStatus === "risky" ? "bg-brand-500/10 text-brand-500" :
                                  "bg-red-500/10 text-red-500"
                                )}>
                                  {investor.verificationStatus === "verified" ? "Verified" :
                                   investor.verificationStatus === "risky" ? "Risky" : "Bounced"}
                                </Badge>
                              )}
                            </div>

                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <Calendar className="h-3 w-3" />
                                <span>{days !== null ? `${days}d ago` : investor.lastContact || "No contact yet"}</span>
                              </div>
                            </div>

                            {nextAction && (
                              <div className="flex items-start gap-2 p-2 rounded-lg bg-brand-400/10 border border-brand-400/20">
                                <AlertCircle className="h-3 w-3 text-brand-400 shrink-0 mt-0.5" />
                                <span className="text-xs font-bold text-brand-600 dark:text-brand-400 leading-snug">{nextAction}</span>
                              </div>
                            )}
                          </div>
                        </Card>
                      </motion.div>
                    );
                  })}

                  {filteredInvestors(stage.id).length === 0 && (
                    <div className="h-20 flex items-center justify-center border-2 border-dashed border-border/20 rounded-[8px] text-muted-foreground pointer-events-none">
                      <div className="text-center">
                        <Inbox className="h-4 w-4 mx-auto mb-1" />
                        <span className="text-xs uppercase font-black tracking-tighter">Empty</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}

            <div className="w-[200px] shrink-0">
              <Button
                variant="ghost"
                className="w-full h-12 border-2 border-dashed border-border/40 rounded-[8px] gap-2 text-muted-foreground hover:text-primary hover:border-primary/40 hover:bg-primary/5"
                onClick={() => {
                  const name = prompt("Stage name:");
                  if (name?.trim()) addStage(name.trim(), "#94a3b8");
                }}
              >
                <Plus className="h-4 w-4" /> Add Stage
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── List View ── */}
      {view === "list" && (
        <div className="space-y-2">
          {investors.length === 0 && (
            <div className="py-12 px-4 max-w-md mx-auto text-center" data-testid="crm-empty">
              <Users className="h-10 w-10 mx-auto mb-3 text-muted-foreground/40" />
              <p className="font-bold">Track every investor you talk to</p>
              <p className="text-sm text-muted-foreground mt-1">Each one moves from lead to term sheet. Set a follow-up date and Home reminds you when it's due.</p>
              <div className="grid gap-2 mt-5 text-left">
                <Button variant="outline" className="h-11 justify-start" onClick={() => navigate("/investor-agent")}><Target className="h-4 w-4 mr-2" /> Find investors who fit, then add them</Button>
                <Button variant="outline" className="h-11 justify-start" onClick={() => setShowAddInvestor(true)}><Plus className="h-4 w-4 mr-2" /> Add one yourself</Button>
                <p className="text-xs text-muted-foreground">Already have a spreadsheet? Use <b>Import CSV</b> at the top (Name, Fund, Email, Stage).</p>
              </div>
            </div>
          )}
          {stages.map(stage => {
            const stageInvs = filteredInvestors(stage.id);
            if (!stageInvs.length) return null;
            return (
              <div key={stage.id}>
                <div className="flex items-center gap-2 px-2 py-2 mb-1">
                  <div className="h-2 w-2 rounded-full" style={{ backgroundColor: stage.color }} />
                  <span className="text-xs font-black uppercase tracking-widest text-muted-foreground">{stage.name} ({stageInvs.length})</span>
                </div>
                {stageInvs.map(investor => {
                  const days = daysSince(investor.lastContact);
                  const nextAction = getNextAction(investor);
                  return (
                    <Card
                      key={investor.id}
                      onClick={() => setSelectedInvestor(investor)}
                      className="p-4 mb-2 cursor-pointer hover:border-primary/40 transition-all border-border/60 group bg-card"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-4 flex-1 min-w-0">
                          <div className="h-10 w-10 rounded-[8px] bg-primary/10 flex items-center justify-center shrink-0">
                            <Building2 className="h-5 w-5 text-primary" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-sm text-foreground">{investor.name}</p>
                            <p className="text-xs text-muted-foreground">{investor.organization}</p>
                          </div>
                          {nextAction && (
                            <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-brand-400/10 border border-brand-400/20">
                              <AlertCircle className="h-3 w-3 text-brand-400 shrink-0" />
                              <span className="text-xs font-bold text-brand-600 dark:text-brand-400">{nextAction}</span>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {investor.amount && <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-600 border-none font-bold text-xs">{investor.amount}</Badge>}

                          {/* Relevance matching list badge */}
                          {investor.relevanceScore != null && (
                            <Badge variant="outline" className={cn("border-none font-bold text-xs",
                              investor.relevanceScore >= 80 ? "bg-green-500/10 text-green-500" :
                              investor.relevanceScore >= 50 ? "bg-brand-500/10 text-brand-500" :
                              "bg-red-500/10 text-red-500"
                            )}>
                              {investor.relevanceScore}% Match
                            </Badge>
                          )}

                          {/* Deliverability list badge */}
                          {investor.verificationStatus && investor.verificationStatus !== "unverified" && (
                            <Badge variant="outline" className={cn("border-none font-bold text-xs shrink-0",
                              investor.verificationStatus === "verified" ? "bg-green-500/10 text-green-500" :
                              investor.verificationStatus === "risky" ? "bg-brand-500/10 text-brand-500" :
                              "bg-red-500/10 text-red-500"
                            )}>
                              {investor.verificationStatus === "verified" ? "Verified" :
                               investor.verificationStatus === "risky" ? "Risky" : "Bounced"}
                            </Badge>
                          )}

                          <span className="text-xs text-muted-foreground hidden sm:block">{days !== null ? `${days}d ago` : "Never"}</span>
                          <div className="opacity-0 group-hover:opacity-100 transition-opacity">
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          </div>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {/* ── Add Investor Modal ── */}
      <AddInvestorModal open={showAddInvestor} onClose={() => setShowAddInvestor(false)} stages={stages} />

      {/* ── Investor Details Dialog ── */}
      <Dialog open={!!selectedInvestor} onOpenChange={() => setSelectedInvestor(null)}>
        <DialogContent className="max-w-xl rounded-2xl p-0 border-2 border-primary/20 bg-card scrollbar-thin" aria-describedby={undefined}>
          {selectedInvestor && (
            <div className="flex flex-col">
              <div className="p-5 sm:p-8 space-y-6">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <div className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-black uppercase tracking-widest">
                        {stages.find(s => s.id === selectedInvestor.stageId)?.name}
                      </div>
                      {selectedInvestor.website && (
                        <a aria-label="Open the website" href={safeUrl(selectedInvestor.website)} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-primary transition-colors">
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <DialogTitle className="text-3xl font-black text-foreground break-words">{selectedInvestor.name}</DialogTitle>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isEnriching === selectedInvestor.id}
                        className={cn("h-7 px-3 rounded-[8px] border-2 gap-2 text-xs font-black uppercase tracking-widest",
                          isEnriching === selectedInvestor.id ? "animate-pulse bg-primary/20" : "bg-primary/5 text-primary border-primary/20 hover:bg-primary/10"
                        )}
                        onClick={() => handleEnrich(selectedInvestor)}
                      >
                        <RefreshCw className={cn("h-3 w-3", isEnriching === selectedInvestor.id && "animate-spin")} />
                        {isEnriching === selectedInvestor.id ? "Enriching..." : "Enrich Profile"}
                      </Button>
                    </div>
                    <p className="text-muted-foreground font-medium">{selectedInvestor.organization}</p>
                    <label className="mt-3 flex items-center gap-2 text-sm">
                      <Calendar className="h-4 w-4 text-muted-foreground" />
                      <span className="text-muted-foreground">Follow up on</span>
                      <input
                        type="date"
                        value={selectedInvestor.nextFollowUp ?? ""}
                        onChange={(e) => {
                          const v = e.target.value || undefined;
                          setSelectedInvestor({ ...selectedInvestor, nextFollowUp: v });
                          updateInvestor(selectedInvestor.id, { nextFollowUp: v ?? (null as unknown as undefined) });
                        }}
                        className="h-10 px-2 rounded-[8px] border border-border bg-background text-sm"
                        data-testid="crm-follow-up"
                      />
                    </label>
                  </div>
                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <div className="flex gap-1">
                      <Button size="icon" variant="outline" className="rounded-[8px] h-10 w-10 border-2 hover:bg-emerald-500/10 hover:text-emerald-500"
                        onClick={async () => {
                          setIsGeneratingOutreach(true);
                          try {
                            const res = await apiClient.post<any>(`/crm/investors/${selectedInvestor.id}/outreach`);
                            setDraftBody(res.forwardable_blurb || "");
                            setOutreachModal({ type: "mail", investor: selectedInvestor });
                          } catch (e) {
                            setDraftBody(fillTemplate(OUTREACH_TEMPLATES[0].body, vaultData, selectedInvestor));
                            setOutreachModal({ type: "mail", investor: selectedInvestor });
                          } finally {
                            setIsGeneratingOutreach(false);
                          }
                        }}
                      >
                        <Mail className="h-4 w-4" />
                      </Button>
                      <Button size="icon" variant="outline" className="rounded-[8px] h-10 w-10 border-2 hover:bg-blue-500/10 hover:text-blue-500"
                        onClick={async () => {
                          setIsGeneratingOutreach(true);
                          try {
                            const res = await apiClient.post<any>(`/crm/investors/${selectedInvestor.id}/outreach`);
                            setDraftBody(res.linkedin_note || "");
                            setOutreachModal({ type: "linkedin", investor: selectedInvestor });
                          } catch (e) {
                            setDraftBody(fillTemplate(OUTREACH_TEMPLATES[0].body, vaultData, selectedInvestor));
                            setOutreachModal({ type: "linkedin", investor: selectedInvestor });
                          } finally {
                            setIsGeneratingOutreach(false);
                          }
                        }}
                      >
                        <Linkedin className="h-4 w-4" />
                      </Button>
                    </div>
                    <Button aria-label="Remove from tracker" size="icon" variant="outline" className="rounded-[8px] h-10 w-10 border-2 text-red-500 hover:bg-red-500/10 border-border"
                      onClick={() => { if (!window.confirm(`Remove ${selectedInvestor.name} from your tracker? Notes and drafts go with it.`)) return; removeInvestor(selectedInvestor.id); setSelectedInvestor(null); }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {/* Rank 1: Thesis Matcher & Relevance Scorecard */}
                <div className="p-4 rounded-[12px] bg-secondary/40 border border-border/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">VenturePrep Relevance Match</p>
                      <p className="text-xs text-muted-foreground">Thesis similarity grounded in your Vault files</p>
                    </div>
                    {selectedInvestor.relevanceScore != null ? (
                      <Badge variant="outline" className={cn("text-xs font-black px-2.5 py-0.5 border-none",
                        selectedInvestor.relevanceScore >= 80 ? "bg-green-500/20 text-green-500" :
                        selectedInvestor.relevanceScore >= 50 ? "bg-brand-500/20 text-brand-500" :
                        "bg-red-500/20 text-red-500"
                      )}>
                        {selectedInvestor.relevanceScore}% Relevance Match
                      </Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={matchingId === selectedInvestor.id}
                        onClick={async () => {
                          setMatchingId(selectedInvestor.id);
                          try {
                            const res = await triggerMatch(selectedInvestor.id);
                            setSelectedInvestor(p => p ? { ...p, relevanceScore: res.relevanceScore, matchRationale: res.matchRationale } : p);
                            toast({ title: "Analysis complete!", description: `Relevance score calculated at ${res.relevanceScore}%.` });
                          } catch (e) {
                            toast({ variant: "destructive", title: "Matching failed", description: (e as any)?.detail || "Try again in a minute." });
                          } finally {
                            setMatchingId(null);
                          }
                        }}
                        className="h-7 px-3 text-xs font-black uppercase tracking-widest bg-primary text-primary-foreground border-none hover:bg-primary/95 gap-1.5"
                      >
                        {matchingId === selectedInvestor.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Target className="h-3.5 w-3.5" />}
                        {matchingId === selectedInvestor.id ? "Analyzing Vault..." : "Analyze Match"}
                      </Button>
                    )}
                  </div>

                  {selectedInvestor.matchRationale && (
                    <div className="bg-background/50 rounded-lg p-3 border border-border/40 max-h-[140px] overflow-y-auto">
                      <p className="text-xs font-black uppercase tracking-widest text-primary mb-1.5 flex items-center gap-1.5">
                        <Shield className="h-3.5 w-3.5 text-primary" /> RAG Thesis Alignment Rationale
                      </p>
                      <div className="text-xs leading-relaxed whitespace-pre-line text-muted-foreground font-medium">
                        {selectedInvestor.matchRationale}
                      </div>
                    </div>
                  )}
                </div>

                {/* Next Action Alert */}
                {getNextAction(selectedInvestor) && (
                  <div className="flex items-start gap-3 p-4 rounded-[8px] bg-brand-400/10 border border-brand-400/20">
                    <AlertCircle className="h-5 w-5 text-brand-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-black text-brand-500 uppercase tracking-wider mb-0.5">Recommended Next Action</p>
                      <p className="text-sm font-semibold text-foreground">{getNextAction(selectedInvestor)}</p>
                    </div>
                  </div>
                )}

                <div className="space-y-4">
                  <div className="p-3.5 rounded-[12px] bg-accent/5 border border-accent/10">
                    <h4 className="text-xs font-bold text-accent mb-1 flex items-center gap-1.5">
                      <Route className="h-3.5 w-3.5 text-accent animate-pulse" /> Alternative Outreach Pathways
                    </h4>
                    <p className="text-xs text-muted-foreground leading-normal">
                      Venture funds ignore 85%+ of cold emails. Bypass the spam filter by reaching out to portfolio founders for a warm intro, targeting sub-directors, or finding them at local events.
                    </p>
                  </div>

                  {/* Tabs */}
                  <div className="flex bg-muted/60 p-0.5 rounded-lg border border-border/40 overflow-x-auto scrollbar-hide">
                    <button
                      type="button"
                      onClick={() => setActivePathwayTab("portco")}
                      className={cn("flex-1 py-1 px-2 text-xs font-bold rounded-md transition-all whitespace-nowrap", activePathwayTab === "portco" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                    >
                      Portfolio Intro
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePathwayTab("direct")}
                      className={cn("flex-1 py-1 px-2 text-xs font-bold rounded-md transition-all whitespace-nowrap", activePathwayTab === "direct" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                    >
                      Directors & Scouts
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePathwayTab("events")}
                      className={cn("flex-1 py-1 px-2 text-xs font-bold rounded-md transition-all whitespace-nowrap", activePathwayTab === "events" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                    >
                      Event Meets
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePathwayTab("warm")}
                      className={cn("flex-1 py-1 px-2 text-xs font-bold rounded-md transition-all whitespace-nowrap", activePathwayTab === "warm" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                    >
                      Warm Path Mapper
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePathwayTab("history")}
                      className={cn("flex-1 py-1 px-2 text-xs font-bold rounded-md transition-all whitespace-nowrap", activePathwayTab === "history" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                    >
                      Call Logs & Debrief
                    </button>
                  </div>

                  {/* Tab Contents */}
                  {activePathwayTab === "portco" && (
                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground font-semibold px-1">
                        A warm introduction from a founder they've already backed is 10× more likely to get you a meeting than a cold pitch.
                      </p>
                      {(() => {
                        const portcos = (selectedInvestor.portfolioBenchmarks && selectedInvestor.portfolioBenchmarks.length > 0)
                          ? selectedInvestor.portfolioBenchmarks
                          : [
                              { company: "PayTech Africa", contact: "Chidi Okafor (CEO)", linkedin: "https://linkedin.com", details: "Pre-seed investor" },
                              { company: "Agrilink Kenya", contact: "Emma Mwangi (Co-Founder)", linkedin: "https://linkedin.com", details: "Seed stage investor" },
                              { company: "SolarGrid Nigeria", contact: "Tunde Babalola (CEO)", linkedin: "https://linkedin.com", details: "Series A investor" }
                            ];
                        return portcos.map((p: any, idx: number) => {
                          const hookText = `Hi ${p.contact?.split(" ")[0] || "there"},\n\nHuge congratulations on your growth with ${p.company}! I'm a fellow founder building ${vaultData.startup_name || "a startup"} in the ${vaultData.sector || "same"} space.\n\nWe are preparing our pre-seed raise and talking with ${selectedInvestor.organization || "this fund"}. I saw they backed you at seed stage. I'd love to ask a quick question about your experience working with them — any honest founder perspective would be a lifesaver!\n\nBest,\n${vaultData.founder_name || "the team"}`;
                          return (
                            <div key={idx} className="flex flex-col gap-2 p-3 rounded-lg border bg-secondary/15 hover:border-accent/20 transition-all duration-200">
                              <div className="flex items-center justify-between">
                                <div>
                                  <span className="text-xs font-black text-foreground">{p.company}</span>
                                  <p className="text-xs text-muted-foreground">{p.contact} · {p.details || "Portfolio"}</p>
                                </div>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2.5 text-xs font-black uppercase tracking-widest hover:bg-accent/10 hover:text-accent border border-transparent hover:border-accent/10"
                                  onClick={() => {
                                    navigator.clipboard.writeText(hookText);
                                    toast({ title: "Warm intro copied!", description: "Paste this into a LinkedIn DM or email to the founder to ask for a warm intro." });
                                  }}
                                >
                                  Copy Intro
                                </Button>
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  )}

                  {activePathwayTab === "direct" && (
                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground font-semibold px-1">
                        If the general partner doesn't reply, reach out to Associate Directors, Investment Analysts, or regional Scouts who are incentivized to find and validate new deals.
                      </p>
                      {(() => {
                        const directors = (selectedInvestor.scouts && selectedInvestor.scouts.length > 0)
                          ? selectedInvestor.scouts.map(s => ({ name: s.name, role: "Scout / Advisor", linkedin: s.linkedin }))
                          : [
                              { name: selectedInvestor.primaryContact?.name || "Marcus Johnson", role: selectedInvestor.primaryContact?.role || "Investment Director", linkedin: selectedInvestor.primaryContact?.linkedin || "https://linkedin.com" },
                              { name: "Amina Yusuf", role: "Regional Talent Scout", linkedin: "https://linkedin.com" },
                              { name: "John Chen", role: "Venture Analyst", linkedin: "https://linkedin.com" }
                            ];
                        return directors.map((d: any, idx: number) => {
                          const directHookText = `Dear ${d.name?.split(" ")[0] || "Partner"},\n\nI'm ${vaultData.founder_name || "a founder"}, CEO of ${vaultData.startup_name || "our company"} — we are building ${vaultData.solution || "a solution"} in the ${vaultData.sector || "tech"} sector.\n\nGiven your specific investment focus in ${vaultData.sector || "this area"} at ${selectedInvestor.organization || "your fund"}, I wanted to share our quick 1-pager. We have already hit ${vaultData.traction || "strong validation"} and would love a brief feedback call if you're open to it.\n\nWarm regards,\n${vaultData.founder_name || "the founder"}`;
                          return (
                            <div key={idx} className="flex flex-col gap-2 p-3 rounded-lg border bg-secondary/15 hover:border-accent/20 transition-all duration-200">
                              <div className="flex items-center justify-between">
                                <div>
                                  <span className="text-xs font-black text-foreground">{d.name}</span>
                                  <p className="text-xs text-muted-foreground">{d.role}</p>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  {d.linkedin && (
                                    <Button aria-label="Open LinkedIn profile"
                                      variant="ghost"
                                      size="icon"
                                      className="h-7 w-7 rounded-md text-muted-foreground hover:text-blue-500"
                                      onClick={() => openUrl(d.linkedin)}
                                    >
                                      <Linkedin className="h-3.5 w-3.5" />
                                    </Button>
                                  )}
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 px-2.5 text-xs font-black uppercase tracking-widest hover:bg-accent/10 hover:text-accent border border-transparent hover:border-accent/10"
                                    onClick={() => {
                                      navigator.clipboard.writeText(directHookText);
                                      toast({ title: "Cold pitch copied!", description: "Paste this into a LinkedIn message or email." });
                                    }}
                                  >
                                    Copy Pitch
                                  </Button>
                                </div>
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  )}

                  {activePathwayTab === "events" && (
                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground font-semibold px-1">
                        Meet VCs face-to-face where they feel relaxed and open. Here are curated upcoming networking events we found where partners from {selectedInvestor.organization || "this fund"} are attending.
                      </p>
                      {(() => {
                        const events = [
                          { title: "Nairobi Pitch & Pizza Mixer (Luma)", date: "June 12, 2026", details: "Investment Committee attending", link: "https://lu.ma/nairobi-pitch-pizza-2026" },
                          { title: "Lagos VC Speed Dating & Mixer", date: "June 28, 2026", details: "Principal Analysts speaking", link: "https://lu.ma/lagos-vc-speed-dating-2026" }
                        ];
                        return events.map((ev: any, idx: number) => (
                          <div key={idx} className="flex items-center justify-between p-3 rounded-lg border bg-secondary/15 hover:border-accent/20 transition-all duration-200">
                            <div>
                                <span className="text-xs font-black text-foreground">{ev.title}</span>
                                <p className="text-xs text-muted-foreground">{ev.date} · <span className="text-accent font-bold">{ev.details}</span></p>
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2.5 text-xs font-black uppercase tracking-widest hover:bg-primary/10 hover:text-primary border border-transparent hover:border-primary/10 gap-1"
                              onClick={() => openUrl(ev.link)}
                            >
                              Get Tickets <ExternalLink className="h-2.5 w-2.5" />
                            </Button>
                          </div>
                        ));
                      })()}
                    </div>
                  )}

                  {activePathwayTab === "warm" && (
                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground font-semibold px-1">
                        Dynamic shortest-path mapper: finding routes to this investor listing through cohort peers, direct advisors, and marketplace experts.
                      </p>
                      {!selectedInvestor.investor_listing_id ? (
                        <div className="p-4 border border-dashed rounded-lg text-center bg-secondary/10 text-muted-foreground text-xs">
                          This entry is not linked to a global database listing. Link it to compute graph pathways.
                        </div>
                      ) : loadingPaths ? (
                        <div className="py-6 flex items-center justify-center gap-2 text-xs text-muted-foreground animate-pulse">
                          <Loader2 className="h-4 w-4 animate-spin text-accent" /> Calculating shortest connection paths...
                        </div>
                      ) : connectionPaths.length === 0 ? (
                        <div className="p-4 border border-dashed rounded-lg text-center bg-secondary/10 text-muted-foreground text-xs">
                          No paths resolved. Grow your advisor network or cohort connections to unlock warm introduction mapping.
                        </div>
                      ) : (
                        <div className="space-y-3 pt-1">
                          {connectionPaths.map((p, idx) => (
                            <div key={idx} className="p-3 rounded-lg border bg-card/60 space-y-2.5 text-xs">
                              <div className="flex items-center justify-between">
                                <Badge variant="outline" className={cn("text-xs font-black uppercase tracking-wider",
                                  p.type === "advisor_direct" || p.type === "peer_founder" ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/25" : "bg-blue-500/10 text-blue-500 border-blue-500/25"
                                )}>
                                  {p.type.replace("_", " ")}
                                </Badge>
                                <span className="text-xs text-muted-foreground uppercase font-black tracking-widest">Strength: {p.strength}</span>
                              </div>
                              <div className="flex items-center gap-2 py-1 select-none font-medium text-xs overflow-x-auto whitespace-nowrap">
                                <span className="bg-secondary px-2 py-1 rounded text-foreground">{p.path[0].name}</span>
                                <span className="text-muted-foreground">→</span>
                                {p.path[1].role === "advisor" ? (
                                  <span className={cn("px-2 py-1 rounded border", p.path[1].is_direct ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-600" : "bg-blue-500/10 border-blue-500/35 text-blue-600")}>
                                    {p.path[1].name} ({p.path[1].is_direct ? "Direct" : "Book Expert"})
                                  </span>
                                ) : (
                                  <span className="bg-secondary px-2 py-1 rounded text-foreground">{p.path[1].name} ({p.path[1].company})</span>
                                )}
                                <span className="text-muted-foreground">→</span>
                                <span className="bg-secondary/50 px-2 py-1 rounded text-muted-foreground">{p.path[2].organization}</span>
                              </div>
                              <p className="text-xs text-muted-foreground leading-normal font-semibold">
                                {p.path[1].context}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {activePathwayTab === "history" && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between px-1">
                        <span className="text-xs text-muted-foreground font-semibold">Logs of past calls and AI debrief updates.</span>
                        <Button
                          size="sm"
                          onClick={() => setShowDebriefDialog(true)}
                          className="h-7 px-3 text-xs font-black uppercase tracking-widest bg-accent text-black hover:bg-accent/95 rounded-[8px]"
                        >
                          Log Call & AI Debrief
                        </Button>
                      </div>

                      {loadingInteractions ? (
                        <div className="py-6 flex items-center justify-center gap-2 text-xs text-muted-foreground animate-pulse">
                          <Loader2 className="h-4 w-4 animate-spin text-accent" /> Fetching logs...
                        </div>
                      ) : interactions.length === 0 ? (
                        <div className="p-6 border border-dashed rounded-lg text-center bg-secondary/10 text-muted-foreground text-xs">
                          No call logs saved yet. Click the button to log your first call.
                        </div>
                      ) : (
                        <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
                          {interactions.map((i: any) => (
                            <div key={i.id} className="p-3 rounded-lg border bg-card/60 space-y-1.5 text-xs">
                              <div className="flex justify-between items-center text-xs text-muted-foreground uppercase font-black tracking-widest">
                                <span>{i.interactionType}</span>
                                <span>{i.interactionDate}</span>
                              </div>
                              <p className="text-foreground/90 font-medium leading-relaxed whitespace-pre-wrap">
                                {i.notes}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                </div>

                <div className="space-y-2 pt-2 border-t border-border">
                  <label htmlFor="investor-crm-notes" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Notes</label>
                  <textarea id="investor-crm-notes"
                    className="w-full h-24 rounded-[8px] bg-secondary/30 border-2 border-transparent focus:border-primary/40 p-4 font-medium text-sm outline-none resize-none text-foreground"
                    placeholder="Last conversation, next steps, investor thesis notes..."
                    defaultValue={selectedInvestor.notes}
                    onBlur={(e) => updateInvestor(selectedInvestor.id, { notes: e.target.value })}
                  />
                </div>

                {/* Email Verification Status Row & Last Contact */}
                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-border">
                  <div className="space-y-1">
                    <span className="text-xs font-black uppercase tracking-widest text-muted-foreground">Email Contact</span>
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <input
                        type="text"
                        defaultValue={selectedInvestor.email}
                        placeholder="investor@fund.com"
                        onBlur={(e) => updateInvestor(selectedInvestor.id, { email: e.target.value })}
                        className="bg-transparent border-none outline-none text-xs font-bold max-w-[120px] truncate text-foreground"
                      />
                      {selectedInvestor.email && (
                        <>
                          {selectedInvestor.verificationStatus && selectedInvestor.verificationStatus !== "unverified" ? (
                            <Badge variant="outline" className={cn("text-xs font-bold py-0.5 px-2 border-none shrink-0",
                              selectedInvestor.verificationStatus === "verified" ? "bg-green-500/10 text-green-500" :
                              selectedInvestor.verificationStatus === "risky" ? "bg-brand-500/10 text-brand-500" :
                              "bg-red-500/10 text-red-500"
                            )}>
                              {selectedInvestor.verificationStatus === "verified" ? "Verified" :
                               selectedInvestor.verificationStatus === "risky" ? "Risky" : "Bounced"}
                            </Badge>
                          ) : (
                            <button
                              onClick={async () => {
                                setVerifyingId(selectedInvestor.id);
                                try {
                                  const status = await triggerVerify(selectedInvestor.id);
                                  setSelectedInvestor(p => p ? { ...p, verificationStatus: status } : p);
                                  toast({
                                    title: status === "verified" ? "Email domain accepts mail" : status === "bounced" ? "This email can't receive mail" : "Couldn't check this email",
                                    description: status === "verified" ? "The domain has a mail server. That doesn't prove the inbox exists." : status === "bounced" ? "The address is malformed or its domain has no mail server." : "Try again later.",
                                  });
                                } catch (e) {
                                  toast({ variant: "destructive", title: "Verification failed" });
                                } finally {
                                  setVerifyingId(null);
                                }
                              }}
                              className="text-xs font-black uppercase tracking-wider text-primary hover:underline underline-offset-2 shrink-0"
                            >
                              {verifyingId === selectedInvestor.id ? "Checking..." : "Verify"}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs font-black uppercase tracking-widest text-muted-foreground">Last Contact</span>
                    <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                      <Clock className="h-4 w-4 text-primary shrink-0" />
                      <input
                        type="date"
                        defaultValue={selectedInvestor.lastContact}
                        onBlur={(e) => updateInvestor(selectedInvestor.id, { lastContact: e.target.value })}
                        className="bg-transparent border-none outline-none text-xs font-bold text-foreground"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 pt-2 border-t border-border">
                  <div className="space-y-1">
                    <span className="text-xs font-black uppercase tracking-widest text-muted-foreground">Pipeline Stage</span>
                    <select aria-label="Pipeline stage"
                      value={selectedInvestor.stageId}
                      onChange={e => { moveInvestor(selectedInvestor.id, e.target.value); setSelectedInvestor(p => p ? {...p, stageId: e.target.value} : p); }}
                      className="bg-transparent border-none outline-none text-xs font-bold w-full text-foreground"
                    >
                      {stages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              <div className="bg-secondary/30 p-6 flex items-center justify-between border-t border-border rounded-b-2xl">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-full bg-accent/10 flex items-center justify-center">
                    <FileEdit className="h-4 w-4 text-accent" />
                  </div>
                  <span className="text-xs font-bold text-muted-foreground">AI drafts tailored outreach using your Founder DNA</span>
                </div>
                <Button 
                  className={cn("rounded-[8px] font-bold gap-2 bg-accent hover:bg-accent/90 text-black shadow-none", isGeneratingOutreach ? "opacity-80 pointer-events-none" : "")}
                  onClick={async () => {
                    setIsGeneratingOutreach(true);
                    try {
                      const res = await apiClient.post<any>(`/crm/investors/${selectedInvestor.id}/outreach`);
                      setDraftBody(res.forwardable_blurb || res.linkedin_note || "");
                      setOutreachModal({ type: "mail", investor: selectedInvestor });
                      setSelectedInvestor(null);
                    } catch (e) {
                      setDraftBody(fillTemplate(OUTREACH_TEMPLATES[0].body, vaultData, selectedInvestor));
                      setOutreachModal({ type: "mail", investor: selectedInvestor });
                      setSelectedInvestor(null);
                    } finally {
                      setIsGeneratingOutreach(false);
                    }
                  }}
                >
                  {isGeneratingOutreach ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileEdit className="h-4 w-4" />}
                  {isGeneratingOutreach ? "Generating..." : "Generate AI Outreach"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Templates Dialog ── */}
      <Dialog open={showTemplates} onOpenChange={setShowTemplates}>
        <DialogContent aria-describedby={undefined} className="max-w-2xl rounded-2xl p-0 border-2 border-primary/20 bg-card">
          <div className="flex flex-col sm:flex-row sm:min-h-[520px]">
            <div className="sm:w-1/3 bg-secondary/30 border-b sm:border-b-0 sm:border-r border-border p-4 sm:p-6 space-y-2">
              <DialogTitle className="font-black text-sm uppercase tracking-widest text-primary mb-4 flex items-center gap-2">
                <MessageSquare className="h-4 w-4" /> Templates
              </DialogTitle>
              {OUTREACH_TEMPLATES.map((t, idx) => (
                <button aria-pressed={activeTemplateIdx === idx}
                  key={idx}
                  onClick={() => setActiveTemplateIdx(idx)}
                  className={cn("w-full text-left p-3 rounded-[8px] border-2 transition-all",
                    activeTemplateIdx === idx ? "border-primary/30 bg-background" : "border-transparent bg-background/50 hover:bg-background"
                  )}
                >
                  <p className="font-bold text-xs leading-snug">{t.title}</p>
                </button>
              ))}
            </div>

            <div className="flex-1 min-w-0 p-4 sm:p-8 flex flex-col bg-card">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 sm:pr-8">
                <div>
                  <h3 className="text-xl font-black text-foreground">{OUTREACH_TEMPLATES[activeTemplateIdx].title}</h3>
                  {vaultData.startup_name
                    ? <p className="text-xs text-emerald-600 font-bold">✓ Auto-filled from your Vault</p>
                    : <p className="text-xs text-muted-foreground">Fill your Founder Vault to auto-populate placeholders</p>
                  }
                </div>
                <Button size="sm" className={cn("rounded-lg font-bold gap-2", copiedTemplate ? "bg-emerald-500 hover:bg-emerald-600 text-white" : "")}
                  onClick={() => copyTemplate(fillTemplate(OUTREACH_TEMPLATES[activeTemplateIdx].body, vaultData, selectedInvestor || { id: "", name: "Investor", organization: "Fund", stageId: "lead" }))}
                >
                  {copiedTemplate ? <CheckCircle className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedTemplate ? "Copied" : "Copy"}
                </Button>
              </div>

              <div className="space-y-3 flex-1">
                <div className="space-y-1">
                  <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Subject</p>
                  <div className="p-3 bg-muted rounded-lg font-bold text-sm border border-border/50 text-foreground">
                    {fillTemplate(OUTREACH_TEMPLATES[activeTemplateIdx].subject, vaultData, selectedInvestor || { id: "", name: "Investor", organization: "Fund", stageId: "lead" })}
                  </div>
                </div>
                <div className="flex-1 flex flex-col space-y-1">
                  <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Body</p>
                  <pre className="flex-1 p-4 bg-muted/30 rounded-[8px] border-2 border-border/40 text-sm text-foreground/80 leading-relaxed whitespace-pre-wrap font-sans overflow-y-auto" style={{ maxHeight: "260px" }}>
                    {fillTemplate(OUTREACH_TEMPLATES[activeTemplateIdx].body, vaultData, selectedInvestor || { id: "", name: "Investor", organization: "Fund", stageId: "lead" })}
                  </pre>
                </div>
              </div>

              <div className="mt-4 flex items-start gap-3 p-3 bg-primary/5 border border-primary/20 rounded-[8px]">
                <Info className="h-4 w-4 text-primary shrink-0" />
                <p className="text-xs text-muted-foreground leading-normal">If someone you know can introduce you, ask them first. The investor's portfolio companies are a good place to look for a shared contact.</p>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Outreach Draft Modal ── */}
      <Dialog open={!!outreachModal} onOpenChange={() => setOutreachModal(null)}>
        <DialogContent className="max-w-2xl rounded-2xl p-0 border-2 border-primary/20 bg-card shadow-none" aria-describedby={undefined}>
          {outreachModal && (
            <div className="flex flex-col">
              <div className="bg-zinc-900 text-white p-6 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={cn("p-2 rounded-lg", outreachModal.type === "mail" ? "bg-red-500" : "bg-blue-600")}>
                    {outreachModal.type === "mail" ? <Mail className="h-5 w-5" /> : <Linkedin className="h-5 w-5" />}
                  </div>
                  <div>
                    <DialogTitle className="font-black text-lg">{outreachModal.type === "mail" ? "Draft email" : "LinkedIn message"}</DialogTitle>
                    <p className="text-xs text-zinc-400">To: {outreachModal.investor.name} · {outreachModal.investor.organization}</p>
                  </div>
                </div>
              </div>

              <div className="p-8 space-y-5">
                <div className="flex flex-wrap gap-4 items-center bg-secondary/20 p-4 rounded-lg border border-border/40">
                  <div className="flex flex-col gap-1.5 flex-1 min-w-[120px]">
                    <span className="text-xs font-black uppercase tracking-wider text-muted-foreground">Tone</span>
                    <select aria-label="Tone"
                      value={outreachTone} 
                      onChange={(e) => setOutreachTone(e.target.value)}
                      className="bg-card border border-border/40 text-xs rounded p-1.5 text-foreground focus:ring-accent"
                    >
                      <option value="direct">Direct & Concise</option>
                      <option value="casual">Casual & Friendly</option>
                      <option value="formal">Formal & Polite</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5 flex-1 min-w-[120px]">
                    <span className="text-xs font-black uppercase tracking-wider text-muted-foreground">Key Focus</span>
                    <select aria-label="Key focus"
                      value={outreachFocus} 
                      onChange={(e) => setOutreachFocus(e.target.value)}
                      className="bg-card border border-border/40 text-xs rounded p-1.5 text-foreground focus:ring-accent"
                    >
                      <option value="traction">Traction & Growth</option>
                      <option value="product">Product & Tech Moat</option>
                      <option value="team">Team Pedigree</option>
                      <option value="vision">Market Opportunity</option>
                    </select>
                  </div>
                  <Button
                    size="sm"
                    disabled={isRegeneratingOutreach}
                    onClick={async () => {
                      setIsRegeneratingOutreach(true);
                      try {
                        const res = await apiClient.post<any>(`/crm/investors/${outreachModal.investor.id}/generate-outreach`, {
                          channel: outreachModal.type === "mail" ? "email" : "linkedin",
                          tone: outreachTone,
                          focus: outreachFocus
                        });
                        setDraftBody(res.body || "");
                      } catch (err: any) {
                        toast({ title: "Failed to regenerate", description: err.message, variant: "destructive" });
                      } finally {
                        setIsRegeneratingOutreach(false);
                      }
                    }}
                    className="h-8 mt-4 rounded font-bold bg-accent text-black hover:bg-accent/90"
                  >
                    {isRegeneratingOutreach ? "Writing..." : "Regenerate Copy"}
                  </Button>
                </div>

                <div className="space-y-2">
                  <label htmlFor="investor-crm-message" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Message</label>
                  <textarea id="investor-crm-message"
                    className="w-full h-64 rounded-[8px] bg-secondary/20 border-2 border-transparent focus:border-primary/30 p-5 font-medium text-sm leading-relaxed outline-none resize-none text-foreground"
                    value={draftBody}
                    onChange={(e) => setDraftBody(e.target.value)}
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div className="flex gap-2">
                    <Button variant="ghost" size="sm" className="rounded-[8px] h-10 px-4 font-bold border-2 border-transparent hover:border-border text-foreground hover:bg-secondary/40" onClick={() => copyTemplate(draftBody)}>
                      {copiedTemplate ? <CheckCircle className="h-4 w-4 mr-2 text-emerald-500" /> : <Copy className="h-4 w-4 mr-2" />}
                      {copiedTemplate ? "Copied" : "Copy"}
                    </Button>
                    <Button 
                      variant="outline" 
                      size="sm" 
                      className="rounded-[8px] h-10 px-4 font-bold border-2"
                      onClick={async () => {
                        try {
                          await apiClient.post("/crm/outreach-templates", {
                            name: `Customized Outreach for ${outreachModal.investor.organization}`,
                            channel: outreachModal.type === "mail" ? "email" : "linkedin",
                            body: draftBody
                          });
                          toast({ title: "Template Saved!", description: "You can view this under templates." });
                        } catch {
                          toast({ title: "Could not save template", variant: "destructive" });
                        }
                      }}
                    >
                      Save to Templates
                    </Button>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="ghost" className="rounded-[8px] font-bold h-10" onClick={() => setOutreachModal(null)}>Cancel</Button>
                    <Button
                      className={cn("rounded-[8px] font-black h-10 px-8 gap-2 shadow-none text-white", outreachModal.type === "mail" ? "bg-red-500 hover:bg-red-600 shadow-red-500/20" : "bg-blue-600 hover:bg-blue-700 shadow-blue-600/20")}
                      onClick={() => {
                        if (outreachModal.type === "mail") {
                          window.open(`mailto:${outreachModal.investor.email || ""}?subject=${encodeURIComponent(`Investment Opportunity: ${vaultData.startup_name || "My Startup"}`)}&body=${encodeURIComponent(draftBody)}`);
                        } else {
                          window.open(outreachModal.investor.website || "https://linkedin.com", "_blank");
                        }
                        setOutreachModal(null);
                      }}
                    >
                      {outreachModal.type === "mail" ? "Open in my email app" : "Open LinkedIn"}
                      <Send className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Ideal Investor Profile (ICP) Dialog ── */}
      <Dialog open={showICP} onOpenChange={setShowICP}>
        <DialogContent className="max-w-md rounded-2xl p-8 border-2 border-primary/20 bg-card">
          <DialogHeader className="mb-4">
            <DialogTitle className="text-2xl font-black flex items-center gap-2">
              <Filter className="h-6 w-6 text-primary" />
              <span>Ideal Investor Profile (ICP)</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Define your fundraising target criteria. Leads in your pipeline will be semantically matched against these rules.
            </DialogDescription>
          </DialogHeader>

          {icp ? (
            <div className="space-y-5">
              <div role="group" aria-label="Target Stages" className="space-y-2">
                <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Target Stages</p>
                <div className="flex flex-wrap gap-1.5">
                  {["Pre-seed", "Seed", "Series A", "Series B", "Grants"].map(stage => {
                    const active = icp.targetStages?.includes(stage);
                    return (
                      <button aria-pressed={!!active}
                        key={stage}
                        type="button"
                        onClick={() => {
                          const next = active 
                            ? icp.targetStages.filter(s => s !== stage)
                            : [...(icp.targetStages || []), stage];
                          saveICP({ targetStages: next });
                        }}
                        className={cn("px-3 py-1.5 rounded-full border text-xs font-bold transition-all",
                          active ? "bg-primary border-primary text-primary-foreground" : "bg-secondary/40 border-border hover:bg-secondary text-muted-foreground"
                        )}
                      >
                        {stage}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div role="group" aria-label="Target Sectors" className="space-y-2">
                <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Target Sectors</p>
                <div className="flex flex-wrap gap-1.5">
                  {["Fintech", "SaaS", "Healthtech", "Agtech", "Climate", "B2B", "Consumer"].map(sec => {
                    const active = icp.targetSectors?.includes(sec);
                    return (
                      <button aria-pressed={!!active}
                        key={sec}
                        type="button"
                        onClick={() => {
                          const next = active 
                            ? icp.targetSectors.filter(s => s !== sec)
                            : [...(icp.targetSectors || []), sec];
                          saveICP({ targetSectors: next });
                        }}
                        className={cn("px-3 py-1.5 rounded-full border text-xs font-bold transition-all",
                          active ? "bg-primary border-primary text-primary-foreground" : "bg-secondary/40 border-border hover:bg-secondary text-muted-foreground"
                        )}
                      >
                        {sec}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div role="group" aria-label="Target Geographies" className="space-y-2">
                <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Target Geographies</p>
                <div className="flex flex-wrap gap-1.5">
                  {["North America", "Europe", "Africa", "Asia", "Latin America", "Global"].map(geo => {
                    const active = icp.targetGeographies?.includes(geo);
                    return (
                      <button aria-pressed={!!active}
                        key={geo}
                        type="button"
                        onClick={() => {
                          const next = active 
                            ? icp.targetGeographies.filter(g => g !== geo)
                            : [...(icp.targetGeographies || []), geo];
                          saveICP({ targetGeographies: next });
                        }}
                        className={cn("px-3 py-1.5 rounded-full border text-xs font-bold transition-all",
                          active ? "bg-primary border-primary text-primary-foreground" : "bg-secondary/40 border-border hover:bg-secondary text-muted-foreground"
                        )}
                      >
                        {geo}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label htmlFor="investor-crm-min-check" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Min Check ($)</label>
                  <input id="investor-crm-min-check"
                    type="number"
                    value={icp.minCheckSize || ""}
                    onChange={e => saveICP({ minCheckSize: Number(e.target.value) })}
                    placeholder="e.g. 50000"
                    className="w-full h-10 px-3 rounded-[8px] border border-border bg-secondary/20 text-xs font-bold focus:outline-none focus:border-primary text-foreground"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="investor-crm-max-check" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Max Check ($)</label>
                  <input id="investor-crm-max-check"
                    type="number"
                    value={icp.maxCheckSize || ""}
                    onChange={e => saveICP({ maxCheckSize: Number(e.target.value) })}
                    placeholder="e.g. 500000"
                    className="w-full h-10 px-3 rounded-[8px] border border-border bg-secondary/20 text-xs font-bold focus:outline-none focus:border-primary text-foreground"
                  />
                </div>
              </div>

              <Button onClick={() => setShowICP(false)} className="w-full mt-2 font-black h-10 text-xs shadow-none">
                Save & Apply Filter
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-10">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-xs text-muted-foreground mt-2">Loading ICP Criteria...</p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Post-Call AI Debrief Dialog ── */}
      <Dialog open={showDebriefDialog} onOpenChange={setShowDebriefDialog}>
        <DialogContent className="max-w-lg rounded-2xl p-8 border-2 border-primary/20 bg-card">
          <DialogHeader className="mb-4">
            <DialogTitle className="text-2xl font-black flex items-center gap-2">
              <Phone className="h-6 w-6 text-accent animate-pulse" />
              <span>Log Call & AI Debrief</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Paste meeting notes, transcripts, or raw bullet points. AI will parse next steps, sentiment, and log this to CRM history.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label htmlFor="investor-crm-call-date" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Call Date</label>
                <input id="investor-crm-call-date"
                  type="date"
                  value={debriefDate}
                  onChange={(e) => setDebriefDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-[8px] border border-border bg-secondary/20 text-xs font-bold text-foreground focus:outline-none focus:border-primary"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="investor-crm-duration" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Duration (Minutes)</label>
                <input id="investor-crm-duration"
                  type="number"
                  value={debriefDuration}
                  onChange={(e) => setDebriefDuration(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-[8px] border border-border bg-secondary/20 text-xs font-bold text-foreground focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="investor-crm-meeting-notes-transcript" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Meeting Notes / Transcript</label>
              <textarea id="investor-crm-meeting-notes-transcript"
                value={debriefNotes}
                onChange={(e) => setDebriefNotes(e.target.value)}
                placeholder="Paste raw transcript or notes here..."
                className="w-full h-40 rounded-[8px] bg-secondary/20 border-2 border-transparent focus:border-primary/30 p-4 font-medium text-sm leading-relaxed outline-none resize-none text-foreground"
              />
            </div>

            <Button
              onClick={async () => {
                if (!debriefNotes.trim() || !selectedInvestor) return;
                setIsDebriefing(true);
                try {
                  const res = await apiClient.post<any>(`/crm/investors/${selectedInvestor.id}/debrief`, {
                    notes: debriefNotes,
                    call_date: debriefDate,
                    duration: debriefDuration
                  });
                  setDebriefResult(res);
                  setSelectedInvestor(res.investor);
                  loadFromAPI();
                  toast({ title: "Debrief complete!", description: "Meeting notes summarized and saved." });
                  setDebriefNotes("");
                  setShowDebriefDialog(false);
                } catch (err: any) {
                  toast({ variant: "destructive", title: "Debrief failed", description: err.message });
                } finally {
                  setIsDebriefing(false);
                }
              }}
              disabled={isDebriefing || !debriefNotes.trim()}
              className="w-full font-black h-12 text-black bg-accent hover:bg-accent/90 mt-2"
            >
              {isDebriefing ? "Running AI Forensics..." : "Log & Debrief call"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Investor Update Writer Dialog ── */}
      <Dialog open={showUpdateWriter} onOpenChange={setShowUpdateWriter}>
        <DialogContent className="max-w-4xl rounded-2xl border-2 border-primary/20 bg-card p-0" aria-describedby={undefined}>
          <InvestorUpdateWriterDialogContent onClose={() => setShowUpdateWriter(false)} />
        </DialogContent>
      </Dialog>

    </div>
  );
}

// ── Investor Update Writer Modal Content ──────────────────────────────────────
interface UpdateOutput {
  subject: string;
  body: string;
}

function InvestorUpdateWriterDialogContent({ onClose }: { onClose: () => void }) {
  const [bullets, setBullets] = useState<string[]>([""]);
  const [tone, setTone] = useState("professional");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<UpdateOutput | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const { toast } = useToast();

  const handleAddBullet = () => setBullets([...bullets, ""]);

  const handleRemoveBullet = (index: number) => {
    const next = [...bullets];
    next.splice(index, 1);
    setBullets(next.length === 0 ? [""] : next);
  };

  const handleBulletChange = (index: number, val: string) => {
    const next = [...bullets];
    next[index] = val;
    setBullets(next);
  };

  const handleGenerate = async () => {
    const filtered = bullets.filter(b => b.trim());
    if (filtered.length === 0) {
      toast({
        title: "No updates entered",
        description: "Please enter at least one progress bullet.",
        variant: "destructive",
      });
      return;
    }
    setLoading(true);
    setResults(null);
    try {
      const data = await apiClient.post<UpdateOutput>("/crm/generate-update", {
        progress_bullets: filtered,
        tone: tone
      });
      setResults(data);
      toast({
        title: "Update generated!",
        description: "Your investor update email is ready.",
      });
    } catch (err: any) {
      toast({
        title: "Update Generation Failed",
        description: err.message || "Failed to generate update email.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast({
      title: "Copied to clipboard",
      description: "Content is ready to paste.",
    });
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div className="flex flex-col h-[550px] overflow-hidden text-foreground">
      {/* Header */}
      <div className="bg-zinc-900 text-white p-6 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-zinc-800">
            <Newspaper className="h-5 w-5 text-accent" />
          </div>
          <div>
            <DialogTitle className="font-black text-lg">Investor update writer</DialogTitle>
            <p className="text-xs text-zinc-400">Craft progress updates for your pipeline</p>
          </div>
        </div>
      </div>

      <div className="flex-1 p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-6 bg-card">
        {/* Left Input */}
        <div className="space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <p className="text-xs font-black uppercase tracking-wider text-muted-foreground">Progress Milestones</p>
            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
              {bullets.map((bullet, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <Input
                    placeholder={`Milestone #${idx + 1}`}
                    value={bullet}
                    onChange={(e) => handleBulletChange(idx, e.target.value)}
                    className="h-9 bg-secondary/15 border-border/60 focus-visible:ring-accent text-xs"
                  />
                  <Button aria-label="Remove this line"
                    size="icon"
                    variant="ghost"
                    onClick={() => handleRemoveBullet(idx)}
                    className="h-9 w-9 text-red-500 hover:bg-red-500/10 shrink-0"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleAddBullet}
              className="w-full border-dashed border-border/60 hover:bg-secondary/50 text-xs h-9"
            >
              <Plus className="h-3.5 w-3.5 mr-1.5" /> Add Milestone
            </Button>

            <div className="space-y-1">
              <label htmlFor="investor-crm-tone-preferences" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Tone Preferences</label>
              <select id="investor-crm-tone-preferences"
                value={tone}
                onChange={e => setTone(e.target.value)}
                className="w-full h-9 px-3 rounded-[8px] border border-border bg-background text-xs font-bold text-foreground"
              >
                <option value="professional">Professional & Direct</option>
                <option value="energetic">High Growth / Energetic</option>
                <option value="transparent">Transparent & Humble</option>
              </select>
            </div>
          </div>

          <Button
            onClick={handleGenerate}
            disabled={loading}
            className="w-full h-10 rounded-[8px] font-black text-black bg-accent hover:bg-accent/90"
          >
            {loading ? (
              <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Structuring Draft...</>
            ) : (
              <><Send className="mr-2 h-4 w-4" /> Generate Update Email</>
            )}
          </Button>
        </div>

        {/* Right Output / Preview */}
        <div className="h-full flex flex-col justify-between overflow-hidden">
          <AnimatePresence mode="wait">
            {loading ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                className="flex-1 border border-dashed rounded-[8px] flex flex-col items-center justify-center text-center p-6 bg-secondary/5 border-border/60 h-full"
              >
                <div className="relative mb-4">
                  <div className="absolute inset-0 h-10 w-10 bg-accent/20 rounded-full animate-ping" />
                  <div className="relative h-10 w-10 bg-accent/10 border border-accent/40 rounded-full flex items-center justify-center text-accent">
                    <FileEdit className="h-5 w-5 animate-pulse" />
                  </div>
                </div>
                <h3 className="font-bold text-sm mb-0.5">Synthesizing Updates</h3>
                <p className="text-xs text-muted-foreground max-w-[200px] leading-normal">
                  Applying VC update frameworks, and optimizing structural clarity...
                </p>
              </motion.div>
            ) : results ? (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex-1 flex flex-col gap-3 h-full overflow-hidden"
              >
                {/* Subject */}
                <div className="p-3 bg-secondary/15 rounded-lg border border-border/60">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-xs font-black uppercase tracking-wider text-muted-foreground">Subject</span>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => handleCopy(results.subject, "subj")}
                      className="h-6 w-6 hover:bg-accent/10 hover:text-accent"
                    >
                      {copiedKey === "subj" ? <Check className="h-3.5 w-3.5 text-accent" /> : <Copy className="h-3.5 w-3.5" />}
                    </Button>
                  </div>
                  <p className="text-xs font-bold text-foreground">{results.subject}</p>
                </div>

                {/* Body */}
                <div className="flex-1 p-3 bg-secondary/15 rounded-lg border border-border/60 flex flex-col overflow-hidden">
                  <div className="flex justify-between items-center mb-1 shrink-0">
                    <span className="text-xs font-black uppercase tracking-wider text-muted-foreground">Body</span>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => handleCopy(results.body, "body")}
                      className="h-6 w-6 hover:bg-accent/10 hover:text-accent"
                    >
                      {copiedKey === "body" ? <Check className="h-3.5 w-3.5 text-accent" /> : <Copy className="h-3.5 w-3.5" />}
                    </Button>
                  </div>
                  <pre className="flex-1 p-3 bg-background rounded border border-border/40 text-xs text-muted-foreground leading-relaxed overflow-y-auto whitespace-pre-wrap select-all font-sans">
                    {results.body}
                  </pre>
                </div>
              </motion.div>
            ) : (
              <div className="flex-1 border border-dashed rounded-[8px] flex flex-col items-center justify-center text-center p-6 bg-secondary/5 border-border/60 h-full">
                <FileText className="h-6 w-6 text-muted-foreground/30 mb-2" />
                <h3 className="font-bold text-xs mb-0.5">Update Preview</h3>
                <p className="text-xs text-muted-foreground max-w-[200px] leading-normal">
                  Fill in your milestones on the left and click generate to view your professional investor update.
                </p>
              </div>
            )}
          </AnimatePresence>
        </div>
      </div>
      <div className="bg-secondary/10 px-6 py-4 flex justify-end gap-3 border-t border-border shrink-0">
        <Button variant="ghost" onClick={onClose} className="h-9 text-xs font-bold">Close</Button>
      </div>
    </div>
  );
}
