import { useState, useEffect, useRef } from "react";
import { 
  Building2, 
  Target, 
  TrendingUp, 
  Globe, 
  Users, 
  Cpu, 
  Save, 
  Zap, 
  Database,
  Search,
  CheckCircle2,
  FileText,
  Upload,
  Plus,
  Trash2,
  Loader2,
  Info,
  ShieldCheck,
  FileCode,
  FileSpreadsheet,
  X,
  ChevronRight,
  BrainCircuit,
  Sparkles
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useAuthStore } from "@/stores/auth-store";
import { cn } from "@/lib/utils";

interface VaultFile {
  id: string;
  filename: string;
  file_type: string;
  file_size: number;
  category: string;
  created_at: string;
}

interface Intelligence {
  summary: string;
  findings: string[];
  confidence: number;
  auto_populated?: string[];
}

/**
 * Founder Vault
 * -------------
 * Centralized knowledge repository for the founder. 
 * Provides a "Claude Projects" style experience with AI extraction.
 */
export default function FounderVaultPage() {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [extracting, setExtracting] = useState<string | null>(null);
  
  const { user } = useAuthStore();
  const [profile, setProfile] = useState({
    startup_name: "",
    sector: user?.sector || "",
    stage: user?.stage || "",
    full_name: user?.full_name || "",
    country: user?.country || "",
  });

  const [dna, setDna] = useState({
    problem: "",
    solution: "",
    target_market: "",
    business_model: "",
    traction: "",
    revenue_monthly: null as number | null,
    growth_rate: "",
    team: "",
    fundraising_ask_usd: null as number | null,
    use_of_funds: "",
    geography: "",
    startup_name: "",
    sector: "",
  });

  const [voice, setVoice] = useState({
    tone: "balanced",
    style: "direct",
    formality: "medium",
    sentence_length: "medium", // short | medium | long
    narrative_style: "technocrat", // tech | storyteller | visionary
    jargon_frequency: "medium", // low | medium | high
    confidence_score: "bold", // humble | bold | objective
    rhetorical_devices: [] as string[],
    key_phrases: [] as string[],
    example_paragraph: ""
  });

  const [files, setFiles] = useState<VaultFile[]>([]);
  const [selectedFileIntell, setSelectedFileIntell] = useState<{file: VaultFile, intell: Intelligence} | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [filesRes, identityRes, personalizationRes] = await Promise.all([
        apiClient.get<VaultFile[]>("/vault/files").catch(() => []),
        apiClient.get<any>("/vault/identity").catch(() => ({ profile: {}, dna: {}, voice: {} })),
        apiClient.get<any>("/personalization/profile").catch(() => null),
      ]);

      setFiles(filesRes);

      // Build pre-filled profile from multiple sources (vault identity > personalization > auth store)
      const pz = personalizationRes || {};
      setProfile({
        startup_name: identityRes.profile?.startup_name || pz.startup_name || "",
        sector: identityRes.profile?.sector || pz.sector || user?.sector || "",
        stage: identityRes.profile?.stage || pz.stage || user?.stage || "",
        full_name: identityRes.profile?.full_name || user?.full_name || "",
        country: identityRes.profile?.country || pz.country || user?.country || "",
      });

      // Pre-fill DNA — vault identity first, then personalization profile as fallback
      setDna(prev => ({
        ...prev,
        ...(identityRes.dna || {}),
        // Personalization fields fill gaps
        traction: identityRes.dna?.traction || pz.traction_summary || prev.traction || "",
        business_model: identityRes.dna?.business_model || prev.business_model || "",
        fundraising_ask_usd: identityRes.dna?.fundraising_ask_usd
          ?? (pz.target_raise_usd ? Number(pz.target_raise_usd) : null)
          ?? prev.fundraising_ask_usd,
        geography: identityRes.dna?.geography || identityRes.profile?.country || pz.country || prev.geography || "",
        sector: identityRes.dna?.sector || identityRes.profile?.sector || pz.sector || prev.sector || "",
        startup_name: identityRes.dna?.startup_name || identityRes.profile?.startup_name || prev.startup_name || "",
        target_market: identityRes.dna?.target_market || pz.investor_persona || prev.target_market || "",
      }));

      if (identityRes.voice) {
        setVoice(prev => ({ ...prev, ...identityRes.voice }));
      }
    } catch (err) {
      console.error("Vault Load error:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    setLoading(true);
    try {
      await apiClient.post("/vault/identity", {
        dna,
        voice,
        profile
      });
      toast({ title: "Vault Activated", description: "Your startup context is now live across all agents — Deck Doctor, Pitch Simulator, and Agent 0 will use it automatically." });
    } catch (err) {
      toast({ variant: "destructive", title: "Sync Failed", description: "Error saving vault data." });
    } finally {
      setLoading(false);
    }
  };

  const handleExtract = async (fileId: string) => {
    setExtracting(fileId);
    try {
      const res = await apiClient.post<any>(`/vault/files/${fileId}/extract`);
      const file = files.find(f => f.id === fileId);
      if (file) {
        setSelectedFileIntell({ file, intell: res.intelligence });
      }
    } catch (err) {
      toast({ variant: "destructive", title: "Extraction Failed", description: "Could not read this file. Ensure it is a valid PDF, Excel, or text document." });
    } finally {
      setExtracting(null);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("category", "general");
      
      const res = await apiClient.upload<VaultFile>("/vault/upload", formData);
      setFiles(prev => [res, ...prev]);
      toast({ title: "File Added to Vault", description: `${file.name} is now accessible to all AI agents.` });

      
      // Auto-extract after upload
      handleExtract(res.id);
    } catch (err) {
      toast({ variant: "destructive", title: "Upload Failed", description: "Could not add file to vault." });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDeleteFile = async (id: string) => {
    try {
      await apiClient.delete(`/vault/files/${id}`);
      setFiles(prev => prev.filter(f => f.id !== id));
      toast({ title: "File Removed", description: "Asset deleted from vault." });
    } catch (err) {
      toast({ variant: "destructive", title: "Delete Failed" });
    }
  };

  const updateDna = (key: string, val: any) => setDna(prev => ({ ...prev, [key]: val }));
  const updateProfile = (key: string, val: any) => setProfile(prev => ({ ...prev, [key]: val }));

  const getFileIcon = (type: string) => {
    if (type.includes("pdf")) return <FileText className="w-4 h-4 text-rose-500" />;
    if (type.includes("sheet") || type.includes("excel") || type.includes("csv")) return <FileSpreadsheet className="w-4 h-4 text-emerald-500" />;
    if (type.includes("word") || type.includes("text")) return <FileText className="w-4 h-4 text-blue-500" />;
    return <FileCode className="w-4 h-4 text-amber-500" />;
  };

  const completionScore = Object.values(dna).filter(Boolean).length + Object.values(profile).filter(Boolean).length;
  const completionPct = Math.min(100, Math.round((completionScore / 18) * 100));

  return (
    <div className="flex flex-col h-[calc(100vh-6rem)] animate-fade-in">
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-black rounded-[8px] shadow-none border border-accent/20">
            <Database className="w-6 h-6 text-accent" />
          </div>
          <div>
            <h1 className="text-3xl font-sans font-black tracking-tight">Founder Vault</h1>
            <p className="text-muted-foreground text-sm flex items-center gap-1.5 leading-none mt-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              Your startup context — active across all agents.
            </p>
          </div>
        </div>
        
        <div className="flex items-center gap-3">
          <Button 
            onClick={handleSave} 
            disabled={loading} 
            className="bg-accent hover:bg-accent-hover text-black font-bold px-8 h-11 rounded-[8px] shadow-none shadow-gold/20 transition-all active:scale-95"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
            Save & Activate Context
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1 overflow-hidden">
        
        {/* Sidebar - Project Knowledge */}
        <aside className="lg:col-span-4 flex flex-col gap-6 overflow-y-auto pr-2 custom-scrollbar">
          
          {/* File Management */}
          <Card className="border-border/40 shadow-none bg-secondary/15 flex-1 flex flex-col shrink-0 rounded-[8px] overflow-hidden">
            <CardHeader className="p-4 border-b bg-muted/30">
              <div className="flex items-center justify-between">
                <CardTitle className="text-[11px] font-black uppercase tracking-widest flex items-center gap-2 opacity-70">
                  <FileCode className="w-4 h-4 text-accent" />
                  Knowledge Assets
                </CardTitle>
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  className="hidden" 
                  onChange={handleFileUpload}
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
                />
                <Button 
                  size="sm" 
                  variant="outline" 
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="h-8 rounded-lg border-accent/30 text-accent hover:bg-accent hover:text-black gap-2 font-bold px-3"
                >
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  Upload
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-2 flex-1 overflow-y-auto bg-card/30">
              {files.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center px-6">
                  <div className="h-16 w-16 rounded-full bg-accent/5 flex items-center justify-center mb-4">
                    <Upload className="w-8 h-8 text-accent/30" />
                  </div>
                  <p className="text-sm font-bold text-foreground">The vault is empty</p>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">Upload decks or spreadsheets to give AI agents access to your startup state.</p>
                </div>
              ) : (
                <div className="space-y-1">
                  {files.map(file => (
                    <div 
                      key={file.id} 
                      className="group flex items-center justify-between p-3 rounded-[8px] hover:bg-white dark:hover:bg-zinc-900 transition-all border border-transparent hover:border-border/40 shadow-sm hover:shadow-none cursor-default"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2 bg-secondary/50 rounded-lg shrink-0">
                          {getFileIcon(file.file_type)}
                        </div>
                        <div className="truncate">
                          <p className="text-xs font-bold truncate leading-none mb-1 text-foreground">{file.filename}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {(file.file_size / 1024 / 1024).toFixed(2)} MB • {new Date(file.created_at).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Button 
                          size="sm" 
                          variant="ghost" 
                          onClick={() => handleExtract(file.id)}
                          disabled={extracting === file.id}
                          className="h-8 w-8 p-0 text-accent hover:bg-accent/10"
                          title="View AI Insight"
                        >
                          {extracting === file.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BrainCircuit className="w-4 h-4" />}
                        </Button>
                        <Button 
                          size="sm" 
                          variant="ghost" 
                          onClick={() => handleDeleteFile(file.id)}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Extraction Context Help */}
          <Card className="border-border/40 bg-card p-5 rounded-[8px] space-y-4 shrink-0">
             <div className="flex items-center gap-2">
                <BrainCircuit className="h-4 w-4 text-accent" />
                <h3 className="text-xs font-black uppercase tracking-widest">What Each Section Unlocks</h3>
             </div>
             <div className="space-y-2.5">
               {[
                 { label: "Startup Identity", agents: "Agent 0, All agents", color: "text-purple-500" },
                 { label: "Startup Thesis", agents: "Deck Doctor, Deck Master", color: "text-blue-500" },
                 { label: "Unit Economics & Traction", agents: "Pitch Simulator, DIY King", color: "text-emerald-500" },
                 { label: "Founder Voice", agents: "Deck Master, Outreach templates", color: "text-amber-500" },
                 { label: "Uploaded Files", agents: "Agent extraction, all agents", color: "text-rose-500" },
               ].map(item => (
                 <div key={item.label} className="flex items-start gap-2">
                   <div className="h-1.5 w-1.5 rounded-full bg-accent mt-1.5 shrink-0" />
                   <div>
                     <p className="text-[11px] font-black text-foreground">{item.label}</p>
                     <p className={`text-[10px] font-bold ${item.color}`}>→ {item.agents}</p>
                   </div>
                 </div>
               ))}
             </div>
             <div className="pt-1 flex items-center gap-1.5 text-[10px] font-bold text-muted-foreground">
                <Sparkles className="h-3.5 w-3.5 text-accent" />
                <span>Upload a pitch deck to auto-fill your thesis fields.</span>
             </div>
          </Card>

          {/* Integration Status */}
          <Card className="bg-black text-white p-6 rounded-[8px] overflow-hidden relative group shrink-0 border border-white/5">
            <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
              <ShieldCheck className="w-24 h-24" />
            </div>
            <div className="relative z-10 space-y-5">
              <div className="space-y-1">
                <h3 className="text-xs font-black uppercase tracking-[0.2em] text-accent/80">Vault Sync Readiness</h3>
                <p className="text-[11px] text-white/50 leading-relaxed">Agent context builds from this repository.</p>
              </div>
              
              <div className="space-y-3">
                <div className="flex justify-between text-[11px] font-black">
                  <span className="text-white/30 uppercase tracking-widest">Knowledge Density</span>
                  <span className="text-accent">{completionPct}%</span>
                </div>
                <div className="h-2 bg-white/5 rounded-full overflow-hidden border border-white/5 p-[1px]">
                  <div 
                    className="h-full bg-accent transition-all duration-1000 shadow-[0_0_15px_rgba(245,197,24,0.4)] rounded-full" 
                    style={{ width: `${completionPct}%` }} 
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center gap-2">
                <Badge variant="outline" className="bg-white/5 border-white/10 text-[10px] text-white/70 py-0.5 px-2">
                  E2E Encrypted
                </Badge>
                <Badge variant="outline" className="bg-white/5 border-white/10 text-[10px] text-white/70 py-0.5 px-2">
                  Context Linked
                </Badge>
              </div>
            </div>
          </Card>
        </aside>

        {/* Main Editor - Startup Profile */}
        <main className="lg:col-span-8 overflow-y-auto custom-scrollbar pr-2 pb-16 space-y-6">
            
            {/* Core Identity */}
            <Card className="border-border/40 shadow-sm overflow-hidden bg-white/60 dark:bg-zinc-900/40 backdrop-blur-md rounded-[8px]">
              <CardHeader className="bg-secondary/25 border-b border-border/10 py-4 px-6">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-accent" />
                  <CardTitle className="text-base font-sans font-black">Startup Identity</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="p-6 space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">Company Name</Label>
                    <Input 
                      value={profile.startup_name} 
                      onChange={e => updateProfile("startup_name", e.target.value)} 
                      placeholder="e.g. Acme Fintech" 
                      className="bg-white dark:bg-zinc-950 border-border/60 focus:ring-accent font-bold"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">HQ Location</Label>
                    <Input 
                      value={dna.geography} 
                      onChange={e => updateDna("geography", e.target.value)} 
                      placeholder="e.g. Nairobi, Kenya" 
                      className="bg-white dark:bg-zinc-950 border-border/60"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">Sector / Focus</Label>
                    <Input 
                      value={profile.sector} 
                      onChange={e => updateProfile("sector", e.target.value)} 
                      placeholder="e.g. Fintech / Payments" 
                      className="bg-white dark:bg-zinc-950 border-border/60"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">Current Stage</Label>
                    <Input 
                      value={profile.stage} 
                      onChange={e => updateProfile("stage", e.target.value)} 
                      placeholder="e.g. Seed" 
                      className="bg-white dark:bg-zinc-950 border-border/60"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* The Narrative */}
            <Card className="border-border/40 shadow-sm overflow-hidden bg-white/60 dark:bg-zinc-900/40 backdrop-blur-md rounded-[8px]">
              <CardHeader className="bg-secondary/25 border-b border-border/10 py-4 px-6">
                <div className="flex items-center gap-2">
                  <Target className="w-4 h-4 text-accent" />
                  <CardTitle className="text-base font-sans font-black">Startup Thesis</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="p-6 space-y-6">
                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">The Problem Statement</Label>
                  <Textarea 
                    className="min-h-[100px] bg-white dark:bg-zinc-950 border-border/60 text-sm leading-relaxed" 
                    placeholder="Describe the friction or market inefficiency you are addressing..."
                    value={dna.problem}
                    onChange={e => updateDna("problem", e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">The Solution & IP</Label>
                  <Textarea 
                    className="min-h-[100px] bg-white dark:bg-zinc-950 border-border/60 text-sm leading-relaxed" 
                    placeholder="How does your tech or model fix the problem uniquely?"
                    value={dna.solution}
                    onChange={e => updateDna("solution", e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">Target Market & Opportunity</Label>
                  <Textarea 
                    className="min-h-[80px] bg-white dark:bg-zinc-950 border-border/60 text-sm leading-relaxed" 
                    placeholder="Total Addressable Market size and your specific niche..."
                    value={dna.target_market}
                    onChange={e => updateDna("target_market", e.target.value)}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Commercials */}
            <Card className="border-border/40 shadow-sm overflow-hidden bg-white/60 dark:bg-zinc-900/40 backdrop-blur-md rounded-[8px]">
              <CardHeader className="bg-secondary/25 border-b border-border/10 py-4 px-6">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-accent" />
                  <CardTitle className="text-base font-sans font-black">Unit Economics & Traction</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="p-6 space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">Traction Reality</Label>
                    <Textarea 
                      className="min-h-[120px] bg-white dark:bg-zinc-950 border-border/60 text-sm leading-relaxed" 
                      placeholder="Current revenue, user count, growth MoM, or key milestones hit..."
                      value={dna.traction}
                      onChange={e => updateDna("traction", e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">Revenue Model</Label>
                    <Textarea 
                      className="min-h-[120px] bg-white dark:bg-zinc-950 border-border/60 text-sm leading-relaxed" 
                      placeholder="How do you capture value? Margins, fees, ARPU..."
                      value={dna.business_model}
                      onChange={e => updateDna("business_model", e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">Monthly Revenue ($)</Label>
                    <Input 
                      type="number"
                      value={dna.revenue_monthly || ""} 
                      onChange={e => updateDna("revenue_monthly", e.target.value ? parseFloat(e.target.value) : null)} 
                      className="bg-white dark:bg-zinc-950 border-border/60 font-mono"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">Burn / Growth Rate</Label>
                    <Input 
                      value={dna.growth_rate} 
                      onChange={e => updateDna("growth_rate", e.target.value)} 
                      placeholder="e.g. 15% MoM"
                      className="bg-white dark:bg-zinc-950 border-border/60"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">Raise Target ($)</Label>
                    <Input 
                      type="number"
                      value={dna.fundraising_ask_usd || ""} 
                      onChange={e => updateDna("fundraising_ask_usd", e.target.value ? parseFloat(e.target.value) : null)}
                      className="bg-white dark:bg-zinc-950 border-border/60 font-mono"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Founder Voice Profile */}
            <Card className="border-border/40 shadow-sm overflow-hidden bg-white/60 dark:bg-zinc-900/40 backdrop-blur-md rounded-[8px]">
              <CardHeader className="bg-secondary/25 border-b border-border/10 py-4 px-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-accent" />
                    <CardTitle className="text-base font-sans font-black">Founder Voice & Narrative Studio</CardTitle>
                  </div>
                  <BrainCircuit className="h-5 w-5 text-accent/30" />
                </div>
              </CardHeader>
              <CardContent className="p-6 space-y-6">
                <p className="text-xs text-muted-foreground leading-relaxed -mt-2 bg-accent/5 p-3 rounded-lg border border-accent/10">
                  <Info className="h-3 w-3 inline mr-1 -mt-0.5" />
                  Define your communication persona. This profile is used to ground the LLM's writing style in your unique voice.
                </p>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">Primary Communication Tone</Label>
                    <select 
                      value={voice.tone}
                      onChange={e => setVoice({...voice, tone: e.target.value})}
                      className="w-full h-10 px-3 rounded-md border border-border/60 bg-white dark:bg-zinc-950 text-sm font-bold shadow-sm"
                    >
                      <option value="balanced">Balanced & Professional</option>
                      <option value="direct">Direct & High-Agency</option>
                      <option value="visionary">Ecstatic & Visionary</option>
                      <option value="analytical">Pragmatic & Data-Driven</option>
                      <option value="humble">Empathetic & Mission-First</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">Narrative Style</Label>
                    <select 
                      value={voice.narrative_style}
                      onChange={e => setVoice({...voice, narrative_style: e.target.value})}
                      className="w-full h-10 px-3 rounded-md border border-border/60 bg-white dark:bg-zinc-950 text-sm font-bold shadow-sm"
                    >
                      <option value="technocrat">The Technocrat (Speaks in Code/Specs)</option>
                      <option value="storyteller">The Storyteller (Speaks in Narratives)</option>
                      <option value="visionary">The Prophet (Speaks in Future Tense)</option>
                      <option value="operator">The Operator (Speaks in Metrics/Flows)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">Sentence Structure</Label>
                    <select 
                      value={voice.sentence_length}
                      onChange={e => setVoice({...voice, sentence_length: e.target.value})}
                      className="w-full h-10 px-3 rounded-md border border-border/60 bg-white dark:bg-zinc-950 text-xs font-bold"
                    >
                      <option value="short">Short & Punchy (Ship quickly)</option>
                      <option value="medium">Standard Corporate Balance</option>
                      <option value="long">Deeply Nuanced & Academic</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">Jargon Frequency</Label>
                    <select 
                      value={voice.jargon_frequency}
                      onChange={e => setVoice({...voice, jargon_frequency: e.target.value})}
                      className="w-full h-10 px-3 rounded-md border border-border/60 bg-white dark:bg-zinc-950 text-xs font-bold"
                    >
                      <option value="low">Explain like I'm 5 (Plain English)</option>
                      <option value="medium">Industry Standard</option>
                      <option value="high">Deep Tech / Hyper-Specific</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">Confidence Markers</Label>
                    <select 
                      value={voice.confidence_score}
                      onChange={e => setVoice({...voice, confidence_score: e.target.value})}
                      className="w-full h-10 px-3 rounded-md border border-border/60 bg-white dark:bg-zinc-950 text-xs font-bold"
                    >
                      <option value="humble">Humble & Seeking Correction</option>
                      <option value="objective">Balanced & Objective</option>
                      <option value="bold">High Conviction & Bold</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">Signature Vocabulary & Idioms</Label>
                  <Input 
                    placeholder="Words or phrases you use often... (Enter to add)" 
                    onKeyDown={e => {
                      if (e.key === 'Enter' && e.currentTarget.value.trim()) {
                        setVoice({
                          ...voice, 
                          key_phrases: [...voice.key_phrases, e.currentTarget.value.trim()]
                        });
                        e.currentTarget.value = "";
                      }
                    }}
                    className="bg-white dark:bg-zinc-950 border-border/60 shadow-sm"
                  />
                  <div className="flex flex-wrap gap-2 mt-2">
                    {voice.key_phrases.map((phrase, i) => (
                      <Badge key={i} variant="secondary" className="px-2 py-1 text-[10px] font-bold group flex items-center gap-1.5 bg-accent/10 text-accent border-accent/20 hover:bg-accent/20">
                        {phrase}
                        <X 
                          className="w-3 h-3 cursor-pointer opacity-40 hover:opacity-100 transition-opacity" 
                          onClick={() => setVoice({...voice, key_phrases: voice.key_phrases.filter((_, idx) => idx !== i)})} 
                        />
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase tracking-[0.1em] text-muted-foreground">Style Sample (The "Linguistic Fingerprint")</Label>
                  <Textarea 
                    className="min-h-[140px] bg-white dark:bg-zinc-950 border-border/60 text-sm italic py-4" 
                    placeholder="Paste a recent email, slack message, or memo that captures you at your best. Avoid AI-generated text here."
                    value={voice.example_paragraph}
                    onChange={e => setVoice({...voice, example_paragraph: e.target.value})}
                  />
                  <p className="text-[10px] text-muted-foreground italic flex items-center gap-2">
                    <Zap className="h-3 w-3 text-accent" />
                    Our LLM pipeline will mirror your specific syntax, sentence rhythm, and emotional resonance based on this fingerprint.
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* Team Context */}
            <Card className="border-border/40 shadow-sm overflow-hidden bg-white/60 dark:bg-zinc-900/40 backdrop-blur-md rounded-[8px]">
              <CardHeader className="bg-secondary/25 border-b border-border/10 py-4 px-6">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-accent" />
                  <CardTitle className="text-base font-sans font-black">The Founders & Domain Expertise</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="p-6">
                <Textarea 
                  className="min-h-[100px] bg-white dark:bg-zinc-950 border-border/60 text-sm leading-relaxed" 
                  placeholder="Founding team background, relevant exits, or why you are the team to solve this..."
                  value={dna.team}
                  onChange={e => updateDna("team", e.target.value)}
                />
              </CardContent>
            </Card>

        </main>
      </div>

      {/* Intelligence Modal */}
      <Dialog open={!!selectedFileIntell} onOpenChange={(open) => !open && setSelectedFileIntell(null)}>
        <DialogContent className="max-w-md p-8 rounded-3xl">
          <DialogHeader>
            <div className="h-12 w-12 rounded-[8px] bg-accent/10 flex items-center justify-center mb-4">
              <BrainCircuit className="h-6 w-6 text-accent" />
            </div>
            <DialogTitle className="text-xl font-sans font-black">Agent Vault Extraction</DialogTitle>
            <DialogDescription className="text-sm font-bold text-muted-foreground">
              Extracted from: {selectedFileIntell?.file.filename}
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-6 py-4">
            <div className="p-4 bg-muted/30 rounded-[8px] border">
              <p className="text-sm leading-relaxed italic text-foreground/80">
                "{selectedFileIntell?.intell.summary}"
              </p>
            </div>

            <div className="space-y-3">
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Key Findings</p>
              <div className="space-y-2">
                {selectedFileIntell?.intell.findings.map((f, i) => (
                  <div key={i} className="flex items-start gap-3 text-sm">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span className="font-medium text-foreground/90">{f}</span>
                  </div>
                ))}
              </div>
            </div>

            {selectedFileIntell?.intell?.auto_populated?.length > 0 && (
              <div className="p-3 rounded-[8px] bg-emerald-500/10 border border-emerald-500/20">
                <p className="text-[10px] font-black text-emerald-600 uppercase tracking-wider mb-1">Auto-populated fields</p>
                <p className="text-xs text-muted-foreground">{selectedFileIntell.intell.auto_populated.join(", ")} — saved to your vault automatically.</p>
              </div>
            )}
            <div className="pt-4 flex justify-end">
              <Button
                className="bg-accent hover:bg-accent-hover text-black font-bold h-11 px-8 rounded-[8px]"
                onClick={() => setSelectedFileIntell(null)}
              >
                Got it
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}
