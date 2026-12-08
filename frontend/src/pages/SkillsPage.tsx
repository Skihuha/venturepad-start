import React, { useState, useMemo, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronRight, Copy, CheckCircle, Clock, Target, TrendingUp, Users, Lightbulb, BarChart3, BookOpen, Layers, ArrowRight, Play, Filter, Search, X, ChevronDown, ChevronUp, Star, AlertTriangle, Lock, HeadThinking, Settings, ListChecks, PartyHorn } from "@/components/icons";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";
import { useToast } from "@/components/ui/use-toast";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// ── Types ─────────────────────────────────────────────────────────────────────

type SkillCategory =
  | "all" | "fundraising" | "research" | "marketing"
  | "operations" | "product" | "thinking" | "legal";

interface SkillStep {
  step: number;
  label: string;
  instruction: string;
  prompt: string | null;
}

interface Skill {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  category: SkillCategory;
  source: string;
  stages: string[];
  startup_types: string[];
  industries: string[];
  gap_tags: string[];
  difficulty: "easy" | "medium" | "hard";
  time_min: number;
  ai_tools: string[];
  outcome: string;
  why_now: string;
  steps: SkillStep[];
  featured: boolean;
  tags: string[];
  relevance_score?: number;
}

// ── Category config ───────────────────────────────────────────────────────────

const CAT_CONFIG: Record<string, { label: string; icon: React.ElementType; color: string; dot: string }> = {
  all:          { label: "All Skills", icon: Layers,      color: "text-slate-400",   dot: "bg-slate-400" },
  fundraising:  { label: "Fundraising", icon: TrendingUp,  color: "text-brand-400",   dot: "bg-brand-400" },
  research:     { label: "Research",    icon: BarChart3,   color: "text-cyan-400",    dot: "bg-cyan-400" },
  marketing:    { label: "Marketing",   icon: Target,      color: "text-emerald-400", dot: "bg-emerald-400" },
  operations:   { label: "Operations",  icon: Settings,         color: "text-orange-400",  dot: "bg-orange-400" },
  product:      { label: "Product",     icon: Lightbulb,   color: "text-indigo-400",  dot: "bg-indigo-400" },
  thinking:     { label: "Thinking",    icon: HeadThinking,       color: "text-violet-400",  dot: "bg-violet-400" },
  legal:        { label: "Legal",       icon: BookOpen,    color: "text-rose-400",    dot: "bg-rose-400" },
};

const DIFF_CONFIG = {
  easy:   { label: "Quick",    color: "text-emerald-400", bg: "bg-emerald-400/10 border-emerald-400/20" },
  medium: { label: "Medium",   color: "text-brand-400",   bg: "bg-brand-400/10 border-brand-400/20" },
  hard:   { label: "Deep",     color: "text-rose-400",    bg: "bg-rose-400/10 border-rose-400/20" },
};

const AI_TOOL_CONFIG: Record<string, { label: string; color: string }> = {
  claude:  { label: "Claude",   color: "bg-orange-500/20 text-orange-400 border-orange-500/20" },
  chatgpt: { label: "ChatGPT",  color: "bg-emerald-500/20 text-emerald-400 border-emerald-500/20" },
  gemini:  { label: "Gemini",   color: "bg-blue-500/20 text-blue-400 border-blue-500/20" },
};

// ── Skill Step Component ──────────────────────────────────────────────────────

function SkillStepCard({
  step, isActive, isCompleted, onClick,
}: {
  step: SkillStep;
  isActive: boolean;
  isCompleted: boolean;
  onClick: () => void;
}) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!step.prompt) return;
    navigator.clipboard.writeText(step.prompt).catch(() => {});
    setCopied(true);
    toast({ title: "Prompt copied! Paste it into Claude, ChatGPT, or Gemini." });
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <motion.div
      layout
      onClick={onClick}
      className={cn(
        "relative rounded-[8px] border-2 cursor-pointer transition-all duration-200",
        isActive
          ? "border-primary/60 bg-primary/5 shadow-none shadow-primary/10"
          : isCompleted
          ? "border-emerald-500/30 bg-emerald-500/5"
          : "border-border/50 bg-card/60 hover:border-primary/30 hover:bg-primary/[0.02]"
      )}
    >
      {/* Step header */}
      <div className="flex items-center gap-4 p-5">
        <div
          className={cn(
            "flex-shrink-0 w-9 h-9 rounded-[8px] flex items-center justify-center text-sm font-black transition-all",
            isCompleted
              ? "bg-emerald-500 text-white"
              : isActive
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-muted-foreground"
          )}
        >
          {isCompleted ? <CheckCircle className="h-4 w-4" /> : step.step}
        </div>
        <div className="flex-1 min-w-0">
          <p className={cn("font-bold text-sm", isActive ? "text-foreground" : "text-foreground/80")}>
            {step.label}
          </p>
          <p className="text-xs text-muted-foreground truncate mt-0.5">{step.instruction}</p>
        </div>
        {isActive
          ? <ChevronUp className="h-4 w-4 text-muted-foreground flex-shrink-0" />
          : <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
      </div>

      {/* Expanded content */}
      <AnimatePresence>
        {isActive && step.prompt && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-5 space-y-4">
              <div className="h-px bg-border/50" />

              {/* Instruction */}
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-3.5 w-3.5 text-brand-400 mt-0.5 flex-shrink-0" />
                <p className="text-xs text-muted-foreground leading-relaxed">{step.instruction}</p>
              </div>

              {/* Prompt block */}
              <div className="relative">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-primary uppercase tracking-wider flex items-center gap-1.5">
                    <Play className="h-3 w-3" />
                    AI Prompt — Copy &amp; Paste
                  </span>
                  <button
                    onClick={handleCopy}
                    className={cn(
                      "flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg transition-all",
                      copied
                        ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        : "bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20"
                    )}
                  >
                    {copied ? (
                      <><CheckCircle className="h-3 w-3" /> Copied!</>
                    ) : (
                      <><Copy className="h-3 w-3" /> Copy Prompt</>
                    )}
                  </button>
                </div>
                <div className="relative bg-zinc-950 dark:bg-zinc-900 rounded-[8px] border border-zinc-800 overflow-hidden">
                  {/* Scanline shimmer */}
                  <div className="absolute inset-0 bg-gradient-to-b from-primary/[0.03] to-transparent pointer-events-none" />
                  <pre className="p-4 text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap font-mono overflow-auto max-h-80 scrollbar-thin">
                    {step.prompt}
                  </pre>
                </div>
              </div>
            </div>
          </motion.div>
        )}
        {isActive && !step.prompt && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-5">
              <div className="h-px bg-border/50 mb-4" />
              <div className="bg-brand-500/5 border border-brand-500/20 rounded-[8px] p-4">
                <p className="text-xs text-brand-400/80 leading-relaxed">
                  <ListChecks className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle" /><strong>Manual step:</strong> This step doesn't use AI — it's about gathering or preparing information. Complete it before moving to the next step.
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ── Skill Card (grid view) ────────────────────────────────────────────────────

function SkillCard({
  skill, onClick, relevanceBadge,
}: {
  skill: Skill;
  onClick: () => void;
  relevanceBadge?: boolean;
}) {
  const cat = CAT_CONFIG[skill.category] || CAT_CONFIG.all;
  const diff = DIFF_CONFIG[skill.difficulty];
  const CatIcon = cat.icon;

  return (
    <motion.div
      layout
      whileHover={{ y: -2, scale: 1.005 }}
      onClick={onClick}
      className="group relative bg-card border-2 border-border/50 hover:border-primary/40 rounded-[8px] p-6 cursor-pointer transition-all duration-200 hover:shadow-none hover:shadow-primary/5"
    >
      {/* Featured glow */}
      {skill.featured && (
        <div className="absolute inset-0 rounded-[8px] bg-gradient-to-br from-primary/[0.04] to-transparent pointer-events-none" />
      )}

      {/* Header */}
      <div className="flex items-start justify-between gap-3 mb-4">
        <div
          className={cn(
            "p-2.5 rounded-[8px]",
            `${cat.color} bg-current/10`.replace("text-", "bg-").replace("/10", "/[0.08]"),
            "bg-primary/[0.07]"
          )}
        >
          <CatIcon className={cn("h-5 w-5", cat.color)} />
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {skill.featured && (
            <span className="flex items-center gap-1 text-[10px] font-black text-brand-400 bg-brand-400/10 border border-brand-400/20 rounded-full px-2 py-0.5 uppercase tracking-wide">
              <Star className="h-2.5 w-2.5 fill-brand-400" />
              Top Pick
            </span>
          )}
          {relevanceBadge && skill.relevance_score !== undefined && skill.relevance_score >= 0.7 && (
            <span className="text-[10px] font-black text-emerald-400 bg-emerald-400/10 border border-emerald-400/20 rounded-full px-2 py-0.5">
              Best Match
            </span>
          )}
        </div>
      </div>

      {/* Title & tagline */}
      <h3 className="font-black text-base leading-snug mb-1.5 group-hover:text-primary transition-colors">
        {skill.title}
      </h3>
      <p className="text-xs text-muted-foreground leading-relaxed mb-4 line-clamp-2">
        {skill.tagline}
      </p>

      {/* Outcome */}
      <div className="bg-secondary/40 rounded-[8px] p-3 mb-4">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">You'll have</p>
        <p className="text-xs text-foreground/80 leading-relaxed line-clamp-2">{skill.outcome}</p>
      </div>

      {/* Meta */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={cn("text-xs font-bold px-2 py-0.5 rounded-full border", diff.bg, diff.color)}>
            {diff.label}
          </span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="h-3 w-3" />
            {skill.time_min}m
          </span>
        </div>
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          {skill.steps.length} steps
          <ChevronRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
        </span>
      </div>
    </motion.div>
  );
}

// ── Skill Detail Modal ────────────────────────────────────────────────────────

function SkillDetail({
  skill, onClose,
}: {
  skill: Skill;
  onClose: () => void;
}) {
  const [activeStep, setActiveStep] = useState<number | null>(1);
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set());
  const cat = CAT_CONFIG[skill.category] || CAT_CONFIG.all;
  const diff = DIFF_CONFIG[skill.difficulty];
  const CatIcon = cat.icon;

  const markComplete = (stepNum: number) => {
    setCompletedSteps(prev => {
      const next = new Set(prev);
      next.add(stepNum);
      return next;
    });
    // Auto-advance to next step
    const nextStep = skill.steps.find(s => s.step > stepNum);
    if (nextStep) setActiveStep(nextStep.step);
  };

  const progress = Math.round((completedSteps.size / skill.steps.length) * 100);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-10 overflow-auto"
      style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(8px)" }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 24, scale: 0.97 }}
        transition={{ type: "spring", damping: 25, stiffness: 300 }}
        className="relative bg-background border-2 border-border/60 rounded-3xl w-full max-w-3xl overflow-hidden shadow-none mb-10"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="relative p-8 pb-6 border-b border-border/50">
          <div className="absolute inset-0 bg-gradient-to-br from-primary/[0.04] to-transparent pointer-events-none" />

          <button
            onClick={onClose}
            className="absolute top-5 right-5 p-2 rounded-[8px] hover:bg-secondary/80 text-muted-foreground hover:text-foreground transition-all"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="flex items-center gap-3 mb-4">
            <div className="p-3 rounded-[8px] bg-primary/10">
              <CatIcon className={cn("h-6 w-6", cat.color)} />
            </div>
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-primary/70">
                {cat.label} Skill
              </p>
              <div className="flex items-center gap-2 mt-0.5">
                <span className={cn("text-[11px] font-bold px-2 py-0.5 rounded-full border", diff.bg, diff.color)}>
                  {diff.label}
                </span>
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Clock className="h-3 w-3" /> {skill.time_min} min
                </span>
                {skill.ai_tools.map(t => (
                  <span key={t} className={cn("text-[10px] font-bold px-1.5 py-0.5 rounded-md border", AI_TOOL_CONFIG[t]?.color)}>
                    {AI_TOOL_CONFIG[t]?.label ?? t}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <h2 className="text-2xl font-black leading-tight mb-2">{skill.title}</h2>
          <p className="text-muted-foreground text-sm leading-relaxed">{skill.tagline}</p>
        </div>

        {/* Why this skill now */}
        <div className="px-8 py-5 bg-brand-500/5 border-b border-brand-500/10">
          <p className="text-xs font-black text-brand-400 uppercase tracking-wider mb-1">Why This Skill Now</p>
          <p className="text-sm text-foreground/80 leading-relaxed">{skill.why_now}</p>
        </div>

        {/* Outcome */}
        <div className="px-8 py-5 bg-emerald-500/5 border-b border-emerald-500/10">
          <p className="text-xs font-black text-emerald-400 uppercase tracking-wider mb-1">What You'll Have When Done</p>
          <p className="text-sm text-foreground/80 leading-relaxed">{skill.outcome}</p>
        </div>

        {/* Progress */}
        {completedSteps.size > 0 && (
          <div className="px-8 py-4 border-b border-border/50">
            <div className="flex items-center justify-between text-xs text-muted-foreground mb-2">
              <span className="font-semibold">Progress</span>
              <span>{completedSteps.size}/{skill.steps.length} steps</span>
            </div>
            <div className="h-1.5 bg-border/50 rounded-full overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${progress}%` }}
                className="h-full bg-primary rounded-full"
              />
            </div>
          </div>
        )}

        {/* Steps */}
        <div className="p-8 space-y-3">
          <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-4">
            Step-by-Step Workflow
          </p>

          {skill.steps.map((step) => (
            <SkillStepCard
              key={step.step}
              step={step}
              isActive={activeStep === step.step}
              isCompleted={completedSteps.has(step.step)}
              onClick={() => setActiveStep(activeStep === step.step ? null : step.step)}
            />
          ))}

          {/* Mark complete button */}
          {activeStep && !completedSteps.has(activeStep) && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <Button
                onClick={() => markComplete(activeStep)}
                className="w-full mt-2 bg-emerald-500 hover:bg-emerald-600 text-white font-bold rounded-[8px] h-11"
              >
                <CheckCircle className="h-4 w-4 mr-2" />
                Mark Step {activeStep} Complete — Move to Next
              </Button>
            </motion.div>
          )}

          {/* Completion state */}
          {completedSteps.size === skill.steps.length && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-emerald-500/10 border-2 border-emerald-500/30 rounded-[8px] p-6 text-center"
            >
              <PartyHorn className="h-8 w-8 mx-auto mb-2 text-primary" />
              <p className="font-black text-emerald-400 text-lg">Skill Complete!</p>
              <p className="text-sm text-muted-foreground mt-1">
                You've executed the full {skill.title} workflow.
              </p>
            </motion.div>
          )}
        </div>

        {/* Source attribution */}
        <div className="px-8 py-4 border-t border-border/50 bg-secondary/20">
          <p className="text-[11px] text-muted-foreground/60">
            Adapted from{" "}
            {skill.source === "ventureprep"
              ? "VenturePrep originals"
              : skill.source === "awesome-llm-skills"
              ? "github.com/Prat011/awesome-llm-skills"
              : "github.com/CodingCossack/agent-skills-library"}
            {" "}and transformed for African founders.
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function SkillsPage() {
  const { user } = useAuthStore();
  const { toast } = useToast();

  const [activeCategory, setActiveCategory] = useState<SkillCategory>("all");
  const [searchQuery, setSearchQuery]       = useState("");
  const [selectedSkill, setSelectedSkill]   = useState<Skill | null>(null);
  const [activeSection, setActiveSection]   = useState<"recommended" | "browse">("recommended");

  // ── Data fetching ─────────────────────────────────────────────────────────

  // All skills
  const { data: allData, isLoading } = useQuery({
    queryKey: ["skills", activeCategory],
    queryFn: () =>
      apiClient.get<{ skills: Skill[]; total: number }>("/skills/", {
        category: activeCategory === "all" ? undefined : activeCategory,
      }),
    staleTime: 5 * 60_000,
  });

  // Recommended for this founder
  const { data: recData } = useQuery({
    queryKey: ["skills-recommended", user?.stage, user?.sector],
    queryFn: () =>
      apiClient.get<{ skills: Skill[]; context: Record<string, string> }>("/skills/recommended"),
    staleTime: 10 * 60_000,
    enabled: true,
  });

  // ── Filtering ─────────────────────────────────────────────────────────────

  const filteredSkills = useMemo<Skill[]>(() => {
    const skills = allData?.skills ?? [];
    if (!searchQuery.trim()) return skills;
    const q = searchQuery.toLowerCase();
    return skills.filter(
      s =>
        s.title.toLowerCase().includes(q) ||
        s.tagline.toLowerCase().includes(q) ||
        s.outcome.toLowerCase().includes(q) ||
        s.tags.some(t => t.includes(q))
    );
  }, [allData, searchQuery]);

  const recommendedSkills = recData?.skills ?? [];

  // ── Stage / context display ───────────────────────────────────────────────

  const founderContext = useMemo(() => {
    if (!user) return null;
    return {
      stage:   user.stage || "pre_seed",
      sector:  user.sector || "general",
      type:    user.founder_type || "for_profit",
    };
  }, [user]);

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="max-w-6xl mx-auto w-full space-y-10 animate-fade-in pb-20">

      {/* ── Hero header ──────────────────────────────────────────────────── */}
      <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl border-2 border-border/50 bg-gradient-to-br from-card via-card to-primary/[0.04] p-4 sm:p-8 md:p-10">
        <div className="absolute top-0 right-0 w-80 h-80 bg-primary/[0.04] rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none" />

        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-4">
            <div className="p-2 rounded-[8px] bg-primary/10">
              <BookOpen className="h-5 w-5 text-primary" />
            </div>
            <span className="text-xs font-black uppercase tracking-widest text-primary/70">
              Founder Skills Engine
            </span>
          </div>

          <h1 className="font-sans text-2xl sm:text-3xl lg:text-4xl font-black leading-tight mb-3">
            Skills that solve real<br />
            <span className="text-primary">founder problems.</span>
          </h1>

          <p className="text-muted-foreground text-xs sm:text-base leading-relaxed max-w-2xl mb-6">
            Not a prompt library. A system of structured, multi-step AI workflows drawn from the world's
            best LLM skill repositories — transformed for African founders and their specific stage, industry,
            and gaps. Execute each skill with Claude, Gemini, or ChatGPT.
          </p>

          {/* Context pill */}
          {founderContext ? (
            <div className="inline-flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/25 rounded-full px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-foreground/70">
                Personalised for{" "}
                <span className="font-bold text-foreground">{founderContext.sector}</span>
                {" "}founders at{" "}
                <span className="font-bold text-foreground">{founderContext.stage}</span> stage
              </span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 bg-brand-500/10 border border-brand-500/25 rounded-full px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm">
              <Lock className="h-3.5 w-3.5 text-brand-400" />
              <span className="text-foreground/70">
                <span className="font-bold text-brand-400">Complete your profile</span> for personalised skill recommendations
              </span>
            </div>
          )}
        </div>
      </div>

      {/* ── Section toggle ────────────────────────────────────────────────── */}
      <div className="flex gap-2">
        {(["recommended", "browse"] as const).map((section) => (
          <button
            key={section}
            onClick={() => setActiveSection(section)}
            className={cn(
              "px-4 sm:px-5 py-2 sm:py-2.5 rounded-[8px] text-xs sm:text-sm font-bold transition-all",
              activeSection === section
                ? "bg-primary text-primary-foreground shadow-sm"
                : "bg-card border-2 border-border text-muted-foreground hover:text-foreground hover:border-primary/30"
            )}
          >
            {section === "recommended" ? " For You" : " Browse All"}
          </button>
        ))}
      </div>

      {/* ═══════════════════════════════════════════════ RECOMMENDED ══════ */}
      {activeSection === "recommended" && (
        <div className="space-y-8">

          {/* Recommended grid */}
          <section>
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-lg sm:text-xl font-black">Recommended for You</h2>
                <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                  Scored by your stage, industry, and known gaps
                </p>
              </div>
              {recommendedSkills.length > 0 && (
                <button
                  onClick={() => setActiveSection("browse")}
                  className="text-xs text-primary font-bold flex items-center gap-1 hover:underline"
                >
                  View all <ChevronRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {recommendedSkills.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {recommendedSkills.map((skill) => (
                  <SkillCard
                    key={skill.id}
                    skill={skill}
                    relevanceBadge
                    onClick={() => setSelectedSkill(skill)}
                  />
                ))}
              </div>
            ) : (
              /* Fallback: show all featured if no recommendations */
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {(allData?.skills ?? [])
                  .filter(s => s.featured)
                  .slice(0, 6)
                  .map((skill) => (
                    <SkillCard
                      key={skill.id}
                      skill={skill}
                      onClick={() => setSelectedSkill(skill)}
                    />
                  ))}
              </div>
            )}
          </section>

          {/* By category quick-access */}
          <section>
            <h2 className="text-base sm:text-lg font-black mb-4">Explore by Challenge</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              {Object.entries(CAT_CONFIG)
                .filter(([k]) => k !== "all")
                .map(([cat, cfg]) => {
                  const CatIcon = cfg.icon;
                  const count = (allData?.skills ?? []).filter(s => s.category === cat).length;
                  return (
                    <button
                      key={cat}
                      onClick={() => {
                        setActiveCategory(cat as SkillCategory);
                        setActiveSection("browse");
                      }}
                      className="flex items-center gap-3 p-4 bg-card border-2 border-border/50 rounded-[8px] hover:border-primary/40 hover:bg-primary/[0.02] transition-all text-left group"
                    >
                      <div className="p-2 rounded-[8px] bg-primary/[0.07]">
                        <CatIcon className={cn("h-4 w-4", cfg.color)} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-foreground group-hover:text-primary transition-colors truncate">
                          {cfg.label}
                        </p>
                        <p className="text-xs text-muted-foreground">{count} skills</p>
                      </div>
                    </button>
                  );
                })}
            </div>
          </section>
        </div>
      )}

      {/* ═══════════════════════════════════════════════ BROWSE ═══════════ */}
      {activeSection === "browse" && (
        <div className="space-y-6">

          {/* Search + category filter row */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                placeholder="Search skills by name, outcome, or tag..."
                className="pl-10 h-11 bg-card border-2 rounded-[8px] focus-visible:ring-primary/30"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Category tabs */}
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
            {Object.entries(CAT_CONFIG).map(([cat, cfg]) => {
              const CatIcon = cfg.icon;
              const isActive = activeCategory === cat;
              return (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat as SkillCategory)}
                  className={cn(
                    "flex-shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] text-sm font-medium transition-all",
                    isActive
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-card border-2 border-border text-muted-foreground hover:text-foreground hover:border-primary/30"
                  )}
                >
                  <CatIcon className="h-3.5 w-3.5" />
                  {cfg.label}
                  <span
                    className={cn(
                      "text-xs rounded-full px-1.5 py-0.5",
                      isActive
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {cat === "all"
                      ? allData?.total ?? 0
                      : (allData?.skills ?? []).filter(s => s.category === cat).length}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Results */}
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-[280px] rounded-[8px] bg-card border-2 border-border/30 animate-pulse" />
              ))}
            </div>
          ) : filteredSkills.length === 0 ? (
            <div className="text-center py-24 bg-card border-2 border-dashed border-border rounded-[8px]">
              <Layers className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-30" />
              <h3 className="text-lg font-semibold mb-1">No skills found</h3>
              <p className="text-muted-foreground text-sm max-w-xs mx-auto">
                Try a different search or switch to "All Skills"
              </p>
              <Button
                variant="outline"
                className="mt-4"
                onClick={() => { setSearchQuery(""); setActiveCategory("all"); }}
              >
                Reset filters
              </Button>
            </div>
          ) : (
            <motion.div layout className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              <AnimatePresence mode="popLayout">
                {filteredSkills.map((skill) => (
                  <motion.div
                    key={skill.id}
                    layout
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.2 }}
                  >
                    <SkillCard
                      skill={skill}
                      onClick={() => setSelectedSkill(skill)}
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
            </motion.div>
          )}
        </div>
      )}

      {/* ── Skill Detail Modal ────────────────────────────────────────────── */}
      <AnimatePresence>
        {selectedSkill && (
          <SkillDetail
            skill={selectedSkill}
            onClose={() => setSelectedSkill(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
