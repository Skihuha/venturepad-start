import { useState, useMemo } from "react";
import {
  BookOpen,
  Search,
  Copy,
  CheckCircle,
  Clock,
  Zap,
  Target,
  TrendingUp,
  Users,
  Lightbulb,
  BarChart3,
  Star,
  ChevronDown,
  ChevronUp,
  X,
  Presentation,
  Calculator,
  Scale,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthStore } from "@/stores/auth-store";
import { useToast } from "@/components/ui/use-toast";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

// ── Types ──────────────────────────────────────────────────────────────────────

type WorkflowType = "daily" | "weekly" | "milestone";
type DifficultyType = "easy" | "medium" | "hard";
type TagType = "for_profit" | "nonprofit";
type CategoryType =
  | "Daily Ops"
  | "Fundraising"
  | "Market Research"
  | "GTM Strategy"
  | "Pitch Deck"
  | "Financial Modeling"
  | "Team Building"
  | "AI & Product"
  | "Legal";

interface Prompt {
  id: string;
  category: CategoryType;
  workflow: WorkflowType;
  title: string;
  outcome: string;
  time: string;
  difficulty: DifficultyType;
  content: string;
  tags: TagType[];
  pinned: boolean;
}

// ── Category config ────────────────────────────────────────────────────────────

const CATEGORY_CONFIG: Record<
  CategoryType,
  { color: string; dot: string; icon: React.ElementType }
> = {
  "Daily Ops": {
    color: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
    dot: "bg-orange-500",
    icon: Zap,
  },
  Fundraising: {
    color: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    dot: "bg-amber-500",
    icon: TrendingUp,
  },
  "Market Research": {
    color: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
    dot: "bg-cyan-500",
    icon: BarChart3,
  },
  "GTM Strategy": {
    color: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    dot: "bg-emerald-500",
    icon: Target,
  },
  "Pitch Deck": {
    color: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    dot: "bg-violet-500",
    icon: Presentation,
  },
  "Financial Modeling": {
    color: "bg-red-500/10 text-red-600 dark:text-red-400",
    dot: "bg-red-500",
    icon: Calculator,
  },
  "Team Building": {
    color: "bg-pink-500/10 text-pink-600 dark:text-pink-400",
    dot: "bg-pink-500",
    icon: Users,
  },
  "AI & Product": {
    color: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
    dot: "bg-indigo-500",
    icon: Lightbulb,
  },
  Legal: {
    color: "bg-lime-500/10 text-lime-600 dark:text-lime-400",
    dot: "bg-lime-500",
    icon: Scale,
  },
};

const WORKFLOW_CONFIG: Record<
  WorkflowType,
  { label: string; style: string }
> = {
  daily: {
    label: "Daily",
    style:
      "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 border border-blue-200 dark:border-blue-800",
  },
  weekly: {
    label: "Weekly",
    style:
      "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300 border border-purple-200 dark:border-purple-800",
  },
  milestone: {
    label: "Milestone",
    style:
      "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300 border border-orange-200 dark:border-orange-800",
  },
};

const DIFFICULTY_CONFIG: Record<
  DifficultyType,
  { label: string; style: string }
> = {
  easy: {
    label: "Easy",
    style: "text-emerald-600 dark:text-emerald-400",
  },
  medium: {
    label: "Medium",
    style: "text-amber-600 dark:text-amber-400",
  },
  hard: {
    label: "Hard",
    style: "text-rose-600 dark:text-rose-400",
  },
};

const CATEGORIES: Array<CategoryType | "All" | "New" | "Featured"> = [
  "All",
  "Featured",
  "New",
  "Daily Ops",
  "Fundraising",
  "Pitch Deck",
  "Market Research",
  "GTM Strategy",
  "Financial Modeling",
  "Team Building",
  "AI & Product",
  "Legal",
];

// ── API category → local CategoryType mapping ──────────────────────────────────

const API_CATEGORY_MAP: Record<string, CategoryType> = {
  "Fundraising":        "Fundraising",
  "Investor Outreach":  "Fundraising",
  "Due Diligence Prep": "Fundraising",
  "Pitch Deck":         "Pitch Deck",
  "Financial Modeling": "Financial Modeling",
  "GTM Strategy":       "GTM Strategy",
  "Market Research":    "Market Research",
  "Team Building":      "Team Building",
  "AI & Product":       "AI & Product",
  "Daily Ops":          "Daily Ops",
  "Legal":              "Legal",
  "sales":              "GTM Strategy",
  "marketing":          "GTM Strategy",
  "finance":            "Financial Modeling",
  "legal":              "Legal",
  "programming":        "AI & Product",
  "writing_editing":    "Daily Ops",
};

function mapApiCategory(cat: string): CategoryType {
  return API_CATEGORY_MAP[cat] ?? "Daily Ops";
}


// ── Main page ──────────────────────────────────────────────────────────────────

export default function PromptsPage() {
  const { user } = useAuthStore();
  const { toast } = useToast();

  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<CategoryType | "All" | "New" | "Featured">("All");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { data: apiData } = useQuery({
    queryKey: ["promptsAll"],
    queryFn: () => apiClient.get<{ items: any[]; total: number; source: string }>("/prompts/all"),
    staleTime: 5 * 60_000,
    retry: false,
  });

  // Merge: ALL_PROMPTS always present; API prompts (from KB/DB) added on top without duplicates
  const allPrompts = useMemo<Prompt[]>(() => {
    const staticTitles = new Set(ALL_PROMPTS.map((p) => p.title.toLowerCase()));
    const apiPrompts: Prompt[] = (apiData?.items || [])
      .filter((a: any) => !staticTitles.has((a.title || "").toLowerCase()))
      .map((a: any) => ({
        id: a.id,
        category: mapApiCategory(a.category),
        workflow: (a.workflow ?? "milestone") as WorkflowType,
        title: a.title,
        outcome: a.description || a.title,
        time: a.time_min ? `${a.time_min} min` : "15 min",
        difficulty: (a.difficulty ?? "medium") as DifficultyType,
        content: a.content,
        tags: ["for_profit", "nonprofit"] as TagType[],
        pinned: a.pinned ?? false,
      }));
    return [...apiPrompts, ...ALL_PROMPTS]; // API/KB first (higher quality), static below
  }, [apiData]);

  const isLive = apiData?.source === "db" && !!apiData?.items?.length;

  // IDs of "new" prompts — DB-backed ones not in the static set
  const newPromptIds = useMemo(() => {
    if (!apiData?.items?.length) return new Set<string>();
    const staticTitles = new Set(ALL_PROMPTS.map((p) => p.title.toLowerCase()));
    return new Set(
      apiData.items
        .filter((a) => !staticTitles.has(a.title.toLowerCase()))
        .map((a) => a.id as string)
    );
  }, [apiData]);

  // Personalization helpers
  const companyName = useMemo(() => {
    if (!user?.full_name) return "your company";
    const firstName = user.full_name.split(" ")[0];
    return `${firstName}'s startup`;
  }, [user?.full_name]);

  const sector = user?.sector || "[your sector]";
  const stage = user?.stage || "[your stage]";

  function personalize(content: string): string {
    return content
      .replace(/{{company_name}}/g, companyName)
      .replace(/{{sector}}/g, sector)
      .replace(/{{stage}}/g, stage);
  }

  // Filter by founder_type tag
  const tagFiltered = useMemo<Prompt[]>(() => {
    if (!user?.founder_type) return allPrompts;
    return allPrompts.filter((p) =>
      p.tags.includes(user.founder_type as TagType)
    );
  }, [user?.founder_type, allPrompts]);

  // Pinned prompts from tag-filtered set
  const pinnedPrompts = useMemo(
    () => tagFiltered.filter((p) => p.pinned),
    [tagFiltered]
  );

  // Category + search filtered (includes Featured tab)
  const displayed = useMemo<Prompt[]>(() => {
    return tagFiltered.filter((p) => {
      const matchesTab =
        activeTab === "All" ||
        (activeTab === "Featured" ? p.pinned :
         activeTab === "New"      ? newPromptIds.has(p.id)
                                  : p.category === activeTab);
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.content.toLowerCase().includes(q) ||
        p.outcome.toLowerCase().includes(q);
      return matchesTab && matchesSearch;
    });
  }, [tagFiltered, activeTab, searchQuery, newPromptIds]);

  function handleCopy(id: string, content: string) {
    navigator.clipboard.writeText(content).catch(() => {});
    setCopiedId(id);
    toast({ title: "Copied to clipboard" });
    setTimeout(() => setCopiedId(null), 2000);
    // Track usage for DB-backed prompts (non-static IDs are UUIDs, not "d1"/"f1" etc.)
    if (id.length > 5) {
      apiClient.post(`/prompts/${id}/use`, {}).catch(() => {});
    }
  }

  function handleToggleExpand(id: string) {
    setExpandedId((prev) => (prev === id ? null : id));
  }

  const hasPersonalization = !!user?.sector || !!user?.stage;

  return (
    <div className="max-w-5xl mx-auto w-full space-y-8 animate-fade-in pb-16">

      {/* ── Header ── */}
      <div className="space-y-1">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-[8px] bg-primary/10">
            <BookOpen className="h-6 w-6 text-primary" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-sans text-2xl lg:text-3xl font-bold">
                Founder OS
              </h1>
              {isLive && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 bg-emerald-500/10 border border-emerald-500/20 rounded-full px-2 py-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live
                </span>
              )}
            </div>
            <p className="text-muted-foreground text-sm mt-0.5">
              {allPrompts.length} prompts built for how founders actually work
            </p>
          </div>
        </div>

        {/* Personalization banner */}
        {hasPersonalization && (
          <div className="mt-4 inline-flex items-center gap-2 bg-primary/5 border border-primary/20 rounded-[8px] px-4 py-2.5 text-sm">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-foreground/80">
              Showing prompts for{" "}
              <span className="font-semibold text-foreground">
                {sector}
              </span>{" "}
              founders at{" "}
              <span className="font-semibold text-foreground">
                {stage}
              </span>{" "}
              stage — prompts pre-fill your context
            </span>
          </div>
        )}
      </div>

      {/* ── Pinned / Today's Recommended row ── */}
      {pinnedPrompts.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Today's Recommended
            </h2>
          </div>
          <div className="flex gap-4 overflow-x-auto pb-2 scrollbar-thin">
            {pinnedPrompts.map((p) => (
              <PinnedCard
                key={p.id}
                prompt={p}
                personalizedContent={personalize(p.content)}
                copiedId={copiedId}
                onCopy={handleCopy}
                onExpand={(id) => {
                  setExpandedId(id);
                  // Scroll to main grid — tab switch if needed
                  if (activeTab !== "All" && activeTab !== p.category) {
                    setActiveTab("All");
                  }
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* ── Search bar ── */}
      <div className="relative max-w-xl">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input
          placeholder="Search prompts by title, outcome, or keyword..."
          className="pl-10 h-11 bg-card border-2 rounded-[8px] focus-visible:ring-primary/30"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery("")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* ── Category tabs ── */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
        {CATEGORIES.map((cat) => {
          const isActive = activeTab === cat;
          const isSpecial = cat === "All" || cat === "New" || cat === "Featured";
          const catConfig = !isSpecial ? CATEGORY_CONFIG[cat as CategoryType] : null;
          return (
            <button
              key={cat}
              onClick={() => setActiveTab(cat)}
              className={`flex-shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] text-sm font-medium transition-all ${
                isActive
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-card border-2 border-border text-muted-foreground hover:text-foreground hover:border-primary/30"
              }`}
            >
              {catConfig && (
                <span
                  className={`w-1.5 h-1.5 rounded-full ${catConfig.dot} ${
                    isActive ? "opacity-75" : ""
                  }`}
                />
              )}
              {cat === "New" ? (
                <span className="flex items-center gap-1">✨ New</span>
              ) : cat === "Featured" ? (
                <span className="flex items-center gap-1">⭐ Featured</span>
              ) : cat}
              {!isSpecial && (
                <span
                  className={`text-xs rounded-full px-1.5 py-0.5 ${
                    isActive
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {tagFiltered.filter((p) => p.category === cat).length}
                </span>
              )}
              {cat === "New" && newPromptIds.size > 0 && (
                <span
                  className={`text-xs rounded-full px-1.5 py-0.5 ${
                    isActive
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-emerald-500/20 text-emerald-600"
                  }`}
                >
                  {newPromptIds.size}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── Results count ── */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {displayed.length === 0
            ? "No prompts match"
            : `${displayed.length} prompt${displayed.length !== 1 ? "s" : ""}`}
          {searchQuery && (
            <span>
              {" "}
              for{" "}
              <span className="font-medium text-foreground">
                "{searchQuery}"
              </span>
            </span>
          )}
        </p>
        {searchQuery && (
          <button
            onClick={() => setSearchQuery("")}
            className="text-xs text-primary hover:underline"
          >
            Clear search
          </button>
        )}
      </div>

      {/* ── Prompt grid ── */}
      {displayed.length === 0 ? (
        <div className="text-center py-24 bg-card border-2 border-dashed border-border rounded-[8px]">
          <BookOpen className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-30" />
          <h3 className="text-lg font-semibold mb-1">No prompts found</h3>
          <p className="text-muted-foreground text-sm max-w-xs mx-auto">
            Try a different keyword or switch to "All" categories.
          </p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => {
              setSearchQuery("");
              setActiveTab("All");
            }}
          >
            Reset filters
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {displayed.map((p) => (
            <div key={p.id} className="relative">
              {newPromptIds.has(p.id) && (
                <span className="absolute -top-2 -right-2 z-10 bg-emerald-500 text-white text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full shadow-sm">
                  New
                </span>
              )}
              <PromptCard
                prompt={p}
                personalizedContent={personalize(p.content)}
                isExpanded={expandedId === p.id}
                onToggleExpand={handleToggleExpand}
                copiedId={copiedId}
                onCopy={handleCopy}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
