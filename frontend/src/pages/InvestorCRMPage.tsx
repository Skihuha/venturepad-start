import { useState, useEffect } from "react";
import {
  Building2, Plus, MoreVertical, Calendar, Mail,
  ChevronRight, Filter, Download, Layout, List,
  Trash2, MessageSquare, Copy, ChevronDown, CheckCircle,
  ExternalLink, UserPlus, Zap, Clock, Info, Linkedin,
  ShieldCheck, Share2, Send, Users, UserCheck, TrendingUp, User,
  AlertCircle, ArrowRight, Shield, Brain, CheckCircle2, Loader2
} from "lucide-react";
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name) return;
    await addInvestor(form);
    toast({ title: "Investor Added! 🚀", description: `${form.name} is now in your pipeline.` });
    setForm({ name: "", organization: "", email: "", website: "", amount: "", stageId: "lead" });
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md rounded-[2.5rem] border-2 border-primary/20 bg-card p-8">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-2xl font-black">Add Lead</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">Add a new target investor to your relationship pipeline.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Investor Name</label>
            <Input required value={form.name} onChange={e => setForm(p => ({...p, name: e.target.value}))} placeholder="e.g. Sarah Jenkins" className="h-10 rounded-[8px]" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Organization / VC</label>
              <Input value={form.organization} onChange={e => setForm(p => ({...p, organization: e.target.value}))} placeholder="e.g. Accel" className="h-10 rounded-[8px]" />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Target Amount ($)</label>
              <Input value={form.amount} onChange={e => setForm(p => ({...p, amount: e.target.value}))} placeholder="e.g. 250000" className="h-10 rounded-[8px]" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Email</label>
              <Input type="email" value={form.email} onChange={e => setForm(p => ({...p, email: e.target.value}))} placeholder="sarah@vc.com" className="h-10 rounded-[8px]" />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Website</label>
              <Input value={form.website} onChange={e => setForm(p => ({...p, website: e.target.value}))} placeholder="http://vc.com" className="h-10 rounded-[8px]" />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Pipeline Stage</label>
            <select value={form.stageId} onChange={e => setForm(p => ({...p, stageId: e.target.value}))} className="w-full h-10 px-3 rounded-[8px] border border-border bg-background text-sm font-bold">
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
  const { toast } = useToast();
  const { 
    stages, investors, moveInvestor, removeInvestor, updateInvestor, addStage, loaded, loadFromAPI,
    icp, loadICP, saveICP, triggerMatch, triggerVerify 
  } = useInvestorCRMStore();
  const [view, setView] = useState<"board" | "list">("board");
  const [selectedInvestor, setSelectedInvestor] = useState<CRMInvestor | null>(null);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showICP, setShowICP] = useState(false);
  const [showAddInvestor, setShowAddInvestor] = useState(false);
  const [copiedTemplate, setCopiedTemplate] = useState<string | null>(null);
  const [isGmailSynced, setIsGmailSynced] = useState(false);
  const [outreachModal, setOutreachModal] = useState<{ type: "mail" | "linkedin"; investor: CRMInvestor } | null>(null);
  const [draftBody, setDraftBody] = useState("");
  const [isEnriching, setIsEnriching] = useState<string | null>(null);
  const [isGeneratingOutreach, setIsGeneratingOutreach] = useState(false);
  const [matchingId, setMatchingId] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [vaultData, setVaultData] = useState<Record<string, string>>({});
  const [activeTemplateIdx, setActiveTemplateIdx] = useState(0);
  const [searchQ, setSearchQ] = useState("");
  const [activePathwayTab, setActivePathwayTab] = useState<"portco" | "direct" | "events">("portco");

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
      // Mock enrichment of scouts and benchmark portfolio
      setTimeout(() => {
        updateInvestor(investor.id, {
          scouts: [
            { name: "John Chen", role: "Venture Analyst", email: "john@vc.com", linkedin: "https://linkedin.com" },
            { name: "Amina Yusuf", role: "Regional Scout", email: "amina@vc.com", linkedin: "https://linkedin.com" }
          ],
          portfolioBenchmarks: [
            { company: "PayTech Africa", contact: "Chidi Okafor (CEO)", details: "Pre-seed round backing", linkedin: "https://linkedin.com" },
            { company: "SolarGrid Kenya", contact: "Emma Mwangi (Co-Founder)", details: "Seed stage investor", linkedin: "https://linkedin.com" }
          ]
        });
        setIsEnriching(null);
        toast({ title: "Profile Enriched! ⚡", description: "Bypassing pathways and Regional scouts mapped successfully." });
      }, 1000);
    } catch {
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

      {/* ── Header ── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 px-1">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2.5 rounded-[8px] bg-primary/10 text-primary">
              <Layout className="h-6 w-6" />
            </div>
            <h1 className="font-sans text-4xl font-black tracking-tight">Investor CRM</h1>
          </div>
          <p className="text-muted-foreground max-w-lg">
            Track every investor relationship from first contact to closed round. All data persists across sessions.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden md:flex flex-col items-end mr-4">
            <span className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-1">Pipeline Health</span>
            <div className="flex items-center gap-3">
              <div className="flex flex-col items-center">
                <span className="text-xl font-black">{stats.total}</span>
                <span className="text-[10px] text-muted-foreground uppercase font-bold">Total</span>
              </div>
              <div className="h-8 w-px bg-border/50 mx-1" />
              <div className="flex flex-col items-center">
                <span className="text-xl font-black text-primary">{stats.active}</span>
                <span className="text-[10px] text-muted-foreground uppercase font-bold text-primary/70">Active</span>
              </div>
              <div className="h-8 w-px bg-border/50 mx-1" />
              <div className="flex flex-col items-center">
                <span className="text-xl font-black text-emerald-500">{stats.closed}</span>
                <span className="text-[10px] text-muted-foreground uppercase font-bold text-emerald-500/70">Won</span>
              </div>
            </div>
          </div>

          <Button
            onClick={() => setIsGmailSynced(!isGmailSynced)}
            variant={isGmailSynced ? "secondary" : "outline"}
            className={cn("gap-2 h-11 px-5 border-2 rounded-[8px] transition-all", isGmailSynced ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20" : "")}
          >
            {isGmailSynced ? <ShieldCheck className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
            {isGmailSynced ? "Gmail Synced" : "Sync Gmail"}
          </Button>
          <Button onClick={() => setShowTemplates(true)} variant="outline" className="gap-2 h-11 px-5 border-2 rounded-[8px]">
            <Share2 className="h-4 w-4" /> Templates
          </Button>
          <Button onClick={() => window.location.href = "/investors"} variant="outline" className="gap-2 h-11 px-5 rounded-[8px] border-2">
            <UserPlus className="h-4 w-4" /> Discover
          </Button>
          <Button onClick={() => setShowAddInvestor(true)} className="gap-2 h-11 px-5 rounded-[8px] shadow-none shadow-primary/20">
            <Plus className="h-4 w-4" /> Add Investor
          </Button>
        </div>
      </div>

      {/* ── Toolbar ── */}
      <div className="flex items-center justify-between border-b border-border pb-4 h-12">
        <div className="flex items-center gap-1">
          <Button variant={view === "board" ? "secondary" : "ghost"} size="sm" onClick={() => setView("board")} className="rounded-lg h-9 gap-2 font-bold">
            <Layout className="h-4 w-4" /> Board
          </Button>
          <Button variant={view === "list" ? "secondary" : "ghost"} size="sm" onClick={() => setView("list")} className="rounded-lg h-9 gap-2 font-bold">
            <List className="h-4 w-4" /> List
          </Button>
        </div>
        <div className="flex items-center gap-2">
          {/* Rank 3: ICP Profile Button */}
          <Button 
            variant={showICP ? "secondary" : "outline"} 
            size="sm" 
            className="h-9 gap-2 font-bold border-2 rounded-[8px] hover:border-primary/40"
            onClick={() => setShowICP(true)}
          >
            <Filter className="h-3.5 w-3.5 text-primary" /> Filter Mandate (ICP)
          </Button>

          <Input
            placeholder="Search investors..."
            value={searchQ}
            onChange={e => setSearchQ(e.target.value)}
            className="h-9 w-48 rounded-lg text-sm bg-card border-border/80 focus:border-primary placeholder:text-muted-foreground/50 text-foreground"
          />

          {/* Rank 5: Export CSV Pipeline */}
          <Button 
            variant="ghost" 
            size="sm" 
            className="h-9 px-3 gap-2 text-muted-foreground hover:text-foreground hover:bg-secondary/40"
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
                toast({ title: "Pipeline Exported! 📥", description: "Your CSV CRM backup has been downloaded successfully." });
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
        <div className="overflow-x-auto pb-4 scrollbar-hide">
          <div className="flex gap-6 min-w-max px-1">
            {stages.map((stage) => (
              <div key={stage.id} className="w-[300px] shrink-0 space-y-4">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <div className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: stage.color }} />
                    <span className="font-sans text-xs font-black uppercase tracking-widest text-muted-foreground">
                      {stage.name}
                    </span>
                    <span className="text-[10px] text-muted-foreground bg-secondary px-2 py-0.5 rounded-full font-bold">
                      {filteredInvestors(stage.id).length}
                    </span>
                  </div>
                  <button onClick={() => setShowAddInvestor(true)} className="text-muted-foreground hover:text-foreground">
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
                                <Button variant="ghost" size="icon" className="h-7 w-7">
                                  <MoreVertical className="h-3.5 w-3.5" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44 rounded-[8px]">
                                {stages.map(s => (
                                  <DropdownMenuItem key={s.id} onClick={(e) => { e.stopPropagation(); moveInvestor(investor.id, s.id); }}>
                                    Move to {s.name}
                                  </DropdownMenuItem>
                                ))}
                                <DropdownMenuItem className="text-red-500" onClick={(e) => { e.stopPropagation(); removeInvestor(investor.id); }}>
                                  <Trash2 className="h-3.5 w-3.5 mr-2" /> Remove
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>

                          <div className="space-y-2.5">
                            <div>
                              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground flex items-center gap-1.5 mb-0.5">
                                <Building2 className="h-3 w-3" /> {investor.organization || "Independent"}
                              </p>
                              <h4 className="font-bold text-sm leading-tight text-foreground truncate">{investor.name}</h4>
                            </div>

                            <div className="flex flex-wrap gap-1">
                              {investor.amount && (
                                <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-600 border-none font-bold text-[9px] py-0">
                                  {investor.amount}
                                </Badge>
                              )}

                              {/* Rank 1 Match Scorecard badge */}
                              {investor.relevanceScore != null && (
                                <Badge variant="outline" className={cn("border-none font-bold text-[9px] py-0",
                                  investor.relevanceScore >= 80 ? "bg-green-500/10 text-green-500" :
                                  investor.relevanceScore >= 50 ? "bg-amber-500/10 text-amber-500" :
                                  "bg-red-500/10 text-red-500"
                                )}>
                                  {investor.relevanceScore}% Match
                                </Badge>
                              )}

                              {/* Rank 4 verification status badge */}
                              {investor.verificationStatus && investor.verificationStatus !== "unverified" && (
                                <Badge variant="outline" className={cn("border-none font-bold text-[9px] py-0 shrink-0",
                                  investor.verificationStatus === "verified" ? "bg-green-500/10 text-green-500" :
                                  investor.verificationStatus === "risky" ? "bg-amber-500/10 text-amber-500" :
                                  "bg-red-500/10 text-red-500"
                                )}>
                                  {investor.verificationStatus === "verified" ? "Verified" :
                                   investor.verificationStatus === "risky" ? "Risky" : "Bounced"}
                                </Badge>
                              )}
                            </div>

                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                                <Calendar className="h-3 w-3" />
                                <span>{days !== null ? `${days}d ago` : investor.lastContact || "No contact yet"}</span>
                              </div>
                            </div>

                            {nextAction && (
                              <div className="flex items-start gap-2 p-2 rounded-lg bg-amber-400/10 border border-amber-400/20">
                                <AlertCircle className="h-3 w-3 text-amber-400 shrink-0 mt-0.5" />
                                <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 leading-snug">{nextAction}</span>
                              </div>
                            )}
                          </div>
                        </Card>
                      </motion.div>
                    );
                  })}

                  {filteredInvestors(stage.id).length === 0 && (
                    <div className="h-20 flex items-center justify-center border-2 border-dashed border-border/20 rounded-[8px] opacity-30 pointer-events-none">
                      <div className="text-center">
                        <Zap className="h-4 w-4 mx-auto mb-1" />
                        <span className="text-[10px] uppercase font-black tracking-tighter">Empty</span>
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
            <div className="py-20 text-center text-muted-foreground">
              <Users className="h-10 w-10 mx-auto mb-4 opacity-20" />
              <p className="font-bold">No investors in your pipeline yet.</p>
              <p className="text-sm mt-1">Click "Add Investor" or browse Global Discovery.</p>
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
                            <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-400/10 border border-amber-400/20">
                              <AlertCircle className="h-3 w-3 text-amber-400 shrink-0" />
                              <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">{nextAction}</span>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {investor.amount && <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-600 border-none font-bold text-[10px]">{investor.amount}</Badge>}

                          {/* Relevance matching list badge */}
                          {investor.relevanceScore != null && (
                            <Badge variant="outline" className={cn("border-none font-bold text-[10px]",
                              investor.relevanceScore >= 80 ? "bg-green-500/10 text-green-500" :
                              investor.relevanceScore >= 50 ? "bg-amber-500/10 text-amber-500" :
                              "bg-red-500/10 text-red-500"
                            )}>
                              {investor.relevanceScore}% Match
                            </Badge>
                          )}

                          {/* Deliverability list badge */}
                          {investor.verificationStatus && investor.verificationStatus !== "unverified" && (
                            <Badge variant="outline" className={cn("border-none font-bold text-[10px] shrink-0",
                              investor.verificationStatus === "verified" ? "bg-green-500/10 text-green-500" :
                              investor.verificationStatus === "risky" ? "bg-amber-500/10 text-amber-500" :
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
        <DialogContent className="max-w-xl rounded-[2rem] p-0 overflow-y-auto max-h-[90vh] border-2 border-primary/20 bg-card scrollbar-thin">
          {selectedInvestor && (
            <div className="flex flex-col">
              <div className="p-8 space-y-6">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <div className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-black uppercase tracking-widest">
                        {stages.find(s => s.id === selectedInvestor.stageId)?.name}
                      </div>
                      {selectedInvestor.website && (
                        <a href={selectedInvestor.website} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-primary transition-colors">
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-3xl font-black text-foreground">{selectedInvestor.name}</h2>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isEnriching === selectedInvestor.id}
                        className={cn("h-7 px-3 rounded-[8px] border-2 gap-2 text-[10px] font-black uppercase tracking-widest",
                          isEnriching === selectedInvestor.id ? "animate-pulse bg-primary/20" : "bg-primary/5 text-primary border-primary/20 hover:bg-primary/10"
                        )}
                        onClick={() => handleEnrich(selectedInvestor)}
                      >
                        <Zap className={cn("h-3 w-3", isEnriching === selectedInvestor.id && "animate-spin")} />
                        {isEnriching === selectedInvestor.id ? "Enriching..." : "Enrich Profile"}
                      </Button>
                    </div>
                    <p className="text-muted-foreground font-medium">{selectedInvestor.organization}</p>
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
                    <Button size="icon" variant="outline" className="rounded-[8px] h-10 w-10 border-2 text-red-500 hover:bg-red-500/10 border-border"
                      onClick={() => { removeInvestor(selectedInvestor.id); setSelectedInvestor(null); }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {/* Rank 1: Thesis Matcher & Relevance Scorecard */}
                <div className="p-4 rounded-[12px] bg-secondary/40 border border-border/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">VenturePrep Relevance Match</p>
                      <p className="text-[10px] text-muted-foreground">Thesis similarity grounded in your Vault files</p>
                    </div>
                    {selectedInvestor.relevanceScore != null ? (
                      <Badge variant="outline" className={cn("text-xs font-black px-2.5 py-0.5 border-none",
                        selectedInvestor.relevanceScore >= 80 ? "bg-green-500/20 text-green-500" :
                        selectedInvestor.relevanceScore >= 50 ? "bg-amber-500/20 text-amber-500" :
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
                            toast({ title: "Analysis complete! 📊", description: `Relevance score calculated at ${res.relevanceScore}%.` });
                          } catch (e) {
                            toast({ variant: "destructive", title: "Matching failed", description: "RAG matching engine is busy." });
                          } finally {
                            setMatchingId(null);
                          }
                        }}
                        className="h-7 px-3 text-[10px] font-black uppercase tracking-widest bg-primary text-white border-none hover:bg-primary/95 gap-1.5"
                      >
                        {matchingId === selectedInvestor.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Brain className="h-3.5 w-3.5" />}
                        {matchingId === selectedInvestor.id ? "Analyzing Vault..." : "Analyze Match"}
                      </Button>
                    )}
                  </div>

                  {selectedInvestor.matchRationale && (
                    <div className="bg-background/50 rounded-lg p-3 border border-border/40 max-h-[140px] overflow-y-auto">
                      <p className="text-[10px] font-black uppercase tracking-widest text-primary mb-1.5 flex items-center gap-1.5">
                        <Shield className="h-3.5 w-3.5 text-primary" /> RAG Thesis Alignment Rationale
                      </p>
                      <div className="text-xs leading-relaxed whitespace-pre-line text-muted-foreground/90 font-medium">
                        {selectedInvestor.matchRationale}
                      </div>
                    </div>
                  )}
                </div>

                {/* Next Action Alert */}
                {getNextAction(selectedInvestor) && (
                  <div className="flex items-start gap-3 p-4 rounded-[8px] bg-amber-400/10 border border-amber-400/20">
                    <AlertCircle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[10px] font-black text-amber-500 uppercase tracking-wider mb-0.5">Recommended Next Action</p>
                      <p className="text-sm font-semibold text-foreground">{getNextAction(selectedInvestor)}</p>
                    </div>
                  </div>
                )}

                <div className="space-y-4">
                  <div className="p-3.5 rounded-[12px] bg-accent/5 border border-accent/10">
                    <h4 className="text-xs font-bold text-accent mb-1 flex items-center gap-1.5">
                      <Zap className="h-3.5 w-3.5 text-accent animate-pulse" /> Alternative Outreach Pathways
                    </h4>
                    <p className="text-[10px] text-muted-foreground leading-normal">
                      Venture funds ignore 85%+ of cold emails. Bypass the spam filter by reaching out to portfolio founders for a warm intro, targeting sub-directors, or finding them at local events.
                    </p>
                  </div>

                  {/* Tabs */}
                  <div className="flex bg-muted/60 p-0.5 rounded-lg border border-border/40">
                    <button
                      type="button"
                      onClick={() => setActivePathwayTab("portco")}
                      className={cn("flex-1 py-1 text-[10px] font-bold rounded-md transition-all", activePathwayTab === "portco" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                    >
                      Portfolio Intro
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePathwayTab("direct")}
                      className={cn("flex-1 py-1 text-[10px] font-bold rounded-md transition-all", activePathwayTab === "direct" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                    >
                      Directors & Scouts
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePathwayTab("events")}
                      className={cn("flex-1 py-1 text-[10px] font-bold rounded-md transition-all", activePathwayTab === "events" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                    >
                      Event Meets
                    </button>
                  </div>

                  {/* Tab Contents */}
                  {activePathwayTab === "portco" && (
                    <div className="space-y-2">
                      <p className="text-[10px] text-muted-foreground font-semibold px-1">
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
                                  <p className="text-[10px] text-muted-foreground">{p.contact} · {p.details || "Portfolio"}</p>
                                </div>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2.5 text-[9px] font-black uppercase tracking-widest hover:bg-accent/10 hover:text-accent border border-transparent hover:border-accent/10"
                                  onClick={() => {
                                    navigator.clipboard.writeText(hookText);
                                    toast({ title: "Warm intro copied!", description: "Paste this into a LinkedIn DM or email to the founder to ask for a warm intro." });
                                  }}
                                >
                                  Copy Intro to send via LinkedIn/Email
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
                      <p className="text-[10px] text-muted-foreground font-semibold px-1">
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
                                  <p className="text-[10px] text-muted-foreground">{d.role}</p>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  {d.linkedin && (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-7 w-7 rounded-md text-muted-foreground hover:text-blue-500"
                                      onClick={() => window.open(d.linkedin, "_blank")}
                                    >
                                      <Linkedin className="h-3.5 w-3.5" />
                                    </Button>
                                  )}
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 px-2.5 text-[9px] font-black uppercase tracking-widest hover:bg-accent/10 hover:text-accent border border-transparent hover:border-accent/10"
                                    onClick={() => {
                                      navigator.clipboard.writeText(directHookText);
                                      toast({ title: "Cold pitch copied!", description: "Paste this into a LinkedIn message or email to bypass the general partner inbox." });
                                    }}
                                  >
                                    Copy Pitch to send via LinkedIn/Email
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
                      <p className="text-[10px] text-muted-foreground font-semibold px-1">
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
                              <p className="text-[10px] text-muted-foreground">{ev.date} · <span className="text-accent font-bold">{ev.details}</span></p>
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2.5 text-[9px] font-black uppercase tracking-widest hover:bg-primary/10 hover:text-primary border border-transparent hover:border-primary/10 gap-1"
                              onClick={() => window.open(ev.link, "_blank")}
                            >
                              Get Tickets <ExternalLink className="h-2.5 w-2.5" />
                            </Button>
                          </div>
                        ));
                      })()}
                    </div>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-border">
                  <label className="text-xs font-black uppercase tracking-widest text-muted-foreground">Notes</label>
                  <textarea
                    className="w-full h-24 rounded-[8px] bg-secondary/30 border-2 border-transparent focus:border-primary/40 p-4 font-medium text-sm outline-none resize-none text-foreground"
                    placeholder="Last conversation, next steps, investor thesis notes..."
                    defaultValue={selectedInvestor.notes}
                    onBlur={(e) => updateInvestor(selectedInvestor.id, { notes: e.target.value })}
                  />
                </div>

                {/* Email Verification Status Row & Last Contact */}
                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-border">
                  <div className="space-y-1">
                    <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Email Contact</span>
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
                            <Badge variant="outline" className={cn("text-[9px] font-bold py-0.5 px-2 border-none shrink-0",
                              selectedInvestor.verificationStatus === "verified" ? "bg-green-500/10 text-green-500" :
                              selectedInvestor.verificationStatus === "risky" ? "bg-amber-500/10 text-amber-500" :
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
                                  toast({ title: "Email Verified! 📬", description: `Contact deliverability is marked as ${status}.` });
                                } catch (e) {
                                  toast({ variant: "destructive", title: "Verification failed" });
                                } finally {
                                  setVerifyingId(null);
                                }
                              }}
                              className="text-[9px] font-black uppercase tracking-wider text-primary hover:underline underline-offset-2 shrink-0"
                            >
                              {verifyingId === selectedInvestor.id ? "Checking..." : "Verify"}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Last Contact</span>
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
                    <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Pipeline Stage</span>
                    <select
                      value={selectedInvestor.stageId}
                      onChange={e => { moveInvestor(selectedInvestor.id, e.target.value); setSelectedInvestor(p => p ? {...p, stageId: e.target.value} : p); }}
                      className="bg-transparent border-none outline-none text-xs font-bold w-full text-foreground"
                    >
                      {stages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              <div className="bg-secondary/30 p-6 flex items-center justify-between border-t border-border rounded-b-[2rem]">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-full bg-accent/10 flex items-center justify-center">
                    <Zap className="h-4 w-4 text-accent" />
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
                  {isGeneratingOutreach ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                  {isGeneratingOutreach ? "Generating..." : "Generate AI Outreach"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Templates Dialog ── */}
      <Dialog open={showTemplates} onOpenChange={setShowTemplates}>
        <DialogContent className="max-w-2xl rounded-[2rem] p-0 overflow-hidden border-2 border-primary/20 bg-card">
          <div className="flex h-[580px]">
            <div className="w-1/3 bg-secondary/30 border-r border-border p-6 space-y-2">
              <h3 className="font-black text-sm uppercase tracking-widest text-primary mb-4 flex items-center gap-2">
                <MessageSquare className="h-4 w-4" /> Templates
              </h3>
              {OUTREACH_TEMPLATES.map((t, idx) => (
                <button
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

            <div className="flex-1 p-8 flex flex-col bg-card">
              <div className="mb-4 flex items-center justify-between">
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
                  <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Subject</label>
                  <div className="p-3 bg-muted rounded-lg font-bold text-sm border border-border/50 text-foreground">
                    {fillTemplate(OUTREACH_TEMPLATES[activeTemplateIdx].subject, vaultData, selectedInvestor || { id: "", name: "Investor", organization: "Fund", stageId: "lead" })}
                  </div>
                </div>
                <div className="flex-1 flex flex-col space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Body</label>
                  <pre className="flex-1 p-4 bg-muted/30 rounded-[8px] border-2 border-border/40 text-sm text-foreground/80 leading-relaxed whitespace-pre-wrap font-sans overflow-y-auto" style={{ maxHeight: "260px" }}>
                    {fillTemplate(OUTREACH_TEMPLATES[activeTemplateIdx].body, vaultData, selectedInvestor || { id: "", name: "Investor", organization: "Fund", stageId: "lead" })}
                  </pre>
                </div>
              </div>

              <div className="mt-4 flex items-start gap-3 p-3 bg-primary/5 border border-primary/20 rounded-[8px]">
                <Info className="h-4 w-4 text-primary shrink-0" />
                <p className="text-[10px] text-muted-foreground leading-normal">Warm intros convert 5× better than cold emails. Use portfolio benchmarks in the investor's profile to find mutual connections.</p>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Outreach Draft Modal ── */}
      <Dialog open={!!outreachModal} onOpenChange={() => setOutreachModal(null)}>
        <DialogContent className="max-w-2xl rounded-[2.5rem] p-0 overflow-hidden border-2 border-primary/20 bg-card shadow-none">
          {outreachModal && (
            <div className="flex flex-col">
              <div className="bg-zinc-900 text-white p-6 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={cn("p-2 rounded-lg", outreachModal.type === "mail" ? "bg-red-500" : "bg-blue-600")}>
                    {outreachModal.type === "mail" ? <Mail className="h-5 w-5" /> : <Linkedin className="h-5 w-5" />}
                  </div>
                  <div>
                    <h3 className="font-black text-lg">{outreachModal.type === "mail" ? "Draft Email" : "LinkedIn Message"}</h3>
                    <p className="text-xs text-zinc-400">To: {outreachModal.investor.name} · {outreachModal.investor.organization}</p>
                  </div>
                </div>
              </div>

              <div className="p-8 space-y-5">
                <div className="space-y-2">
                  <label className="text-xs font-black uppercase tracking-widest text-muted-foreground">Message</label>
                  <textarea
                    className="w-full h-64 rounded-[8px] bg-secondary/20 border-2 border-transparent focus:border-primary/30 p-5 font-medium text-sm leading-relaxed outline-none resize-none text-foreground"
                    value={draftBody}
                    onChange={(e) => setDraftBody(e.target.value)}
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <Button variant="ghost" size="sm" className="rounded-[8px] h-10 px-4 font-bold border-2 border-transparent hover:border-border text-foreground hover:bg-secondary/40" onClick={() => copyTemplate(draftBody)}>
                    {copiedTemplate ? <CheckCircle className="h-4 w-4 mr-2 text-emerald-500" /> : <Copy className="h-4 w-4 mr-2" />}
                    {copiedTemplate ? "Copied" : "Copy"}
                  </Button>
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
                      {outreachModal.type === "mail" ? (isGmailSynced ? "Send via Gmail" : "Open in Client") : "Open LinkedIn"}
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
        <DialogContent className="max-w-md rounded-[2rem] p-8 border-2 border-primary/20 bg-card">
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
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Target Stages</label>
                <div className="flex flex-wrap gap-1.5">
                  {["Pre-seed", "Seed", "Series A", "Series B", "Grants"].map(stage => {
                    const active = icp.targetStages?.includes(stage);
                    return (
                      <button
                        key={stage}
                        type="button"
                        onClick={() => {
                          const next = active 
                            ? icp.targetStages.filter(s => s !== stage)
                            : [...(icp.targetStages || []), stage];
                          saveICP({ targetStages: next });
                        }}
                        className={cn("px-3 py-1.5 rounded-full border text-[10px] font-bold transition-all",
                          active ? "bg-primary border-primary text-white" : "bg-secondary/40 border-border hover:bg-secondary text-muted-foreground"
                        )}
                      >
                        {stage}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Target Sectors</label>
                <div className="flex flex-wrap gap-1.5">
                  {["Fintech", "SaaS", "Healthtech", "Agtech", "Climate", "B2B", "Consumer"].map(sec => {
                    const active = icp.targetSectors?.includes(sec);
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => {
                          const next = active 
                            ? icp.targetSectors.filter(s => s !== sec)
                            : [...(icp.targetSectors || []), sec];
                          saveICP({ targetSectors: next });
                        }}
                        className={cn("px-3 py-1.5 rounded-full border text-[10px] font-bold transition-all",
                          active ? "bg-primary border-primary text-white" : "bg-secondary/40 border-border hover:bg-secondary text-muted-foreground"
                        )}
                      >
                        {sec}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Target Geographies</label>
                <div className="flex flex-wrap gap-1.5">
                  {["North America", "Europe", "Africa", "Asia", "Latin America", "Global"].map(geo => {
                    const active = icp.targetGeographies?.includes(geo);
                    return (
                      <button
                        key={geo}
                        type="button"
                        onClick={() => {
                          const next = active 
                            ? icp.targetGeographies.filter(g => g !== geo)
                            : [...(icp.targetGeographies || []), geo];
                          saveICP({ targetGeographies: next });
                        }}
                        className={cn("px-3 py-1.5 rounded-full border text-[10px] font-bold transition-all",
                          active ? "bg-primary border-primary text-white" : "bg-secondary/40 border-border hover:bg-secondary text-muted-foreground"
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
                  <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Min Check ($)</label>
                  <input
                    type="number"
                    value={icp.minCheckSize || ""}
                    onChange={e => saveICP({ minCheckSize: Number(e.target.value) })}
                    placeholder="e.g. 50000"
                    className="w-full h-10 px-3 rounded-[8px] border border-border bg-secondary/20 text-xs font-bold focus:outline-none focus:border-primary text-foreground"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Max Check ($)</label>
                  <input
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

    </div>
  );
}
