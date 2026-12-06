import React, { useState, useRef, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Scale, FileText, Coins, Sparkles, AlertTriangle, CheckCircle2,
  Copy, Play, ArrowRight, TrendingDown, ArrowLeft, RefreshCw,
  Loader2, MessagesSquare, FileWarning, Shield, Check, Info, InfoIcon,
  Wrench
} from "lucide-react";
import { cn } from "@/lib/utils";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import ToolboxPage from "./ToolboxPage";

// ── Types ─────────────────────────────────────────────────────────────────────
type Screen = "lobby" | "chat" | "report";

interface Message {
  role: "user" | "persona";
  content: string;
}

interface DilutionSim {
  founder_payout_at_10m_exit: string;
  founder_payout_at_50m_exit: string;
  founder_payout_at_100m_exit: string;
  preference_overhang_note?: string;
}

interface NegotiationScript {
  term: string;
  original_clause: string;
  counter_proposal_email: string;
}

interface TermSheetReport {
  headline_terms: string;
  red_flags: string[];
  dilution_sim: DilutionSim;
  negotiation_scripts: NegotiationScript[];
}

export default function TermSheetPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user } = useAuthStore();
  const firstName = user?.full_name?.split(" ")[0] || "Founder";

  // ── States ──────────────────────────────────────────────────────────────────
  const [screen, setScreen] = useState<Screen>("lobby");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [report, setReport] = useState<TermSheetReport | null>(null);
  const [auditNotes, setAuditNotes] = useState<string[]>([]);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  // ?mode=tools opens the calculators directly (old /toolbox links land here).
  const [dealMode, setDealModeState] = useState<"choose" | "ai" | "manual">(searchParams.get("mode") === "tools" ? "manual" : "choose");
  const setDealMode = (m: "choose" | "ai" | "manual") => {
    setDealModeState(m);
    setSearchParams(m === "manual" ? { mode: "tools" } : {}, { replace: true });
  };

  const chatEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  // ── Handlers ────────────────────────────────────────────────────────────────
  const handleStart = async () => {
    setLoading(true);
    try {
      const res = await apiClient.post<{ session_id: string; message: string; status: string }>(
        "/specialized-agents/start",
        {
          agent_type: "term_sheet",
          title: "Term Sheet Dilution Audit"
        },
        undefined,
        45_000 // Extended timeout for agent start
      );

      setSessionId(res.session_id);
      setMessages([{ role: "persona", content: res.message }]);
      setScreen("chat");
      toast({
        title: "Audit Started",
        description: "8 VPCredits deducted. The Interrogator is ready.",
      });
    } catch (e: any) {
      toast({
        title: "Could not start audit",
        description: e.detail || e.message || "Ensure you have at least 8 VPCredits.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async () => {
    if (!chatInput.trim() || !sessionId || sending) return;
    const userMsg = chatInput.trim();
    setChatInput("");
    setMessages((prev) => [...prev, { role: "user", content: userMsg }]);
    setSending(true);

    try {
      const res = await apiClient.post<{
        content: string;
        report: TermSheetReport | null;
        audit_notes: string[];
      }>(
        `/specialized-agents/${sessionId}/message`,
        { content: userMsg },
        undefined,
        60_000 // Extended timeout for Claude response
      );

      setMessages((prev) => [...prev, { role: "persona", content: res.content }]);

      if (res.audit_notes && res.audit_notes.length > 0) {
        setAuditNotes((prev) => {
          const combined = [...prev, ...res.audit_notes];
          // Keep unique warnings
          return Array.from(new Set(combined));
        });
      }

      if (res.report) {
        setReport(res.report);
        setScreen("report");
        toast({
          title: "Audit Completed!",
          description: "VenturePrep Term Sheet analysis is fully compiled.",
        });
      }
    } catch (e: any) {
      toast({
        title: "Communication failed",
        description: e.detail || e.message || "Something went wrong. Please try again.",
        variant: "destructive",
      });
    } finally {
      setSending(false);
    }
  };

  const handleCopyScript = (text: string, index: number) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedIndex(index);
    toast({
      title: "Copied!",
      description: "Negotiation subject & body copied to clipboard.",
    });
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleReset = () => {
    setScreen("lobby");
    setSessionId(null);
    setMessages([]);
    setReport(null);
    setAuditNotes([]);
    setChatInput("");
  };

  return (
    <div className="max-w-[1400px] mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-24 space-y-4 sm:space-y-6 animate-fade-in">
      
      {/* ── HEADER ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {(screen !== "lobby" || dealMode !== "choose") && (
            <Button
              variant="outline"
              size="icon"
              onClick={() => {
                if (dealMode !== "choose" && screen === "lobby") {
                  setDealMode("choose");
                } else {
                  handleReset();
                  setDealMode("choose");
                }
              }}
              className="h-9 w-9 shrink-0 hover:bg-secondary border-border/40"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
          )}
          <div>
            <Badge variant="outline" className="text-rose-500 border-rose-500/30 bg-rose-500/5 px-3 py-1 text-[10px] font-bold tracking-widest uppercase mb-1">
              Agent 3 · Specialised Agent
            </Badge>
            <h1 className="font-sans text-2xl md:text-3xl font-black tracking-tight">
              Deal Room <span className="text-rose-500">& Term Sheet Interrogator</span>
            </h1>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="inline-flex h-2 w-2 rounded-full bg-green-500 animate-pulse shrink-0" />
          <span>Active Deal Shield</span>
        </div>
      </div>

      {/* ── CHOICE / MODE SELECTION LOBBY ── */}
      {screen === "lobby" && dealMode === "choose" && (
        <div className="space-y-8 animate-fade-in pt-4">
          <div className="bg-gradient-to-br from-rose-500/[0.03] via-card to-transparent border border-border/50 rounded-2xl p-6 md:p-8 space-y-3 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-96 h-96 bg-rose-500/[0.02] rounded-full blur-3xl -translate-y-1/2 translate-x-1/4 pointer-events-none" />
            <h2 className="text-xl md:text-2xl font-black leading-snug">
              Welcome to the VenturePrep Deal & Equity Shield.
            </h2>
            <p className="text-muted-foreground text-sm leading-relaxed max-w-4xl">
              Congratulations on getting a VC or Angel deal on the table. However, signing a term sheet is a long-term commitment. 
              Predatory clauses like aggressive option pool shuffles, liquidation preferences, and board control rights are often hidden in legal jargon.
              Select how you would like to analyze your deal below to get started.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Option A: AI Interrogator */}
            <Card className="relative overflow-hidden border-2 border-rose-500/20 bg-rose-500/[0.01] hover:bg-rose-500/[0.02] hover:border-rose-500/35 transition-all p-6 md:p-8 rounded-[16px] flex flex-col justify-between group shadow-sm">
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 bg-rose-500/10 border border-rose-500/20 rounded-full px-4 py-1.5 w-fit">
                  <Sparkles className="h-4 w-4 text-rose-500" />
                  <span className="text-xs font-black text-rose-500 uppercase tracking-widest">Option A · AI Stress-Test</span>
                </div>
                <h3 className="text-lg md:text-xl font-black text-foreground">AI Term Sheet Interrogator</h3>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Engage with our automated Equity Guardian partner to perform a complete forensic term-sheet stress test. 
                  Paste your actual clauses, evaluate protective covenants, calculate exit waterfalls, and auto-generate 
                  renegotiation scripts.
                </p>
                <ul className="space-y-2 pt-2 text-xs text-muted-foreground">
                  <li className="flex gap-2.5 items-start">
                    <Check className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                    <span>Forensic scan for predatory landmines & vetoes</span>
                  </li>
                  <li className="flex gap-2.5 items-start">
                    <Check className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                    <span>Pre-calculated Exit Waterfall scenarios ($10M, $50M, $100M)</span>
                  </li>
                  <li className="flex gap-2.5 items-start">
                    <Check className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                    <span>Copyable counter-proposal email templates</span>
                  </li>
                </ul>
              </div>
              <div className="pt-6 mt-6 border-t border-rose-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                <Button 
                  onClick={() => setDealMode("ai")}
                  className="bg-rose-500 hover:bg-rose-600 text-white font-black text-xs shadow-md shadow-rose-500/10 h-10 px-5 rounded-lg w-full sm:w-auto"
                >
                  START AI SIMULATION
                </Button>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Coins className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                  <span className="font-bold">Cost: 8 VPCredits</span>
                </div>
              </div>
            </Card>

            {/* Option B: Manual Calculators */}
            <Card className="relative overflow-hidden border-2 border-border/60 bg-secondary/[0.05] hover:bg-secondary/[0.1] hover:border-primary/30 transition-all p-6 md:p-8 rounded-[16px] flex flex-col justify-between group shadow-sm">
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 bg-primary/10 border border-primary/20 rounded-full px-4 py-1.5 w-fit">
                  <Wrench className="h-4 w-4 text-primary animate-pulse" />
                  <span className="text-xs font-black text-primary uppercase tracking-widest">Option B · Deal Calculators</span>
                </div>
                <h3 className="text-lg md:text-xl font-black text-foreground">Model your raise yourself</h3>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Take the numbers into your own hands. Use our premium manual calculators to compute round dilutive impact, 
                  model post-money SAFE conversion thresholds, compare loan interest amortization rates, or design your next round cap table.
                </p>
                <ul className="space-y-2 pt-2 text-xs text-muted-foreground">
                  <li className="flex gap-2.5 items-start">
                    <Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <span>Interactive SAFE Note & Convertible Note conversion modeling</span>
                  </li>
                  <li className="flex gap-2.5 items-start">
                    <Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <span>Multi-round Cap Table generator & option pool dilution waterlines</span>
                  </li>
                  <li className="flex gap-2.5 items-start">
                    <Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <span>Side-by-side deal cost compare widget</span>
                  </li>
                </ul>
              </div>
              <div className="pt-6 mt-6 border-t border-border/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                <Button 
                  onClick={() => setDealMode("manual")}
                  className="bg-card hover:bg-secondary border border-border text-foreground font-black text-xs h-10 px-5 rounded-lg w-full sm:w-auto"
                >
                  OPEN DEAL CALCULATORS
                </Button>
                <span className="inline-flex items-center text-[10px] font-black uppercase tracking-wider text-green-600 bg-green-500/10 px-2 py-0.5 rounded w-fit">
                  FREE ACCESS
                </span>
              </div>
            </Card>

          </div>

          {/* 📚 VenturePrep Deal School: Best Practices for Early-Stage Term Sheets */}
          <Card className="p-6 md:p-8 border-border/40 rounded-2xl bg-gradient-to-br from-background to-secondary/10 shadow-sm space-y-6 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-24 h-24 bg-primary/5 rounded-full blur-xl -mr-5 -mt-5" />
            
            <div className="space-y-1">
              <Badge variant="outline" className="text-primary border-primary/20 bg-primary/5 px-2.5 py-0.5 text-[9px] font-bold tracking-widest uppercase mb-1">
                VC Landmines Playbook
              </Badge>
              <h3 className="text-lg font-black text-foreground flex items-center gap-2">
                <InfoIcon className="h-5 w-5 text-primary" /> Deal school: Best practices to secure founder-friendly terms
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed max-w-4xl">
                Valuation is a vanity metric; covenants and structure dictate your future. Ensure you master these four core principles 
                before committing to any investment terms.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {[
                {
                  title: "1. Resist the Pre-Money Option Pool expansion",
                  desc: "VCs regularly request an ESOP pool (typically 10-15%) to be set up or expanded PRIOR to closing. Because it is pre-money, the dilution falls 100% on the founders' shares, lowering your effective pre-round valuation.",
                  action: "Harden your pre-money cap table. Build a granular 12-month hiring plan to justify a smaller pool (e.g. 5-7%), preserving up to 5% of your equity."
                },
                {
                  title: "2. Demand 1x Non-Participating Liquidation Preferences",
                  desc: "Liquidation preferences determine who gets paid first when the company is acquired. Standard terms are '1x Non-Participating'. Reject 'Participating' preferences, which allow the VC to double-dip by recovering their investment AND taking their percentage share of the rest.",
                  action: "Avoid participating clauses at all costs. Double-dipping heavily penalizes founders in smaller exits ($10M - $30M)."
                },
                {
                  title: "3. Retain Board & Operational Autonomy",
                  desc: "VCs will ask for board seats and veto rights ('protective provisions'). Predatory deals extend veto thresholds down to minor decisions like signing basic supplier agreements, hiring middle management, or changing banks.",
                  action: "Cap veto provisions strictly to major corporate events (e.g., round creation, corporate wind-up, raising massive debt >$250k)."
                },
                {
                  title: "4. Enforce Broad-Based Weighted Average Anti-Dilution",
                  desc: "Anti-dilution triggers in future down-rounds. Refuse 'Full Ratchet' anti-dilution, which adjusts the investor's conversion price down to the new round's price regardless of how few shares are issued in that round.",
                  action: "Insist on 'Broad-Based Weighted Average' anti-dilution, which is the global institutional standard and ensures fair founder protection."
                }
              ].map((bp, i) => (
                <div key={i} className="p-4 rounded-xl border bg-card/60 hover:bg-card hover:border-primary/20 transition-all flex gap-3.5 text-xs leading-relaxed">
                  <div className="h-6 w-6 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0 font-black text-xs mt-0.5">
                    {i + 1}
                  </div>
                  <div className="space-y-2">
                    <h4 className="font-black text-foreground">{bp.title}</h4>
                    <p className="text-muted-foreground text-xs leading-relaxed">{bp.desc}</p>
                    <p className="text-[11px] text-primary/95 font-semibold bg-primary/5 px-2.5 py-1.5 rounded border border-primary/10">
                      <strong>Pro-tip:</strong> {bp.action}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Card>

        </div>
      )}

      {/* ── MANUAL FINANCIAL MODELING (embedded Toolbox) ── */}
      {screen === "lobby" && dealMode === "manual" && (
        <div className="animate-fade-in space-y-4 pt-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-primary/5 p-3 rounded-lg border border-primary/20">
            <p className="text-xs text-muted-foreground">
              <strong>Deal calculators</strong>: runway, dilution, SAFE and convertible-note conversion, loans, cap table, and a side-by-side compare.
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setDealMode("choose")}
              className="text-xs font-bold border-border/40 shrink-0 w-full sm:w-auto"
            >
              Back to Mode Selection
            </Button>
          </div>
          <ToolboxPage />
        </div>
      )}

      {/* ── AI INTERROGATOR LOBBY ── */}
      {screen === "lobby" && dealMode === "ai" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4">
          <div className="lg:col-span-7 space-y-6">
            <Card className="relative overflow-hidden border-2 border-border/50 bg-gradient-to-br from-card via-card to-rose-500/[0.03] p-6 md:p-8 rounded-[16px]">
              <div className="absolute top-0 right-0 w-96 h-96 bg-rose-500/[0.03] rounded-full blur-3xl -translate-y-1/2 translate-x-1/4 pointer-events-none" />
              
              <div className="relative z-10 space-y-4">
                <div className="flex items-center gap-2.5 bg-rose-500/10 border border-rose-500/20 rounded-full px-4 py-1.5 w-fit">
                  <Scale className="h-4 w-4 text-rose-500" />
                  <span className="text-xs font-black text-rose-500 uppercase tracking-widest">Equity Guardian</span>
                </div>

                <h2 className="text-xl md:text-2xl font-black leading-snug">
                  Protect your equity. Expose predatory terms.
                </h2>

                <p className="text-muted-foreground text-sm leading-relaxed">
                  90% of early-stage founders celebrate headline valuations while signing away operational control 
                  and liquidation rights. The Term Sheet Interrogator simulates a rigorous legal partner audit, 
                  analyzing option pool shuffles, liquidation overhangs, and full-ratchet anti-dilutions.
                </p>

                <div className="p-4 rounded-xl bg-brand-500/5 border border-brand-500/20 flex gap-3 text-xs text-brand-500 leading-relaxed">
                  <Info className="h-5 w-5 shrink-0" />
                  <div>
                    <span className="font-bold">Deal Intelligence Protocol:</span> Be prepared to discuss your 
                    valuation, investment size, liquidation preference multiples (e.g. 1x participating), 
                    ESOP requirements, and board seat distribution.
                  </div>
                </div>

                <div className="flex items-center gap-4 pt-4">
                  <Button
                    onClick={handleStart}
                    disabled={loading}
                    className="bg-rose-500 text-white hover:bg-rose-600 gap-2 h-11 px-6 rounded-lg font-black transition-all shadow-lg shadow-rose-500/15"
                  >
                    {loading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4 fill-current" />
                    )}
                    START AUDIT SESSION
                  </Button>
                  <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <Coins className="h-4 w-4 text-rose-500 shrink-0" />
                    <span className="font-bold">Cost: 8 VPCredits</span>
                  </div>
                </div>
              </div>
            </Card>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                {
                  title: "Waterfall Exit Simulation",
                  desc: "Calculate exactly what cash you take home at a $10M, $50M, or $100M exit post-investment.",
                  icon: TrendingDown,
                  col: "text-rose-500",
                  bg: "bg-rose-500/10"
                },
                {
                  title: "VC Negotiation Email Scripts",
                  desc: "Copy-pasteable, firm, and founder-aligned emails to renegotiate predatory terms directly.",
                  icon: FileText,
                  col: "text-brand-500",
                  bg: "bg-brand-500/10"
                }
              ].map((item, idx) => (
                <Card key={idx} className="p-5 flex gap-4 items-start border border-border/40 hover:border-rose-500/20 transition-all rounded-[12px]">
                  <div className={cn("h-10 w-10 rounded-lg flex items-center justify-center shrink-0", item.bg)}>
                    <item.icon className={cn("h-5 w-5", item.col)} />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold">{item.title}</h4>
                    <p className="text-xs text-muted-foreground leading-normal">{item.desc}</p>
                  </div>
                </Card>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <Card className="p-6 space-y-4 rounded-[16px] border-border/40 bg-card/40">
              <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center gap-2">
                <Shield className="h-4 w-4 text-rose-500" /> VC Landmines Monitored
              </h3>
              <div className="space-y-3">
                {[
                  { term: "Liquidation Preference", impact: "Participating vs Non-participating overrides payout equity." },
                  { term: "Option Pool Shuffle", impact: "Forcing ESOP expand pre-money dilutes ONLY the founders." },
                  { term: "Anti-Dilution Clauses", impact: "Full Ratchet vs Broad-Based Weighted Average in down-rounds." },
                  { term: "Board & Operational Control", impact: "Aggressive voting thresholds strip operational autonomy." }
                ].map((item, i) => (
                  <div key={i} className="p-3 rounded-lg bg-secondary/30 border border-border/20 space-y-1">
                    <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                      {item.term}
                    </p>
                    <p className="text-[10px] text-muted-foreground leading-normal pl-3">{item.impact}</p>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* ── CHAT SCREEN ── */}
      {screen === "chat" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
          
          {/* Chat room (Left) */}
          <div className="col-span-12 lg:col-span-7 flex flex-col h-[650px] bg-card border-2 border-border/50 rounded-2xl overflow-hidden relative shadow-sm">
            <div className="px-5 py-4 border-b border-border/40 bg-secondary/15 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-lg bg-rose-500/10 flex items-center justify-center text-rose-500 shrink-0">
                  <MessagesSquare className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold">VC Term Sheet Audit Room</p>
                  <p className="text-[10px] text-green-500 flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-green-500 animate-pulse" />
                    Audit Specialist Online
                  </p>
                </div>
              </div>
            </div>

            {/* Messages body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {messages.map((msg, i) => (
                <div
                  key={i}
                  className={cn(
                    "flex flex-col max-w-[85%] rounded-[12px] p-4 text-sm leading-relaxed",
                    msg.role === "user"
                      ? "bg-rose-500 text-white ml-auto rounded-tr-none"
                      : "bg-secondary/40 text-foreground mr-auto rounded-tl-none border border-border/30"
                  )}
                >
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                </div>
              ))}
              {sending && (
                <div className="bg-secondary/40 text-foreground mr-auto rounded-tl-none rounded-[12px] p-4 border border-border/30 max-w-[85%] flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-rose-500" />
                  <span className="text-xs text-muted-foreground">The Interrogator is dissecting calculations...</span>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Chat footer input */}
            <div className="p-4 border-t border-border/40 bg-secondary/10 flex gap-2">
              <Input
                placeholder="Discuss your term sheet terms (e.g. Valuation is $5M pre, raise is $1M)..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSend()}
                disabled={sending}
                className="h-11 bg-background border-2 rounded-lg"
              />
              <Button
                onClick={handleSend}
                disabled={sending || !chatInput.trim()}
                className="bg-rose-500 text-white hover:bg-rose-600 h-11 px-5 rounded-lg font-bold"
              >
                Send
              </Button>
            </div>
          </div>

          {/* Real-time audit notes (Right) */}
          <div className="col-span-12 lg:col-span-5 h-[650px] flex flex-col gap-4">
            <Card className="flex-1 p-5 overflow-y-auto border-2 border-border/40 bg-card rounded-2xl flex flex-col space-y-4">
              <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center gap-2 pb-2 border-b border-border/30">
                <FileWarning className="h-4 w-4 text-rose-500" /> Real-time Audit Notes
              </h3>

              {auditNotes.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-muted-foreground gap-3">
                  <div className="h-10 w-10 rounded-full bg-secondary flex items-center justify-center">
                    <Shield className="h-5 w-5 text-muted-foreground/50" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-bold">No warnings triggered yet</p>
                    <p className="text-[10px] max-w-xs">
                      Provide valuation, liquidation preferences, or option pool specs. High-risk terms appear here as you chat.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {auditNotes.map((note, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-lg bg-red-500/5 border border-red-500/20 text-xs text-foreground/80 flex gap-2.5 animate-in fade-in duration-200"
                    >
                      <AlertTriangle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                      <span>{note}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-4 bg-rose-500/5 border border-rose-500/20 flex gap-3 text-xs rounded-xl">
              <Sparkles className="h-4 w-4 text-rose-500 shrink-0" />
              <div className="text-muted-foreground leading-normal">
                <span className="font-bold text-foreground block mb-0.5">Continuous Compliance Scan</span>
                Our engine tracks circular math & valuation caps in the background. Complete the dialogue to generate exit simulation models and renegotiation email drafts.
              </div>
            </Card>
          </div>

        </div>
      )}

      {/* ── REPORT / DEBREIF SCREEN ── */}
      {screen === "report" && report && (
        <div className="space-y-6 pt-2">
          
          {/* Top Overview Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="p-5 border-l-4 border-l-rose-500 bg-card rounded-xl">
              <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Security Verdict</p>
              <h3 className="text-lg font-black text-rose-500 mt-1 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4" /> Forensically Audited
              </h3>
            </Card>
            <Card className="p-5 border-l-4 border-l-brand-500 bg-card rounded-xl">
              <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Headline terms</p>
              <p className="text-xs font-bold text-foreground mt-1 line-clamp-2 leading-relaxed">
                {report.headline_terms}
              </p>
            </Card>
            <Card className="p-5 border-l-4 border-l-green-500 bg-card rounded-xl flex items-center justify-between gap-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Action Needed</p>
                <p className="text-xs font-bold text-foreground mt-1">Review scripts & plan round negotiation</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleReset}
                className="text-xs font-bold border-border/40 hover:bg-secondary shrink-0"
              >
                Restart Session
              </Button>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            {/* Red Flags & Exit Waterfall (Left) */}
            <div className="lg:col-span-7 space-y-6">
              
              {/* VC Red Flags */}
              <Card className="p-6 space-y-4 rounded-2xl border-2 border-border/40">
                <h3 className="text-base font-black text-foreground flex items-center gap-2">
                  <FileWarning className="h-5 w-5 text-rose-500" /> VC Landmines & High-Risk Clauses
                </h3>
                <div className="space-y-3">
                  {report.red_flags.map((flag, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-xl border border-red-500/15 bg-red-500/[0.02] flex gap-3 text-sm text-foreground/80 leading-relaxed"
                    >
                      <div className="h-5 w-5 rounded-full bg-red-500/10 flex items-center justify-center text-red-500 font-bold shrink-0 text-xs">
                        !
                      </div>
                      <span>{flag}</span>
                    </div>
                  ))}
                </div>
              </Card>

              {/* Dilution exit simulator */}
              <Card className="p-6 space-y-6 rounded-2xl border-2 border-border/40 bg-gradient-to-br from-card to-secondary/15">
                <div className="space-y-1">
                  <h3 className="text-base font-black text-foreground flex items-center gap-2">
                    <TrendingDown className="h-5 w-5 text-rose-500" /> Exit Dilution Waterfall Simulation
                  </h3>
                  <p className="text-xs text-muted-foreground">Founder payout compared against different exit valuations</p>
                </div>

                <div className="space-y-3 pt-2">
                  {[
                    { exit: "$10M Exit", details: report.dilution_sim.founder_payout_at_10m_exit, color: "bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/25" },
                    { exit: "$50M Exit", details: report.dilution_sim.founder_payout_at_50m_exit, color: "bg-brand-500/15 text-brand-600 dark:text-brand-400 border-brand-500/25" },
                    { exit: "$100M Exit", details: report.dilution_sim.founder_payout_at_100m_exit, color: "bg-green-500/15 text-green-600 dark:text-green-400 border-green-500/25" }
                  ].map((row, i) => (
                    <div key={i} className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 rounded-xl border bg-card gap-2">
                      <span className={cn("text-xs font-black uppercase tracking-wider px-2.5 py-1 rounded-full border shrink-0", row.color)}>
                        {row.exit}
                      </span>
                      <span className="text-sm font-bold text-foreground sm:text-right">
                        {row.details}
                      </span>
                    </div>
                  ))}
                </div>

                {report.dilution_sim.preference_overhang_note && (
                  <div className="p-4 rounded-xl bg-brand-500/5 border border-brand-500/20 text-xs text-muted-foreground leading-relaxed flex gap-3">
                    <Info className="h-5 w-5 text-brand-500 shrink-0" />
                    <div>
                      <span className="font-bold text-foreground block mb-0.5">Preference Overhang Risk Alert</span>
                      {report.dilution_sim.preference_overhang_note}
                    </div>
                  </div>
                )}
              </Card>

            </div>

            {/* Negotiation scripts (Right) */}
            <div className="lg:col-span-5 space-y-6">
              <Card className="p-6 space-y-4 rounded-2xl border-2 border-border/40 bg-card">
                <h3 className="text-base font-black text-foreground flex items-center gap-2">
                  <Scale className="h-5 w-5 text-rose-500" /> Negotiation Playbook & Counter Scripts
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Exact email templates to renegotiate high-risk clauses. Grounded in institutional finance standards to protect founder alignment.
                </p>

                <div className="space-y-4">
                  {report.negotiation_scripts.map((script, idx) => (
                    <div key={idx} className="p-4 rounded-xl border border-border bg-secondary/10 space-y-3 relative group">
                      <div className="flex items-center justify-between gap-3">
                        <Badge variant="outline" className="text-rose-500 border-rose-500/20 bg-rose-500/5 text-[10px] font-bold">
                          {script.term}
                        </Badge>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleCopyScript(script.counter_proposal_email, idx)}
                          className="h-8 px-2 text-muted-foreground hover:text-rose-500 gap-1"
                        >
                          {copiedIndex === idx ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span className="text-[10px] font-bold">
                            {copiedIndex === idx ? "Copied" : "Copy Subject & Body"}
                          </span>
                        </Button>
                      </div>

                      <div className="space-y-1">
                        <p className="text-[10px] uppercase font-bold text-muted-foreground">Original Clause:</p>
                        <p className="text-xs font-semibold text-foreground/80 italic pl-2 border-l-2 border-border/50">
                          &ldquo;{script.original_clause}&rdquo;
                        </p>
                      </div>

                      <div className="space-y-1">
                        <p className="text-[10px] uppercase font-bold text-rose-500">Counter Script Preview:</p>
                        <pre className="text-[10px] bg-zinc-950 text-zinc-300 p-3 rounded-lg font-mono whitespace-pre-wrap leading-relaxed max-h-36 overflow-auto border border-zinc-800">
                          {script.counter_proposal_email}
                        </pre>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>

          </div>

        </div>
      )}

    </div>
  );
}
