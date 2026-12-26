import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { askConfirm } from "@/components/ui/confirm";
import { useDeviceSearch } from "@/hooks/use-url-search";
import { CRM_SEARCH_KEY } from "@/lib/device-data";
import { useUrlState } from "@/hooks/use-url-state";
import { PageHeader } from "@/components/layout/PageHeader";
import { LoadError } from "@/components/layout/LoadError";
import { openUrl, safeUrl } from "@/lib/safe-url";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Building2, Plus, MoreVertical, Calendar, Mail, ChevronRight, Filter, Download, Layout, List, Trash2, MessageSquare, Copy, CheckCircle, ExternalLink, UserPlus, Info, Linkedin, Share2, Send, Users, AlertCircle, Loader2, Newspaper, Check, FileText, FileEdit, Target } from "@/components/icons";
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
    title: "First email",
    subject: "Introduction: {{startup_name}}",
    body: "Hi {{investor_name}},\n\nI've been following {{firm_name}}'s focus on {{sector}} and wanted to reach out. We are building {{startup_name}} — {{elevator_pitch}}.\n\nSo far: {{traction_metric}}. We're raising {{round_size}}. Can I send you our deck?\n\nBest,\n{{founder_name}}",
  },
  {
    title: "After a meeting",
    subject: "Next Steps: {{startup_name}} × {{firm_name}}",
    body: "Hi {{investor_name}},\n\nGreat speaking with you today about {{startup_name}}. As promised, here is the additional data on {{specific_metric}} and our updated roadmap.\n\nLooking forward to hearing your thoughts on next steps.\n\nBest,\n{{founder_name}}",
  },
  {
    title: "Progress update",
    subject: "{{startup_name}} — Quick Update",
    body: "Hi {{investor_name}},\n\nWanted to share a quick update since we last spoke. We just hit {{milestone}} and signed {{key_customer}}.\n\nWould love to keep you in the loop as we approach the close.\n\nBest,\n{{founder_name}}",
  },
];

// Anything the Vault doesn't hold stays a [blank] for the founder: these go to real investors, so no made-up claims.
function fillTemplate(tpl: string, vault: any, inv: CRMInvestor) {
  return tpl
    .replace(/{{investor_name}}/g, inv.name.split(" ")[0])
    .replace(/{{firm_name}}/g, inv.organization || "your fund")
    .replace(/{{startup_name}}/g, vault.startup_name || "[your company]")
    .replace(/{{sector}}/g, vault.sector || "[your sector]")
    .replace(/{{elevator_pitch}}/g, vault.solution || "[what you do, in one line]")
    .replace(/{{traction_metric}}/g, vault.traction || "[your best number]")
    .replace(/{{round_size}}/g, vault.fundraising_ask || "[amount]")
    .replace(/{{founder_name}}/g, vault.founder_name || "[your name]")
    .replace(/{{specific_metric}}/g, "[what they asked for]")
    .replace(/{{milestone}}/g, "[your latest milestone]")
    .replace(/{{key_customer}}/g, "[a customer you can name]");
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
      <DialogContent className="max-w-md rounded-lg bg-card p-8">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-lg font-semibold">Add an investor</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">You can fill in the rest later.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="investor-crm-investor-name" className="text-xs font-semibold text-muted-foreground">Investor Name</label>
            <Input id="investor-crm-investor-name" required value={form.name} onChange={e => setForm(p => ({...p, name: e.target.value}))} placeholder="e.g. Sarah Jenkins" className="h-10 rounded-lg" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="investor-crm-organization-vc" className="text-xs font-semibold text-muted-foreground">Organization / VC</label>
              <Input id="investor-crm-organization-vc" value={form.organization} onChange={e => setForm(p => ({...p, organization: e.target.value}))} placeholder="e.g. Accel" className="h-10 rounded-lg" />
            </div>
            <div className="space-y-1">
              <label htmlFor="investor-crm-target-amount" className="text-xs font-semibold text-muted-foreground">Target Amount ($)</label>
              <Input id="investor-crm-target-amount" value={form.amount} onChange={e => setForm(p => ({...p, amount: e.target.value}))} placeholder="e.g. 250000" className="h-10 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="investor-crm-email" className="text-xs font-semibold text-muted-foreground">Email</label>
              <Input id="investor-crm-email" type="email" value={form.email} onChange={e => setForm(p => ({...p, email: e.target.value}))} placeholder="sarah@vc.com" className="h-10 rounded-lg" />
            </div>
            <div className="space-y-1">
              <label htmlFor="investor-crm-website" className="text-xs font-semibold text-muted-foreground">Website</label>
              <Input id="investor-crm-website" value={form.website} onChange={e => setForm(p => ({...p, website: e.target.value}))} placeholder="http://vc.com" className="h-10 rounded-lg" />
            </div>
          </div>
          <div className="space-y-1">
            <label htmlFor="investor-crm-pipeline-stage" className="text-xs font-semibold text-muted-foreground">Pipeline Stage</label>
            <select id="investor-crm-pipeline-stage" value={form.stageId} onChange={e => setForm(p => ({...p, stageId: e.target.value}))} className="w-full h-10 px-3 rounded-lg border border-border bg-background text-sm font-semibold">
              {stages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <Button type="submit" className="w-full h-10 rounded-lg font-semibold text-xs shadow-none mt-2">Save Investor</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const FIELD = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

export default function InvestorCRMPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { 
    stages, investors, moveInvestor, removeInvestor, updateInvestor, addStage, loaded, loadFailed, loadFromAPI, addInvestor,
    icp, loadICP, saveICP, triggerMatch, triggerVerify 
  } = useInvestorCRMStore();
  const [view, setView] = useUrlState<"board" | "list">("view", "board", ["board", "list"]);
  const [importing, setImporting] = useState(false);
  const [newStage, setNewStage] = useState<string | null>(null);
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
  const [searchQ, setSearchQ] = useDeviceSearch(CRM_SEARCH_KEY);
  const [activePathwayTab, setActivePathwayTab] = useState<"portco" | "direct" | "warm" | "history">("portco");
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


  // MyGee writes the first draft; if that fails, start from the plain template.
  const draftOutreach = async (type: "mail" | "linkedin") => {
    if (!selectedInvestor) return;
    const investor = selectedInvestor;
    setIsGeneratingOutreach(true);
    try {
      const res = await apiClient.post<{ forwardable_blurb?: string; linkedin_note?: string }>(`/crm/investors/${investor.id}/outreach`);
      const body = type === "mail" ? res.forwardable_blurb || res.linkedin_note : res.linkedin_note;
      setDraftBody(body || fillTemplate(OUTREACH_TEMPLATES[0].body, vaultData, investor));
    } catch {
      setDraftBody(fillTemplate(OUTREACH_TEMPLATES[0].body, vaultData, investor));
    } finally {
      setIsGeneratingOutreach(false);
    }
    setSelectedInvestor(null); // one dialog at a time
    setOutreachModal({ type, investor });
  };

  const confirmRemove = async (inv: { id: string; name: string }) => {
    const yes = await askConfirm({ title: `Remove ${inv.name} from your tracker?`, body: "Notes and drafts go with it.", action: "Remove" });
    if (yes) removeInvestor(inv.id);
    return yes;
  };

  return (
    <div className="space-y-6">
      {loadFailed && <LoadError what="your tracker" onRetry={() => void loadFromAPI()} />}

      <PageHeader tool="crm" title="Investor tracker" actions={
        <>
          <Button onClick={() => setShowAddInvestor(true)} >
            <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> Add investor
          </Button>
          <label className={cn("inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-border px-4 text-sm font-medium hover:bg-foreground/5 focus-within:ring-2 focus-within:ring-ring", importing && "opacity-60 pointer-events-none")} data-testid="crm-import">
            {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5 sm:h-4 sm:w-4 rotate-180" />} Import CSV
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importCsv(f); }} />
          </label>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="More tracker actions" data-testid="crm-more"><MoreVertical className="h-5 w-5" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem className="min-h-10 gap-2" onSelect={() => navigate("/investor-agent")}><UserPlus className="h-4 w-4" /> Find investors who fit</DropdownMenuItem>
              <DropdownMenuItem className="min-h-10 gap-2" onSelect={() => setShowUpdateWriter(true)}><Newspaper className="h-4 w-4" /> Write an investor update</DropdownMenuItem>
              <DropdownMenuItem className="min-h-10 gap-2" onSelect={() => setShowTemplates(true)}><Share2 className="h-4 w-4" /> Message templates</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      } />

      {/* ── Toolbar ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4 min-h-12">
        <div className="flex items-center gap-1">
          <Button variant={view === "board" ? "secondary" : "ghost"} size="sm" onClick={() => setView("board")} aria-pressed={view === "board"} className="h-10 gap-2">
            <Layout className="h-4 w-4" /> Board
          </Button>
          <Button variant={view === "list" ? "secondary" : "ghost"} size="sm" onClick={() => setView("list")} aria-pressed={view === "list"} className="h-10 gap-2">
            <List className="h-4 w-4" /> List
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Rank 3: ICP Profile Button */}
          <Button 
            variant={showICP ? "secondary" : "outline"} 
            size="sm" 
            className="h-10 gap-2"
            onClick={() => setShowICP(true)}
          >
            <Filter className="h-4 w-4" /> Who I'm looking for
          </Button>

          <Input
            placeholder="Search investors"
            value={searchQ}
            onChange={e => setSearchQ(e.target.value)}
            aria-label="Search investors"
            className="h-10 w-40 sm:w-56"
          />

          {/* Rank 5: Export CSV Pipeline */}
          <Button 
            variant="ghost" 
            size="sm" 
            className="h-10 gap-1.5"
            onClick={async () => {
              try {
                const res = await apiClient.get<Blob>("/crm/export", { responseType: "blob" as any });
                const url = window.URL.createObjectURL(new Blob([res as any]));
                const link = document.createElement('a');
                link.href = url;
                link.setAttribute('download', `VenturePrep_investor_tracker_${new Date().toISOString().slice(0, 10)}.csv`);
                document.body.appendChild(link);
                link.click();
                link.parentNode?.removeChild(link);
                toast({ title: "Tracker downloaded", description: "It's in your downloads as a CSV file." });
              } catch (e) {
                toast({ variant: "destructive", title: "Export failed", description: "Try again in a minute." });
              }
            }}
          >
            <Download className="h-4 w-4" /> Export CSV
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
                    <span className="font-sans text-xs font-semibold text-muted-foreground">
                      {stage.name}
                    </span>
                    <span className="text-xs text-muted-foreground bg-secondary px-2 py-0.5 rounded-full font-semibold">
                      {filteredInvestors(stage.id).length}
                    </span>
                  </div>
                  <button onClick={() => setShowAddInvestor(true)} aria-label="Add investor" className="flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary">
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-3 min-h-[300px] rounded-lg bg-secondary/30 p-2">
                  {filteredInvestors(stage.id).map((investor) => {
                    const nextAction = getNextAction(investor);
                    const days = daysSince(investor.lastContact);
                    return (
                      <motion.div layoutId={investor.id} key={investor.id} onClick={() => setSelectedInvestor(investor)}>
                        <Card className="p-4 cursor-pointer group relative border-border/60 transition-colors hover:border-foreground/30">
                          <div className="absolute top-0 right-0 p-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                                <Button aria-label="More actions" variant="ghost" size="icon" className="h-9 w-9">
                                  <MoreVertical className="h-3.5 w-3.5" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44 rounded-lg">
                                {stages.map(s => (
                                  <DropdownMenuItem key={s.id} onClick={(e) => { e.stopPropagation(); moveInvestor(investor.id, s.id); }}>
                                    Move to {s.name}
                                  </DropdownMenuItem>
                                ))}
                                <DropdownMenuItem className="text-red-500" onClick={(e) => { e.stopPropagation(); void confirmRemove(investor); }}>
                                  <Trash2 className="h-3.5 w-3.5 mr-2" /> Remove
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>

                          <div className="space-y-2.5">
                            <div>
                              <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5 mb-0.5">
                                <Building2 className="h-3 w-3" /> {investor.organization || "Independent"}
                              </p>
                              <h4 className="font-semibold text-sm leading-tight text-foreground truncate">{investor.name}</h4>
                            </div>

                            <div className="flex flex-wrap gap-1">
                              {investor.amount && (
                                <Badge variant="secondary" className="border-none text-xs py-0">
                                  {investor.amount}
                                </Badge>
                              )}

                              {/* Rank 1 Match Scorecard badge */}
                              {investor.relevanceScore != null && (
                                <Badge variant="outline" className={cn("border-none font-semibold text-xs py-0",
                                  investor.relevanceScore >= 80 ? "bg-green-500/10 text-green-500" :
                                  investor.relevanceScore >= 50 ? "bg-brand-500/10 text-brand-500" :
                                  "bg-red-500/10 text-red-500"
                                )}>
                                  {investor.relevanceScore}% Match
                                </Badge>
                              )}

                              {/* Rank 4 verification status badge */}
                              {investor.verificationStatus && investor.verificationStatus !== "unverified" && (
                                <Badge variant="outline" className={cn("border-none font-semibold text-xs py-0 shrink-0",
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
                              <p className="border-t border-border/60 pt-2 text-xs font-medium leading-snug">{nextAction}</p>
                            )}
                          </div>
                        </Card>
                      </motion.div>
                    );
                  })}

                  {filteredInvestors(stage.id).length === 0 && (
                    <p className="py-6 text-center text-xs text-muted-foreground">No investors here</p>
                  )}
                </div>
              </div>
            ))}

            <div className="w-[200px] shrink-0">
              {newStage === null ? (
                <Button variant="ghost" className="w-full text-muted-foreground" onClick={() => setNewStage("")}>
                  <Plus className="h-4 w-4 mr-1" /> Add stage
                </Button>
              ) : (
                <form className="space-y-2" onSubmit={(e) => {
                  e.preventDefault();
                  if (!newStage.trim()) return;
                  addStage(newStage.trim(), "#94a3b8");
                  setNewStage(null);
                }}>
                  <Label htmlFor="crm-new-stage">Stage name</Label>
                  <Input id="crm-new-stage" autoFocus value={newStage} onChange={(e) => setNewStage(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Escape") setNewStage(null); }} />
                  <div className="flex gap-2">
                    <Button type="submit" size="sm" disabled={!newStage.trim()}>Add</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setNewStage(null)}>Cancel</Button>
                  </div>
                </form>
              )}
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
              <p className="font-semibold">Track every investor you talk to</p>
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
                  <span className="text-xs font-semibold text-muted-foreground">{stage.name} ({stageInvs.length})</span>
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
                          <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                            <Building2 className="h-5 w-5 text-primary" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-foreground">{investor.name}</p>
                            <p className="text-xs text-muted-foreground">{investor.organization}</p>
                          </div>
                          {nextAction && (
                            <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-brand-400/10 border border-brand-400/20">
                              <AlertCircle className="h-3 w-3 text-brand-400 shrink-0" />
                              <span className="text-xs font-semibold text-brand-600 dark:text-brand-400">{nextAction}</span>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {investor.amount && <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-600 border-none font-semibold text-xs">{investor.amount}</Badge>}

                          {/* Relevance matching list badge */}
                          {investor.relevanceScore != null && (
                            <Badge variant="outline" className={cn("border-none font-semibold text-xs",
                              investor.relevanceScore >= 80 ? "bg-green-500/10 text-green-500" :
                              investor.relevanceScore >= 50 ? "bg-brand-500/10 text-brand-500" :
                              "bg-red-500/10 text-red-500"
                            )}>
                              {investor.relevanceScore}% Match
                            </Badge>
                          )}

                          {/* Deliverability list badge */}
                          {investor.verificationStatus && investor.verificationStatus !== "unverified" && (
                            <Badge variant="outline" className={cn("border-none font-semibold text-xs shrink-0",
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
        <DialogContent className="max-w-xl rounded-lg p-0 bg-card scrollbar-thin" aria-describedby={undefined}>
          {selectedInvestor && (
            <div className="flex flex-col">
              <div className="p-5 sm:p-6 space-y-6">
                <div className="pr-10 space-y-1">
                  <DialogTitle className="text-xl font-semibold break-words">{selectedInvestor.name}</DialogTitle>
                  <p className="text-sm text-muted-foreground flex flex-wrap items-center gap-x-2">
                    {selectedInvestor.organization}
                    {selectedInvestor.website && (
                      <a href={safeUrl(selectedInvestor.website)} target="_blank" rel="noreferrer" className="inline-flex min-h-8 items-center gap-1 underline underline-offset-2 hover:text-foreground">
                        Website <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button disabled={isGeneratingOutreach} onClick={() => void draftOutreach("mail")} data-testid="crm-draft-email">
                    {isGeneratingOutreach ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Mail className="h-4 w-4 mr-2" />}
                    {isGeneratingOutreach ? "Writing…" : "Draft an email"}
                  </Button>
                  <Button variant="outline" disabled={isGeneratingOutreach} onClick={() => void draftOutreach("linkedin")}>LinkedIn note</Button>
                  <Button variant="outline" disabled={isEnriching === selectedInvestor.id} onClick={() => handleEnrich(selectedInvestor)}>
                    {isEnriching === selectedInvestor.id ? "Looking…" : "Look up this fund"}
                  </Button>
                  <Button aria-label="Remove from tracker" title="Remove from tracker" size="icon" variant="ghost" className="ml-auto text-muted-foreground hover:text-destructive"
                    onClick={async () => { if (await confirmRemove(selectedInvestor)) setSelectedInvestor(null); }}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>

                {getNextAction(selectedInvestor) && (
                  <p className="rounded-md bg-secondary/60 px-3 py-2 text-sm"><span className="text-muted-foreground">Next: </span>{getNextAction(selectedInvestor)}</p>
                )}

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="crm-stage">Stage</Label>
                    <select id="crm-stage" value={selectedInvestor.stageId} className={FIELD}
                      onChange={(e) => { moveInvestor(selectedInvestor.id, e.target.value); setSelectedInvestor((p) => p ? { ...p, stageId: e.target.value } : p); }}>
                      {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="crm-follow-up">Follow up on</Label>
                    <input id="crm-follow-up" type="date" value={selectedInvestor.nextFollowUp ?? ""} className={FIELD} data-testid="crm-follow-up"
                      onChange={(e) => {
                        const v = e.target.value || undefined;
                        setSelectedInvestor({ ...selectedInvestor, nextFollowUp: v });
                        updateInvestor(selectedInvestor.id, { nextFollowUp: v ?? (null as unknown as undefined) });
                      }} />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex h-[14px] items-center justify-between gap-2">
                      <Label htmlFor="crm-email">Email</Label>
                      {selectedInvestor.email && (
                        <>
                          {selectedInvestor.verificationStatus && selectedInvestor.verificationStatus !== "unverified" ? (
                            <Badge variant="outline" className={cn("text-xs font-semibold py-0.5 px-2 border-none shrink-0",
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
                              className="text-xs font-semibold text-primary hover:underline underline-offset-2 shrink-0"
                            >
                              {verifyingId === selectedInvestor.id ? "Checking..." : "Verify"}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    <input id="crm-email" type="email" defaultValue={selectedInvestor.email} placeholder="name@fund.com" className={FIELD}
                      onBlur={(e) => updateInvestor(selectedInvestor.id, { email: e.target.value })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="crm-last-contact">Last contact</Label>
                    <input id="crm-last-contact" type="date" defaultValue={selectedInvestor.lastContact} className={FIELD}
                      onBlur={(e) => updateInvestor(selectedInvestor.id, { lastContact: e.target.value })} />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="investor-crm-notes">Notes</Label>
                    <textarea id="investor-crm-notes" rows={3} defaultValue={selectedInvestor.notes} placeholder="What you talked about, what they asked for"
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      onBlur={(e) => updateInvestor(selectedInvestor.id, { notes: e.target.value })} />
                  </div>
                </div>

                <div className="border-t pt-5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">How well they fit{selectedInvestor.relevanceScore != null && <span className="tabular-nums"> · {selectedInvestor.relevanceScore}%</span>}</h3>
                    {selectedInvestor.relevanceScore == null && (
                      <Button size="sm" variant="outline" disabled={matchingId === selectedInvestor.id}
                        onClick={async () => {
                          setMatchingId(selectedInvestor.id);
                          try {
                            const res = await triggerMatch(selectedInvestor.id);
                            setSelectedInvestor((p) => p ? { ...p, relevanceScore: res.relevanceScore, matchRationale: res.matchRationale } : p);
                          } catch (e) {
                            toast({ variant: "destructive", title: "Couldn't check the fit", description: (e as { detail?: string })?.detail || "Try again in a minute." });
                          } finally {
                            setMatchingId(null);
                          }
                        }}>
                        {matchingId === selectedInvestor.id && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
                        {matchingId === selectedInvestor.id ? "Reading your Vault…" : "Check the fit"}
                      </Button>
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground whitespace-pre-line">{selectedInvestor.matchRationale || "Compares what they invest in with the files in your Vault."}</p>
                </div>

                <Tabs className="border-t pt-5" value={activePathwayTab} onValueChange={(v) => setActivePathwayTab(v as typeof activePathwayTab)}>
                  <h3 className="font-semibold mb-1">Ways in</h3>
                  <TabsList>
                    <TabsTrigger value="portco">Founders they backed</TabsTrigger>
                    <TabsTrigger value="direct">Team</TabsTrigger>
                    <TabsTrigger value="warm">Introductions</TabsTrigger>
                    <TabsTrigger value="history">Calls</TabsTrigger>
                  </TabsList>
                  <TabsContent value={activePathwayTab} className="mt-4">
                  {/* Tab Contents */}
                  {activePathwayTab === "portco" && (
                    <div className="space-y-2">
                      <p className="text-sm text-muted-foreground">
                        A founder they've already backed can introduce you. That usually gets a better hearing than a cold pitch.
                      </p>
                      {(() => {
                        const portcos = (selectedInvestor.portfolioBenchmarks && selectedInvestor.portfolioBenchmarks.length > 0)
                          ? selectedInvestor.portfolioBenchmarks
                          : [];
                        // Only companies we have a record of: never made-up examples.
                        if (!portcos.length) return <p className="mt-2 text-sm text-muted-foreground">No portfolio companies on record for this investor yet. Press "Look up this fund" to look for them.</p>;
                        return portcos.map((p: any, idx: number) => {
                          const hookText = `Hi ${p.contact?.split(" ")[0] || "there"},\n\nI'm a founder building ${vaultData.startup_name || "a startup"}${vaultData.sector ? ` in ${vaultData.sector}` : ""}. We're raising, and I'd like to speak to ${selectedInvestor.organization || "a fund"}, who backed ${p.company}.\n\nCould I ask you one or two questions about working with them?\n\nBest,\n${vaultData.founder_name || "the team"}`;
                          return (
                            <div key={idx} className="flex flex-col gap-2 p-3 rounded-lg border bg-secondary/15 hover:border-accent/20 transition-all duration-200">
                              <div className="flex items-center justify-between">
                                <div>
                                  <span className="text-xs font-semibold text-foreground">{p.company}</span>
                                  <p className="text-xs text-muted-foreground">{p.contact} · {p.details || "Portfolio"}</p>
                                </div>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2.5 text-xs font-semibold hover:bg-accent/10 hover:text-accent border border-transparent hover:border-accent/10"
                                  onClick={() => {
                                    navigator.clipboard.writeText(hookText);
                                    toast({ title: "Message copied", description: "Paste it into LinkedIn or an email to the founder." });
                                  }}
                                >
                                  Copy message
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
                      <p className="text-sm text-muted-foreground">
                        If the partner doesn't reply, try an associate, analyst or scout: finding new companies is their job.
                      </p>
                      {(() => {
                        const directors = (selectedInvestor.scouts && selectedInvestor.scouts.length > 0)
                          ? selectedInvestor.scouts.map(s => ({ name: s.name, role: "Scout / Advisor", linkedin: s.linkedin }))
                          : selectedInvestor.primaryContact?.name
                            ? [{ name: selectedInvestor.primaryContact.name, role: selectedInvestor.primaryContact.role || "Contact", linkedin: selectedInvestor.primaryContact.linkedin }]
                            : [];
                        // Only people we have a record of: never made-up names.
                        if (!directors.length) return <p className="mt-2 text-sm text-muted-foreground">No one else on record at this fund yet. Press "Look up this fund" to look for their team.</p>;
                        return directors.map((d: any, idx: number) => {
                          const directHookText = `Dear ${d.name?.split(" ")[0] || "Partner"},\n\nI'm ${vaultData.founder_name || "a founder"}, CEO of ${vaultData.startup_name || "our company"} — we are building ${vaultData.solution || "a solution"} in the ${vaultData.sector || "tech"} sector.\n\nI'm writing because of your work at ${selectedInvestor.organization || "your fund"}. ${vaultData.traction ? `So far: ${vaultData.traction}. ` : ""}Would you be open to a short call?\n\nWarm regards,\n${vaultData.founder_name || "the founder"}`;
                          return (
                            <div key={idx} className="flex flex-col gap-2 p-3 rounded-lg border bg-secondary/15 hover:border-accent/20 transition-all duration-200">
                              <div className="flex items-center justify-between">
                                <div>
                                  <span className="text-xs font-semibold text-foreground">{d.name}</span>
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
                                    className="h-7 px-2.5 text-xs font-semibold hover:bg-accent/10 hover:text-accent border border-transparent hover:border-accent/10"
                                    onClick={() => {
                                      navigator.clipboard.writeText(directHookText);
                                      toast({ title: "Message copied", description: "Paste it into LinkedIn or an email." });
                                    }}
                                  >
                                    Copy message
                                  </Button>
                                </div>
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  )}

                  {activePathwayTab === "warm" && (
                    <div className="space-y-2">
                      <p className="text-sm text-muted-foreground">People on VenturePrep who may know this investor: founders in your cohort and advisors.</p>
                      {!selectedInvestor.investor_listing_id ? (
                        <div className="p-4 border border-dashed rounded-lg text-center bg-secondary/10 text-muted-foreground text-xs">
                          We can only look for introductions to investors in VenturePrep's records, and this one isn't there yet.
                        </div>
                      ) : loadingPaths ? (
                        <div className="py-6 flex items-center justify-center gap-2 text-xs text-muted-foreground animate-pulse">
                          <Loader2 className="h-4 w-4 animate-spin text-accent" /> Looking for introductions…
                        </div>
                      ) : connectionPaths.length === 0 ? (
                        <div className="p-4 border border-dashed rounded-lg text-center bg-secondary/10 text-muted-foreground text-xs">
                          No introductions found yet.
                        </div>
                      ) : (
                        <div className="space-y-3 pt-1">
                          {connectionPaths.map((p, idx) => (
                            <div key={idx} className="p-3 rounded-lg border bg-card/60 space-y-2.5 text-xs">
                              <div className="flex items-center justify-between">
                                <Badge variant="outline" className={cn("text-xs font-semibold ",
                                  p.type === "advisor_direct" || p.type === "peer_founder" ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/25" : "bg-blue-500/10 text-blue-500 border-blue-500/25"
                                )}>
                                  {p.type.replace("_", " ")}
                                </Badge>
                                <span className="text-xs text-muted-foreground font-semibold">Strength: {p.strength}</span>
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
                        <span className="text-xs text-muted-foreground font-semibold">Calls you logged</span>
                        <Button
                          size="sm"
                          onClick={() => setShowDebriefDialog(true)}
                          variant="outline"
                        >
                          Log a call
                        </Button>
                      </div>

                      {loadingInteractions ? (
                        <div className="py-6 flex items-center justify-center gap-2 text-xs text-muted-foreground animate-pulse">
                          <Loader2 className="h-4 w-4 animate-spin text-accent" /> Loading calls…
                        </div>
                      ) : interactions.length === 0 ? (
                        <div className="p-6 border border-dashed rounded-lg text-center bg-secondary/10 text-muted-foreground text-xs">
                          No calls logged yet.
                        </div>
                      ) : (
                        <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
                          {interactions.map((i: any) => (
                            <div key={i.id} className="p-3 rounded-lg border bg-card/60 space-y-1.5 text-xs">
                              <div className="flex justify-between items-center text-xs text-muted-foreground font-semibold">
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

                  </TabsContent>
                </Tabs>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Templates Dialog ── */}
      <Dialog open={showTemplates} onOpenChange={setShowTemplates}>
        <DialogContent aria-describedby={undefined} className="max-w-2xl rounded-lg p-0 bg-card">
          <div className="flex flex-col sm:flex-row sm:min-h-[520px]">
            <div className="sm:w-1/3 bg-secondary/30 border-b sm:border-b-0 sm:border-r border-border p-4 sm:p-6 space-y-2">
              <DialogTitle className="font-semibold text-sm text-primary mb-4 flex items-center gap-2">
                <MessageSquare className="h-4 w-4" /> Templates
              </DialogTitle>
              {OUTREACH_TEMPLATES.map((t, idx) => (
                <button aria-pressed={activeTemplateIdx === idx}
                  key={idx}
                  onClick={() => setActiveTemplateIdx(idx)}
                  className={cn("w-full text-left p-3 rounded-lg border-2 transition-all",
                    activeTemplateIdx === idx ? "border-primary/30 bg-background" : "border-transparent bg-background/50 hover:bg-background"
                  )}
                >
                  <p className="font-semibold text-xs leading-snug">{t.title}</p>
                </button>
              ))}
            </div>

            <div className="flex-1 min-w-0 p-4 sm:p-8 flex flex-col bg-card">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 sm:pr-8">
                <div>
                  <h3 className="text-xl font-semibold text-foreground">{OUTREACH_TEMPLATES[activeTemplateIdx].title}</h3>
                  {vaultData.startup_name
                    ? <p className="text-xs text-emerald-600 font-semibold">✓ Filled in from your Vault</p>
                    : <p className="text-xs text-muted-foreground">Add your company to Founder Vault to fill the blanks</p>
                  }
                </div>
                <Button size="sm" className={cn("rounded-lg font-semibold gap-2", copiedTemplate ? "bg-emerald-500 hover:bg-emerald-600 text-white" : "")}
                  onClick={() => copyTemplate(fillTemplate(OUTREACH_TEMPLATES[activeTemplateIdx].body, vaultData, selectedInvestor || { id: "", name: "Investor", organization: "Fund", stageId: "lead" }))}
                >
                  {copiedTemplate ? <CheckCircle className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedTemplate ? "Copied" : "Copy"}
                </Button>
              </div>

              <div className="space-y-3 flex-1">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-muted-foreground">Subject</p>
                  <div className="p-3 bg-muted rounded-lg font-semibold text-sm border border-border/50 text-foreground">
                    {fillTemplate(OUTREACH_TEMPLATES[activeTemplateIdx].subject, vaultData, selectedInvestor || { id: "", name: "Investor", organization: "Fund", stageId: "lead" })}
                  </div>
                </div>
                <div className="flex-1 flex flex-col space-y-1">
                  <p className="text-xs font-semibold text-muted-foreground">Body</p>
                  <pre className="flex-1 p-4 bg-muted/30 rounded-lg border-2 border-border/40 text-sm text-foreground/80 leading-relaxed whitespace-pre-wrap font-sans overflow-y-auto" style={{ maxHeight: "260px" }}>
                    {fillTemplate(OUTREACH_TEMPLATES[activeTemplateIdx].body, vaultData, selectedInvestor || { id: "", name: "Investor", organization: "Fund", stageId: "lead" })}
                  </pre>
                </div>
              </div>

              <div className="mt-4 flex items-start gap-3 p-3 bg-primary/5 border border-primary/20 rounded-lg">
                <Info className="h-4 w-4 text-primary shrink-0" />
                <p className="text-xs text-muted-foreground leading-normal">If someone you know can introduce you, ask them first. The investor's portfolio companies are a good place to look for a shared contact.</p>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Outreach Draft Modal ── */}
      <Dialog open={!!outreachModal} onOpenChange={() => setOutreachModal(null)}>
        <DialogContent className="max-w-2xl rounded-lg p-0 bg-card shadow-none" aria-describedby={undefined}>
          {outreachModal && (
            <div className="flex flex-col">
              <div className="border-b p-5 pr-12">
                <DialogTitle className="text-lg font-semibold">{outreachModal.type === "mail" ? "Draft email" : "LinkedIn message"}</DialogTitle>
                <p className="text-sm text-muted-foreground">To {outreachModal.investor.name}{outreachModal.investor.organization && ` · ${outreachModal.investor.organization}`}</p>
              </div>

              <div className="p-5 space-y-5">
                <div className="flex flex-wrap gap-4 items-center bg-secondary/20 p-4 rounded-lg border border-border/40">
                  <div className="flex flex-col gap-1.5 flex-1 min-w-[120px]">
                    <span className="text-xs font-semibold text-muted-foreground">Tone</span>
                    <select aria-label="Tone"
                      value={outreachTone} 
                      onChange={(e) => setOutreachTone(e.target.value)}
                      className="bg-card border border-border/40 text-xs rounded p-1.5 text-foreground focus:ring-accent"
                    >
                      <option value="direct">Direct</option>
                      <option value="casual">Friendly</option>
                      <option value="formal">Formal</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5 flex-1 min-w-[120px]">
                    <span className="text-xs font-semibold text-muted-foreground">Lead with</span>
                    <select aria-label="Key focus"
                      value={outreachFocus} 
                      onChange={(e) => setOutreachFocus(e.target.value)}
                      className="bg-card border border-border/40 text-xs rounded p-1.5 text-foreground focus:ring-accent"
                    >
                      <option value="traction">Traction</option>
                      <option value="product">Product</option>
                      <option value="team">Team</option>
                      <option value="vision">Market</option>
                    </select>
                  </div>
                  <Button
                    variant="outline"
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
                    className="mt-4"
                  >
                    {isRegeneratingOutreach ? "Writing..." : "Write it again"}
                  </Button>
                </div>

                <div className="space-y-2">
                  <label htmlFor="investor-crm-message" className="text-xs font-semibold text-muted-foreground">Message</label>
                  <textarea id="investor-crm-message"
                    className="w-full h-64 rounded-lg bg-secondary/20 border-2 border-transparent focus:border-primary/30 p-5 font-medium text-sm leading-relaxed outline-none resize-none text-foreground"
                    value={draftBody}
                    onChange={(e) => setDraftBody(e.target.value)}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex gap-2">
                    <Button variant="ghost" size="sm" className="rounded-lg h-10 px-4 font-semibold border-2 border-transparent hover:border-border text-foreground hover:bg-secondary/40" onClick={() => copyTemplate(draftBody)}>
                      {copiedTemplate ? <CheckCircle className="h-4 w-4 mr-2 text-emerald-500" /> : <Copy className="h-4 w-4 mr-2" />}
                      {copiedTemplate ? "Copied" : "Copy"}
                    </Button>
                    <Button 
                      variant="outline" 
                      size="sm" 
                      className="rounded-lg h-10 px-4 font-semibold border-2"
                      onClick={async () => {
                        try {
                          await apiClient.post("/crm/outreach-templates", {
                            name: `Customized Outreach for ${outreachModal.investor.organization}`,
                            channel: outreachModal.type === "mail" ? "email" : "linkedin",
                            body: draftBody
                          });
                          toast({ title: "Template saved", description: "Find it under Templates." });
                        } catch {
                          toast({ title: "Could not save template", variant: "destructive" });
                        }
                      }}
                    >
                      Save as template
                    </Button>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="ghost" className="rounded-lg font-semibold h-10" onClick={() => setOutreachModal(null)}>Cancel</Button>
                    <Button
                      className="gap-2"
                      onClick={() => {
                        if (outreachModal.type === "mail") {
                          window.open(`mailto:${outreachModal.investor.email || ""}?subject=${encodeURIComponent(`${vaultData.startup_name || "Introduction"}`)}&body=${encodeURIComponent(draftBody)}`);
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

      {/* ── Who I'm looking for Dialog ── */}
      <Dialog open={showICP} onOpenChange={setShowICP}>
        <DialogContent className="max-w-md rounded-lg p-8 bg-card">
          <DialogHeader className="mb-4">
            <DialogTitle className="text-2xl font-semibold flex items-center gap-2">
              Who I'm looking for
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              We compare each investor in your tracker with this.
            </DialogDescription>
          </DialogHeader>

          {icp ? (
            <div className="space-y-5">
              <div role="group" aria-label="Target Stages" className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground">Target Stages</p>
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
                        className={cn("px-3 py-1.5 rounded-full border text-xs font-semibold transition-all",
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
                <p className="text-xs font-semibold text-muted-foreground">Target Sectors</p>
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
                        className={cn("px-3 py-1.5 rounded-full border text-xs font-semibold transition-all",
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
                <p className="text-xs font-semibold text-muted-foreground">Target Geographies</p>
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
                        className={cn("px-3 py-1.5 rounded-full border text-xs font-semibold transition-all",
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
                  <label htmlFor="investor-crm-min-check" className="text-xs font-semibold text-muted-foreground">Smallest cheque ($)</label>
                  <input id="investor-crm-min-check"
                    type="number"
                    value={icp.minCheckSize || ""}
                    onChange={e => saveICP({ minCheckSize: Number(e.target.value) })}
                    placeholder="e.g. 50000"
                    className="w-full h-10 px-3 rounded-lg border border-border bg-secondary/20 text-xs font-semibold focus:outline-none focus:border-primary text-foreground"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="investor-crm-max-check" className="text-xs font-semibold text-muted-foreground">Largest cheque ($)</label>
                  <input id="investor-crm-max-check"
                    type="number"
                    value={icp.maxCheckSize || ""}
                    onChange={e => saveICP({ maxCheckSize: Number(e.target.value) })}
                    placeholder="e.g. 500000"
                    className="w-full h-10 px-3 rounded-lg border border-border bg-secondary/20 text-xs font-semibold focus:outline-none focus:border-primary text-foreground"
                  />
                </div>
              </div>

              <Button onClick={() => setShowICP(false)} className="w-full mt-2 font-semibold h-10 text-xs shadow-none">
                Done
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-10">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-xs text-muted-foreground mt-2">Loading…</p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Post-Call AI Debrief Dialog ── */}
      <Dialog open={showDebriefDialog} onOpenChange={setShowDebriefDialog}>
        <DialogContent className="max-w-lg rounded-lg p-8 bg-card">
          <DialogHeader className="mb-4">
            <DialogTitle className="text-2xl font-semibold flex items-center gap-2">
              Log a call
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Paste your notes or a transcript. MyGee picks out the next steps and saves them here.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label htmlFor="investor-crm-call-date" className="text-xs font-semibold text-muted-foreground">Call Date</label>
                <input id="investor-crm-call-date"
                  type="date"
                  value={debriefDate}
                  onChange={(e) => setDebriefDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-border bg-secondary/20 text-xs font-semibold text-foreground focus:outline-none focus:border-primary"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="investor-crm-duration" className="text-xs font-semibold text-muted-foreground">Duration (Minutes)</label>
                <input id="investor-crm-duration"
                  type="number"
                  value={debriefDuration}
                  onChange={(e) => setDebriefDuration(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-lg border border-border bg-secondary/20 text-xs font-semibold text-foreground focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="investor-crm-meeting-notes-transcript" className="text-xs font-semibold text-muted-foreground">Meeting Notes / Transcript</label>
              <textarea id="investor-crm-meeting-notes-transcript"
                value={debriefNotes}
                onChange={(e) => setDebriefNotes(e.target.value)}
                placeholder="Paste raw transcript or notes here..."
                className="w-full h-40 rounded-lg bg-secondary/20 border-2 border-transparent focus:border-primary/30 p-4 font-medium text-sm leading-relaxed outline-none resize-none text-foreground"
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
              className="w-full font-semibold h-12 text-black bg-accent hover:bg-accent/90 mt-2"
            >
              {isDebriefing ? "Reading your notes..." : "Log & Debrief call"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Investor Update Writer Dialog ── */}
      <Dialog open={showUpdateWriter} onOpenChange={setShowUpdateWriter}>
        <DialogContent className="max-w-4xl rounded-lg bg-card p-0" aria-describedby={undefined}>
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
      <DialogTitle className="shrink-0 border-b p-5 pr-12 text-lg font-semibold">Write an investor update</DialogTitle>

      <div className="flex-1 p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-6 bg-card">
        {/* Left Input */}
        <div className="space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <p className="text-xs font-semibold text-muted-foreground">What happened since the last update</p>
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
              <label htmlFor="investor-crm-tone-preferences" className="text-xs font-semibold text-muted-foreground">Tone Preferences</label>
              <select id="investor-crm-tone-preferences"
                value={tone}
                onChange={e => setTone(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-border bg-background text-xs font-semibold text-foreground"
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
            className="w-full h-10 rounded-lg font-semibold text-black bg-accent hover:bg-accent/90"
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
                className="flex-1 border border-dashed rounded-lg flex flex-col items-center justify-center text-center p-6 bg-secondary/5 border-border/60 h-full"
              >
                <div className="relative mb-4">
                  <div className="absolute inset-0 h-10 w-10 bg-accent/20 rounded-full animate-ping" />
                  <div className="relative h-10 w-10 bg-accent/10 border border-accent/40 rounded-full flex items-center justify-center text-accent">
                    <FileEdit className="h-5 w-5 animate-pulse" />
                  </div>
                </div>
                <h3 className="font-semibold text-sm mb-0.5">Synthesizing Updates</h3>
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
                    <span className="text-xs font-semibold text-muted-foreground">Subject</span>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => handleCopy(results.subject, "subj")}
                      className="h-6 w-6 hover:bg-accent/10 hover:text-accent"
                    >
                      {copiedKey === "subj" ? <Check className="h-3.5 w-3.5 text-accent" /> : <Copy className="h-3.5 w-3.5" />}
                    </Button>
                  </div>
                  <p className="text-xs font-semibold text-foreground">{results.subject}</p>
                </div>

                {/* Body */}
                <div className="flex-1 p-3 bg-secondary/15 rounded-lg border border-border/60 flex flex-col overflow-hidden">
                  <div className="flex justify-between items-center mb-1 shrink-0">
                    <span className="text-xs font-semibold text-muted-foreground">Body</span>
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
              <div className="flex-1 border border-dashed rounded-lg flex flex-col items-center justify-center text-center p-6 bg-secondary/5 border-border/60 h-full">
                <FileText className="h-6 w-6 text-muted-foreground/30 mb-2" />
                <h3 className="font-semibold text-xs mb-0.5">Update Preview</h3>
                <p className="text-xs text-muted-foreground max-w-[200px] leading-normal">
                  Fill in your milestones on the left and click generate to view your professional investor update.
                </p>
              </div>
            )}
          </AnimatePresence>
        </div>
      </div>
      <div className="bg-secondary/10 px-6 py-4 flex justify-end gap-3 border-t border-border shrink-0">
        <Button variant="ghost" onClick={onClose} className="h-9 text-xs font-semibold">Close</Button>
      </div>
    </div>
  );
}
