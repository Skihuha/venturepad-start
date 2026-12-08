import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Crown, BookOpen, Target, Copy, CheckCircle, Search, X, ChevronRight, ArrowRight, Clock, Layers, TrendingUp, Users, BarChart3, Lightbulb, HelpCircle, Star, Play, ChevronDown, ChevronUp, AlertTriangle, ExternalLink, ListChecks, Wrench } from "@/components/icons";
import { HowToButton } from "@/components/ui/HowToButton";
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

type ActiveTab = "skills" | "prompts";

// ── FAQ Data ─────────────────────────────────────────────────────────────────

const FAQ = [
  {
    q: "What is the DIY King?",
    a: "The DIY King (Agent 4) is your personal AI enrichment hub. It curates prompts and structured workflows (skills) so you can get dramatically better output from Claude, ChatGPT, Gemini, or any LLM you use — tailored specifically to your startup stage and industry.",
  },
  {
    q: "What's the difference between Prompts and Skills?",
    a: "Prompts are single, precision questions or instructions you copy into an AI tool for an immediate, specific output. Skills are multi-step structured workflows — each skill walks you through 2-5 AI-powered steps to complete a complex founder task end-to-end.",
  },
  {
    q: "Which AI tool should I use?",
    a: "Any of them. All prompts and skill workflows are designed to work with Claude, ChatGPT (GPT-4/o), or Gemini Ultra. For analytical tasks, Claude and GPT-4 tend to perform best. For research and synthesis, Gemini 1.5 Pro excels.",
  },
  {
    q: "Are these personalised to my startup?",
    a: "Yes. Template variables like {{company_name}}, {{stage}}, and {{sector}} are automatically filled from your Founder Vault profile. If not set, you'll see placeholder text to replace manually.",
  },
  {
    q: "How often is the library updated?",
    a: "The skills and prompts library is continuously curated from top LLM repositories and VenturePrep's own founder research. New prompts are added weekly; featured skills are updated monthly.",
  },
  {
    q: "Can I contribute or request new skills?",
    a: "Yes — use the WhatsApp support button to submit a skill request. We review and integrate relevant founder-specific workflows within 2 weeks.",
  },
];

// ── Skill Step mini-renderer ──────────────────────────────────────────────────

function SkillStepMini({ step, index }: { step: any; index: number }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!step.prompt) return;
    navigator.clipboard.writeText(step.prompt).catch(() => {});
    setCopied(true);
    toast({ title: "Prompt copied to clipboard!" });
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      onClick={() => setOpen(!open)}
      className={cn(
        "rounded-[8px] border-2 cursor-pointer transition-all",
        open ? "border-primary/40 bg-primary/[0.02]" : "border-border/40 hover:border-primary/20"
      )}
    >
      <div className="flex items-center gap-3 p-4">
        <div className={cn(
          "w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black shrink-0",
          open ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
        )}>
          {index + 1}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold">{step.label}</p>
          <p className="text-xs text-muted-foreground truncate">{step.instruction}</p>
        </div>
        {open ? <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" /> : <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />}
      </div>
      <AnimatePresence>
        {open && step.prompt && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 space-y-3">
              <div className="h-px bg-border/40" />
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black text-primary uppercase tracking-wider flex items-center gap-1">
                  <Play className="h-3 w-3" /> Paste into Claude / ChatGPT / Gemini
                </span>
                <button
                  onClick={handleCopy}
                  className={cn(
                    "flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg transition-all",
                    copied ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" : "bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20"
                  )}
                >
                  {copied ? <><CheckCircle className="h-3 w-3" /> Done</> : <><Copy className="h-3 w-3" /> Copy</>}
                </button>
              </div>
              <pre className="bg-zinc-950 text-zinc-300 text-xs p-3 rounded-lg font-mono whitespace-pre-wrap leading-relaxed max-h-48 overflow-auto border border-zinc-800">
                {step.prompt}
              </pre>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Skill Card ────────────────────────────────────────────────────────────────

function SkillCard({ skill, onOpen }: { skill: any; onOpen: () => void }) {
  const CAT_COLORS: Record<string, string> = {
    fundraising:  "text-brand-400",
    research:     "text-cyan-400",
    marketing:    "text-emerald-400",
    operations:   "text-orange-400",
    product:      "text-indigo-400",
    thinking:     "text-violet-400",
    legal:        "text-rose-400",
  };
  const diff = { easy: "Quick", medium: "Medium", hard: "Deep" }[skill.difficulty as string] ?? "Medium";
  const diffColor = { easy: "text-emerald-400", medium: "text-brand-400", hard: "text-rose-400" }[skill.difficulty as string] ?? "";

  return (
    <motion.div
      whileHover={{ y: -2 }}
      onClick={onOpen}
      className="group bg-card border-2 border-border/50 hover:border-primary/40 rounded-[8px] p-5 cursor-pointer transition-all hover:shadow-none hover:shadow-primary/5"
    >
      {skill.featured && (
        <div className="flex items-center gap-1 mb-3">
          <Star className="h-3 w-3 fill-brand-400 text-brand-400" />
          <span className="text-[10px] font-black text-brand-400 uppercase tracking-wide">Top Pick</span>
        </div>
      )}
      <h3 className="font-black text-sm leading-snug mb-1 group-hover:text-primary transition-colors">{skill.title}</h3>
      <p className="text-xs text-muted-foreground mb-3 line-clamp-2">{skill.tagline}</p>
      <div className="flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <span className={cn("font-bold", diffColor)}>{diff}</span>
          <span className="text-muted-foreground flex items-center gap-1"><Clock className="h-3 w-3" />{skill.time_min}m</span>
          <span className={cn("font-semibold capitalize", CAT_COLORS[skill.category])}>{skill.category}</span>
        </div>
        <span className="text-muted-foreground flex items-center gap-1">
          {skill.steps?.length} steps <ChevronRight className="h-3 w-3 group-hover:translate-x-0.5 transition-transform" />
        </span>
      </div>
    </motion.div>
  );
}

// ── Skill Modal ───────────────────────────────────────────────────────────────

function SkillModal({ skill, onClose }: { skill: any; onClose: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-10 overflow-auto"
      style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(8px)" }}
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20 }}
        className="relative bg-background border-2 border-border/60 rounded-3xl w-full max-w-2xl overflow-hidden shadow-none mb-10"
        onClick={e => e.stopPropagation()}
      >
        <div className="p-7 border-b border-border/50">
          <button onClick={onClose} className="absolute top-5 right-5 p-2 rounded-[8px] hover:bg-secondary text-muted-foreground hover:text-foreground transition-all">
            <X className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-2 mb-3">
            <span className="text-xs font-black uppercase tracking-widest text-primary/70 capitalize">{skill.category} skill</span>
          </div>
          <h2 className="text-xl font-black mb-1">{skill.title}</h2>
          <p className="text-sm text-muted-foreground">{skill.tagline}</p>
        </div>
        <div className="px-7 py-4 bg-brand-500/5 border-b border-brand-500/10">
          <p className="text-xs font-black text-brand-400 uppercase tracking-wide mb-1">Why This Skill</p>
          <p className="text-sm text-foreground/80">{skill.why_now}</p>
        </div>
        <div className="px-7 py-4 bg-emerald-500/5 border-b border-emerald-500/10">
          <p className="text-xs font-black text-emerald-400 uppercase tracking-wide mb-1">What You'll Have</p>
          <p className="text-sm text-foreground/80">{skill.outcome}</p>
        </div>
        <div className="p-7 space-y-3">
          <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-3">Step-by-Step</p>
          {skill.steps?.map((step: any, i: number) => (
            <SkillStepMini key={i} step={step} index={i} />
          ))}
        </div>
        <div className="px-7 py-3 border-t border-border/50 bg-secondary/20">
          <p className="text-[11px] text-muted-foreground/60">
            Source: {skill.source === "ventureprep" ? "VenturePrep originals" : skill.source === "awesome-llm-skills" ? "github.com/Prat011/awesome-llm-skills" : "github.com/CodingCossack/agent-skills-library"}
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Prompt Card ───────────────────────────────────────────────────────────────

function PromptCard({ prompt }: { prompt: any }) {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const { toast } = useToast();

  const handleCopy = () => {
    navigator.clipboard.writeText(prompt.content).catch(() => {});
    setCopied(true);
    toast({ title: "Prompt copied! Paste it into your LLM." });
    setTimeout(() => setCopied(false), 2000);
  };

  const CAT_COLORS: Record<string, string> = {
    "Fundraising":        "text-brand-400 bg-brand-400/10",
    "Market Research":    "text-cyan-400 bg-cyan-400/10",
    "GTM Strategy":       "text-emerald-400 bg-emerald-400/10",
    "Pitch Deck":         "text-violet-400 bg-violet-400/10",
    "Financial Modeling": "text-red-400 bg-red-400/10",
    "Team Building":      "text-pink-400 bg-pink-400/10",
    "AI & Product":       "text-indigo-400 bg-indigo-400/10",
    "Daily Ops":          "text-orange-400 bg-orange-400/10",
    "Legal":              "text-lime-400 bg-lime-400/10",
  };
  const catStyle = CAT_COLORS[prompt.category] ?? "text-muted-foreground bg-muted";

  return (
    <Card className="flex flex-col gap-3 p-5 border-2 border-border/40 hover:border-primary/30 transition-all group">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1.5">
            <span className={cn("text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-wide", catStyle)}>
              {prompt.category}
            </span>
            {prompt.pinned && <Star className="h-3 w-3 fill-brand-400 text-brand-400" />}
          </div>
          <h3 className="font-bold text-sm group-hover:text-primary transition-colors">{prompt.title}</h3>
          <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{prompt.description || prompt.outcome}</p>
        </div>
      </div>

      {/* Preview / expand */}
      <div
        onClick={() => setExpanded(!expanded)}
        className="bg-zinc-950/60 rounded-[8px] border border-zinc-800 cursor-pointer overflow-hidden"
      >
        <pre className={cn(
          "text-xs text-zinc-400 p-3 font-mono leading-relaxed transition-all",
          expanded ? "whitespace-pre-wrap max-h-64 overflow-auto" : "line-clamp-3 whitespace-pre-wrap"
        )}>
          {prompt.content}
        </pre>
        <div className={cn(
          "text-center py-1.5 text-xs text-muted-foreground border-t border-zinc-800 hover:bg-zinc-900 transition-colors",
          expanded ? "hidden" : ""
        )}>
          Show full prompt ↓
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={handleCopy}
          className={cn(
            "flex-1 flex items-center justify-center gap-2 py-2 rounded-[8px] text-xs font-bold transition-all border",
            copied
              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
              : "bg-primary/5 text-primary border-primary/20 hover:bg-primary/15"
          )}
        >
          {copied ? <><CheckCircle className="h-3.5 w-3.5" /> Copied!</> : <><Copy className="h-3.5 w-3.5" /> Copy</>}
        </button>
        <button
          onClick={() => {
            handleCopy();
            window.open("https://chatgpt.com/?model=auto", "_blank");
          }}
          className="flex-1 flex items-center justify-center gap-2 py-2 rounded-[8px] text-xs font-bold transition-all border border-border hover:bg-secondary"
        >
          <ExternalLink className="h-3.5 w-3.5" /> Open ChatGPT
        </button>
      </div>
    </Card>
  );
}

// ── FAQ Section ───────────────────────────────────────────────────────────────

function FAQSection() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section className="space-y-4 mt-12">
      <div className="flex items-center gap-2 mb-6">
        <HelpCircle className="h-5 w-5 text-primary" />
        <h2 className="text-xl font-black">Frequently Asked Questions</h2>
      </div>
      <div className="space-y-3">
        {FAQ.map((item, i) => (
          <div
            key={i}
            onClick={() => setOpen(open === i ? null : i)}
            className={cn(
              "bg-card border-2 rounded-[8px] cursor-pointer transition-all",
              open === i ? "border-primary/40" : "border-border/50 hover:border-primary/20"
            )}
          >
            <div className="flex items-center justify-between gap-4 p-5">
              <p className="font-bold text-sm">{item.q}</p>
              {open === i ? <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" /> : <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />}
            </div>
            <AnimatePresence>
              {open === i && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <p className="px-5 pb-5 text-sm text-muted-foreground leading-relaxed">{item.a}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </section>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function DIYKingPage() {
  const { user } = useAuthStore();
  const [activeTab, setActiveTab] = useState<ActiveTab>("skills");
  const [search, setSearch] = useState("");
  const [selectedSkill, setSelectedSkill] = useState<any>(null);

  // ── Data ──────────────────────────────────────────────────────────────────

  const { data: skillsData, isLoading: skillsLoading } = useQuery({
    queryKey: ["skills-all"],
    queryFn: () => apiClient.get<{ skills: any[] }>("/skills/"),
    staleTime: 5 * 60_000,
  });

  const { data: promptsData, isLoading: promptsLoading } = useQuery({
    queryKey: ["promptsAll"],
    queryFn: () => apiClient.get<{ items: any[] }>("/prompts/all"),
    staleTime: 5 * 60_000,
  });

  // ── Filtering ─────────────────────────────────────────────────────────────

  const skills = useMemo(() => {
    const all = skillsData?.skills ?? [];
    if (!search.trim()) return all;
    const q = search.toLowerCase();
    return all.filter(s =>
      s.title.toLowerCase().includes(q) ||
      s.tagline.toLowerCase().includes(q) ||
      s.category.toLowerCase().includes(q)
    );
  }, [skillsData, search]);

  const prompts = useMemo(() => {
    const all = promptsData?.items ?? [];
    if (!search.trim()) return all;
    const q = search.toLowerCase();
    return all.filter((p: any) =>
      p.title.toLowerCase().includes(q) ||
      (p.category || "").toLowerCase().includes(q) ||
      (p.content || "").toLowerCase().includes(q)
    );
  }, [promptsData, search]);

  const firstName = user?.full_name?.split(" ")[0] ?? "Founder";

  return (
    <div className="max-w-5xl mx-auto w-full space-y-8 animate-fade-in pb-20">

      {/* ── HERO ─────────────────────────────────────────────────────────── */}
      <div className="relative overflow-hidden rounded-3xl border-2 border-border/50 bg-gradient-to-br from-card via-card to-brand-500/[0.04] p-8 md:p-10">
        <div className="absolute top-0 right-0 w-96 h-96 bg-brand-500/[0.05] rounded-full blur-3xl -translate-y-1/2 translate-x-1/4 pointer-events-none" />
        <div className="absolute bottom-0 left-1/3 w-64 h-64 bg-primary/[0.04] rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10">
          {/* Agent badge */}
          <div className="flex items-center gap-3 mb-5 flex-wrap">
            <div className="flex items-center gap-2 bg-brand-500/10 border border-brand-500/20 rounded-full px-4 py-1.5">
              <Crown className="h-4 w-4 text-brand-400" />
              <span className="text-xs font-black text-brand-400 uppercase tracking-widest">Agent 4</span>
            </div>
            <div className="flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-full px-3 py-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-xs font-bold text-emerald-500">Live</span>
            </div>
            <HowToButton agentId="diy" size="sm" />
          </div>

          <h1 className="font-sans text-3xl lg:text-4xl font-black leading-tight mb-3">
            DIY King —{" "}
            <span className="text-brand-400">Do It Yourself</span>
          </h1>

          <p className="text-muted-foreground text-base leading-relaxed max-w-2xl mb-6">
            Your personal LLM enrichment engine. Copy structured prompts and multi-step skill workflows
            directly into Claude, ChatGPT, or Gemini to get 10× better output on every founder task —
            personalised to your stage, industry, and current gaps.
          </p>

          {/* Stats row */}
          <div className="flex flex-wrap gap-4 mb-6">
            {[
              { label: "Curated Skills", value: skillsData?.skills?.length ?? "15+", icon: ListChecks, color: "text-brand-400" },
              { label: "Founder Prompts", value: promptsData?.items?.length ?? "50+", icon: BookOpen, color: "text-violet-400" },
              { label: "AI Tools Supported", value: "3", icon: Wrench, color: "text-emerald-400" },
            ].map(stat => (
              <div key={stat.label} className="flex items-center gap-2 bg-secondary/40 rounded-[8px] px-4 py-2">
                <stat.icon className={cn("h-4 w-4", stat.color)} />
                <span className="text-lg font-black">{stat.value}</span>
                <span className="text-xs text-muted-foreground">{stat.label}</span>
              </div>
            ))}
          </div>

          {/* AI tools row */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-muted-foreground font-medium">Works with:</span>
            {[
              { name: "Claude", color: "bg-orange-500/20 text-orange-400 border-orange-500/20" },
              { name: "ChatGPT", color: "bg-emerald-500/20 text-emerald-400 border-emerald-500/20" },
              { name: "Gemini", color: "bg-blue-500/20 text-blue-400 border-blue-500/20" },
            ].map(t => (
              <span key={t.name} className={cn("text-xs font-bold px-3 py-1 rounded-full border", t.color)}>
                {t.name}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* ── TABS ─────────────────────────────────────────────────────────── */}
      <div className="flex gap-3 items-center">
        {([
          { id: "skills",   label: "⚡ Skills",   desc: "Multi-step AI workflows" },
          { id: "prompts",  label: "📋 Prompts",  desc: "Single precision instructions" },
        ] as { id: ActiveTab; label: string; desc: string }[]).map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "flex items-center gap-3 px-5 py-3 rounded-[8px] border-2 text-sm font-bold transition-all",
              activeTab === tab.id
                ? "bg-primary text-primary-foreground border-primary shadow-none shadow-primary/20"
                : "bg-card border-border/50 text-muted-foreground hover:text-foreground hover:border-primary/30"
            )}
          >
            <span>{tab.label}</span>
            <span className={cn(
              "text-xs font-normal hidden sm:block",
              activeTab === tab.id ? "text-primary-foreground/70" : "text-muted-foreground"
            )}>
              {tab.desc}
            </span>
          </button>
        ))}
      </div>

      {/* ── SEARCH ───────────────────────────────────────────────────────── */}
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input
          placeholder={activeTab === "skills" ? "Search skills by name, category, or outcome..." : "Search prompts by title, category, or tag..."}
          className="pl-10 h-11 bg-card border-2 rounded-[8px] focus-visible:ring-primary/30"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        {search && (
          <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* ────────────────── SKILLS TAB ──────────────────────────────────── */}
      <AnimatePresence mode="wait">
        {activeTab === "skills" && (
          <motion.div
            key="skills"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="space-y-5"
          >
            {skillsLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-48 rounded-[8px] bg-card border-2 border-border/30 animate-pulse" />
                ))}
              </div>
            ) : skills.length === 0 ? (
              <div className="text-center py-20 text-muted-foreground">
                <ListChecks className="h-12 w-12 mx-auto mb-4 opacity-20" />
                <p className="text-lg font-semibold">No skills found</p>
                <button onClick={() => setSearch("")} className="mt-3 text-sm text-primary hover:underline">Clear search</button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {skills.map((skill: any) => (
                  <SkillCard key={skill.id} skill={skill} onOpen={() => setSelectedSkill(skill)} />
                ))}
              </div>
            )}
          </motion.div>
        )}

        {/* ──────────────────── PROMPTS TAB ─────────────────────────────── */}
        {activeTab === "prompts" && (
          <motion.div
            key="prompts"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="space-y-5"
          >
            {promptsLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-52 rounded-[8px] bg-card border-2 border-border/30 animate-pulse" />
                ))}
              </div>
            ) : prompts.length === 0 ? (
              <div className="text-center py-20 text-muted-foreground">
                <BookOpen className="h-12 w-12 mx-auto mb-4 opacity-20" />
                <p className="text-lg font-semibold">No prompts found</p>
                <button onClick={() => setSearch("")} className="mt-3 text-sm text-primary hover:underline">Clear search</button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {prompts.map((prompt: any) => (
                  <PromptCard key={prompt.id} prompt={prompt} />
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── SKILL MODAL ──────────────────────────────────────────────────── */}
      <AnimatePresence>
        {selectedSkill && (
          <SkillModal skill={selectedSkill} onClose={() => setSelectedSkill(null)} />
        )}
      </AnimatePresence>

      {/* ── FAQ ──────────────────────────────────────────────────────────── */}
      <FAQSection />
    </div>
  );
}
