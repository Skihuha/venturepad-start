import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Settings2,
  Brain,
  Target,
  Zap,
  Globe,
  TrendingUp,
  Users,
  Heart,
  Flame,
  Bookmark,
  Save,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

// ── Types ─────────────────────────────────────────────────────────────────────
interface PersonalizationProfile {
  investor_persona?: string;
  feedback_tone?: string;
  target_raise_usd?: number;
  funding_target?: string;
  traction_summary?: string;
  hardest_objection?: string;
  ai_coach_persona?: string;
  saved_investor_ids?: string[];
  roadmap_data?: Record<string, unknown>;
  startup_name?: string;
  sector?: string;
  stage?: string;
  country?: string;
  founder_type?: string;
}

// ── Constants ─────────────────────────────────────────────────────────────────
const SECTORS = [
  "Fintech",
  "Healthtech",
  "Agritech",
  "Edtech",
  "Cleantech",
  "Logistics",
  "E-commerce",
  "SaaS",
  "Media",
  "Other",
];

const STAGES = ["Pre-seed", "Seed", "Series A", "Series B", "Growth"];

const INVESTOR_PERSONAS = [
  { id: "vc_institutional", label: "VC (institutional)", icon: TrendingUp, color: "text-blue-500", bg: "bg-blue-500/10" },
  { id: "angel_investor", label: "Angel investor", icon: Users, color: "text-brand-500", bg: "bg-brand-500/10" },
  { id: "impact_fund", label: "Impact fund", icon: Heart, color: "text-rose-500", bg: "bg-rose-500/10" },
  { id: "dfi", label: "DFI / Development finance", icon: Globe, color: "text-emerald-500", bg: "bg-emerald-500/10" },
  { id: "accelerator", label: "Accelerator", icon: Zap, color: "text-purple-500", bg: "bg-purple-500/10" },
  { id: "family_office", label: "Family office", icon: Bookmark, color: "text-indigo-500", bg: "bg-indigo-500/10" },
];

const FEEDBACK_TONES = [
  {
    id: "brutal",
    label: "Brutal",
    description: "No filter. Every flaw exposed.",
    icon: Flame,
    color: "text-red-500",
    border: "border-red-500/50",
    activeBg: "bg-red-500/8",
  },
  {
    id: "balanced",
    label: "Balanced",
    description: "Honest feedback with constructive framing.",
    icon: Target,
    color: "text-blue-500",
    border: "border-blue-500/50",
    activeBg: "bg-blue-500/8",
  },
  {
    id: "coaching",
    label: "Coaching",
    description: "Growth-focused. Every weakness is an opportunity.",
    icon: Brain,
    color: "text-emerald-500",
    border: "border-emerald-500/50",
    activeBg: "bg-emerald-500/8",
  },
];

const AI_COACH_PERSONAS = [
  {
    id: "vc_partner",
    emoji: "🏦",
    label: "VC Partner",
    description: "Institutional lens. Metrics-first, pattern-matching from 500+ deals.",
  },
  {
    id: "african_angel",
    emoji: "🌍",
    label: "African Angel",
    description: "Local market expertise. Knows the ecosystem, the players, the real barriers.",
  },
  {
    id: "impact_fund",
    emoji: "💚",
    label: "Impact Fund Lead",
    description: "Returns and mission. Looks for both commercial viability and social proof.",
  },
  {
    id: "brutal_critic",
    emoji: "🔥",
    label: "Brutal Critic",
    description: "Tears it apart before an investor does. No ego, only truth.",
  },
];

const FUNDRAISING_STAGES = [
  { label: "Preparing Materials", description: "Deck, financials, and data room in progress." },
  { label: "Warm Intros", description: "Building relationships and getting introductions." },
  { label: "First Meetings", description: "Pitching to investors for the first time." },
  { label: "Due Diligence", description: "Investors are reviewing your business in depth." },
  { label: "Term Sheet", description: "You have a term sheet on the table." },
  { label: "Closed", description: "Round successfully closed. Congratulations!" },
];

// ── Section wrapper ───────────────────────────────────────────────────────────
function SectionCard({
  icon: Icon,
  title,
  subtitle,
  children,
  className,
}: {
  icon: React.ElementType;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("p-6", className)}>
      <div className="flex items-start gap-3 mb-5">
        <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
          <Icon className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h2 className="font-sans font-bold text-lg leading-tight">{title}</h2>
          {subtitle && (
            <p className="text-sm text-muted-foreground mt-0.5">{subtitle}</p>
          )}
        </div>
      </div>
      {children}
    </Card>
  );
}

// ── Saved chip ────────────────────────────────────────────────────────────────
function SavedChip({ visible }: { visible: boolean }) {
  return (
    <div
      className={cn(
        "inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-sm font-medium transition-all duration-300",
        visible ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-1 pointer-events-none"
      )}
    >
      <CheckCircle2 className="h-4 w-4" />
      Saved
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function PersonalizationPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [profile, setProfile] = useState<PersonalizationProfile>({});
  const [fundraisingStageIndex, setFundraisingStageIndex] = useState<number>(0);
  const [savedVisible, setSavedVisible] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedChipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(false);

  // ── Fetch profile ──────────────────────────────────────────────────────────
  const { data: remoteProfile, isLoading } = useQuery<PersonalizationProfile>({
    queryKey: ["personalizationProfile"],
    queryFn: () => apiClient.get<PersonalizationProfile>("/personalization/profile"),
    staleTime: 2 * 60_000,
  });

  // Populate local state once remote data arrives
  useEffect(() => {
    if (remoteProfile) {
      setProfile(remoteProfile);
      // Derive fundraising stage from roadmap_data if stored there
      const idx = (remoteProfile.roadmap_data as any)?.fundraising_stage_index;
      if (typeof idx === "number") {
        setFundraisingStageIndex(idx);
      }
      isMountedRef.current = true;
    }
  }, [remoteProfile]);

  // ── Save mutation ──────────────────────────────────────────────────────────
  const saveMutation = useMutation({
    mutationFn: (body: PersonalizationProfile) =>
      apiClient.put<PersonalizationProfile>("/personalization/profile", body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["personalizationProfile"] });
      setSavedVisible(true);
      if (savedChipTimerRef.current) clearTimeout(savedChipTimerRef.current);
      savedChipTimerRef.current = setTimeout(() => setSavedVisible(false), 2000);
    },
    onError: () => {
      toast({ title: "Failed to save settings", variant: "destructive" });
    },
  });

  // ── Debounced auto-save ───────────────────────────────────────────────────
  const triggerAutoSave = useCallback(
    (updated: PersonalizationProfile, stageIdx: number) => {
      if (!isMountedRef.current) return;
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        saveMutation.mutate({
          ...updated,
          roadmap_data: {
            ...(updated.roadmap_data ?? {}),
            fundraising_stage_index: stageIdx,
          },
        });
      }, 1500);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // ── Field change handler ──────────────────────────────────────────────────
  const handleChange = <K extends keyof PersonalizationProfile>(
    field: K,
    value: PersonalizationProfile[K]
  ) => {
    setProfile((prev) => {
      const updated = { ...prev, [field]: value };
      triggerAutoSave(updated, fundraisingStageIndex);
      return updated;
    });
  };

  const handleStageChange = (idx: number) => {
    setFundraisingStageIndex(idx);
    const updatedProfile = { ...profile };
    triggerAutoSave(updatedProfile, idx);
  };

  // ── Save all (explicit) ───────────────────────────────────────────────────
  const handleSaveAll = () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    saveMutation.mutate({
      ...profile,
      roadmap_data: {
        ...(profile.roadmap_data ?? {}),
        fundraising_stage_index: fundraisingStageIndex,
      },
    });
  };

  const isSaving = saveMutation.isPending;
  const savedCount = profile.saved_investor_ids?.length ?? 0;

  // ── Loading skeleton ───────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="max-w-3xl mx-auto space-y-6 animate-fade-in">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-4 w-72" />
          </div>
          <Skeleton className="h-10 w-28" />
        </div>
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="p-6 space-y-4">
            <div className="flex items-center gap-3">
              <Skeleton className="h-9 w-9 rounded-lg" />
              <Skeleton className="h-6 w-40" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Skeleton className="h-10 rounded-md" />
              <Skeleton className="h-10 rounded-md" />
            </div>
          </Card>
        ))}
      </div>
    );
  }

  // ── Main render ────────────────────────────────────────────────────────────
  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-fade-in pb-12">
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl lg:text-3xl font-bold flex items-center gap-2">
            <Settings2 className="h-7 w-7 text-primary" />
            Your Profile
          </h1>
          <p className="text-muted-foreground mt-1 text-sm max-w-md">
            These settings personalize every AI feature — pitches, simulations, and investor matches.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <SavedChip visible={savedVisible} />
          <Button onClick={handleSaveAll} disabled={isSaving} className="gap-2 shrink-0">
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save All
          </Button>
        </div>
      </div>

      {/* ── 1. Startup Identity ──────────────────────────────────────────── */}
      <SectionCard
        icon={Globe}
        title="Startup Identity"
        subtitle="The basics that ground every AI output."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="startup_name">Startup Name</Label>
            <Input
              id="startup_name"
              placeholder="e.g. AgriFlow"
              value={profile.startup_name ?? ""}
              onChange={(e) => handleChange("startup_name", e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sector">Sector</Label>
            <Select
              value={profile.sector ?? ""}
              onValueChange={(v) => handleChange("sector", v)}
            >
              <SelectTrigger id="sector">
                <SelectValue placeholder="Select sector" />
              </SelectTrigger>
              <SelectContent>
                {SECTORS.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="stage">Stage</Label>
            <Select
              value={profile.stage ?? ""}
              onValueChange={(v) => handleChange("stage", v)}
            >
              <SelectTrigger id="stage">
                <SelectValue placeholder="Select stage" />
              </SelectTrigger>
              <SelectContent>
                {STAGES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="funding_target">Funding Target</Label>
            <Input
              id="funding_target"
              placeholder="e.g. $500k, $2M"
              value={profile.funding_target ?? ""}
              onChange={(e) => handleChange("funding_target", e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="country">Country</Label>
            <Input
              id="country"
              placeholder="e.g. Kenya, Nigeria, Ghana"
              value={profile.country ?? ""}
              onChange={(e) => handleChange("country", e.target.value)}
            />
          </div>
        </div>
      </SectionCard>

      {/* ── 2. Pitch Intelligence ────────────────────────────────────────── */}
      <SectionCard
        icon={Brain}
        title="Pitch Intelligence"
        subtitle="Sharpen AI feedback with your real traction and investor context."
      >
        <div className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="traction_summary">Traction Summary</Label>
            <Textarea
              id="traction_summary"
              placeholder="e.g. $40k MRR, 1,200 active users, 3 enterprise pilots signed, 25% MoM growth"
              rows={3}
              className="resize-none"
              value={profile.traction_summary ?? ""}
              onChange={(e) => handleChange("traction_summary", e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="hardest_objection">Hardest Objection You Face</Label>
            <Input
              id="hardest_objection"
              placeholder="e.g. 'Market is too small' / 'Too early'"
              value={profile.hardest_objection ?? ""}
              onChange={(e) => handleChange("hardest_objection", e.target.value)}
            />
          </div>

          {/* Investor persona selector */}
          <div className="space-y-2">
            <Label>Target Investor Type</Label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {INVESTOR_PERSONAS.map((p) => {
                const Icon = p.icon;
                const isSelected = profile.investor_persona === p.id;
                return (
                  <button
                    key={p.id}
                    onClick={() => handleChange("investor_persona", p.id)}
                    className={cn(
                      "relative p-3 rounded-[8px] border-2 text-left transition-all focus:outline-none",
                      isSelected
                        ? "border-primary bg-primary/8 shadow-[0_0_0_3px_hsl(var(--primary)/0.15)]"
                        : "border-border bg-card hover:border-primary/40 hover:bg-card"
                    )}
                  >
                    {isSelected && (
                      <CheckCircle2 className="h-3.5 w-3.5 text-primary absolute top-2 right-2" />
                    )}
                    <div className="flex items-center gap-2 mb-1">
                      <div
                        className={cn(
                          "h-7 w-7 rounded-md flex items-center justify-center",
                          p.bg
                        )}
                      >
                        <Icon className={cn("h-3.5 w-3.5", p.color)} />
                      </div>
                    </div>
                    <span className="text-xs font-semibold leading-snug">{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </SectionCard>

      {/* ── 3. Feedback Preferences ─────────────────────────────────────── */}
      <SectionCard
        icon={Target}
        title="Feedback Preferences"
        subtitle="How should the AI deliver critique?"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {FEEDBACK_TONES.map((tone) => {
            const Icon = tone.icon;
            const isSelected = profile.feedback_tone === tone.id;
            return (
              <button
                key={tone.id}
                onClick={() => handleChange("feedback_tone", tone.id)}
                className={cn(
                  "p-4 rounded-[8px] border-2 text-left transition-all focus:outline-none",
                  isSelected
                    ? `${tone.border} ${tone.activeBg} shadow-sm`
                    : "border-border bg-card hover:border-primary/30"
                )}
              >
                <div className="flex items-center justify-between mb-2">
                  <Icon className={cn("h-5 w-5", tone.color)} />
                  {isSelected && <CheckCircle2 className="h-4 w-4 text-primary" />}
                </div>
                <p className="font-sans font-bold text-sm mb-1">{tone.label}</p>
                <p className="text-xs text-muted-foreground leading-snug">{tone.description}</p>
              </button>
            );
          })}
        </div>
      </SectionCard>

      {/* ── 4. AI Coaching Persona ───────────────────────────────────────── */}
      <SectionCard
        icon={Zap}
        title="AI Coaching Persona"
        subtitle="Who's in your corner during simulations?"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {AI_COACH_PERSONAS.map((persona) => {
            const isSelected = profile.ai_coach_persona === persona.id;
            return (
              <button
                key={persona.id}
                onClick={() => handleChange("ai_coach_persona", persona.id)}
                className={cn(
                  "p-4 rounded-[8px] border-2 text-left transition-all focus:outline-none",
                  isSelected
                    ? "border-primary bg-primary/8 shadow-[0_0_0_3px_hsl(var(--primary)/0.15)]"
                    : "border-border bg-card hover:border-primary/40"
                )}
              >
                <div className="flex items-start justify-between mb-2">
                  <span className="text-2xl leading-none" role="img" aria-label={persona.label}>
                    {persona.emoji}
                  </span>
                  {isSelected && <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />}
                </div>
                <p className="font-sans font-bold text-sm mb-1">{persona.label}</p>
                <p className="text-xs text-muted-foreground leading-snug">{persona.description}</p>
              </button>
            );
          })}
        </div>
      </SectionCard>

      {/* ── 5. Fundraising Stage Progress ───────────────────────────────── */}
      <SectionCard
        icon={TrendingUp}
        title="Fundraising Journey"
        subtitle="Where are you in your fundraise right now?"
      >
        {/* Step bar */}
        <div className="space-y-5">
          <div className="relative flex items-center justify-between">
            {/* connector line */}
            <div className="absolute top-4 left-0 right-0 h-0.5 bg-border z-0" />
            <div
              className="absolute top-4 left-0 h-0.5 bg-primary z-0 transition-all duration-500"
              style={{
                width:
                  fundraisingStageIndex === 0
                    ? "0%"
                    : `${(fundraisingStageIndex / (FUNDRAISING_STAGES.length - 1)) * 100}%`,
              }}
            />

            {FUNDRAISING_STAGES.map((stage, i) => {
              const isActive = i === fundraisingStageIndex;
              const isPast = i < fundraisingStageIndex;
              return (
                <button
                  key={i}
                  onClick={() => handleStageChange(i)}
                  className={cn(
                    "relative z-10 flex flex-col items-center gap-1.5 focus:outline-none group",
                  )}
                >
                  <div
                    className={cn(
                      "h-8 w-8 rounded-full border-2 flex items-center justify-center text-xs font-bold transition-all",
                      isActive
                        ? "bg-primary border-primary text-primary-foreground scale-110 shadow-[0_0_0_4px_hsl(var(--primary)/0.2)]"
                        : isPast
                        ? "bg-primary/20 border-primary text-primary"
                        : "bg-background border-border text-muted-foreground group-hover:border-primary/50"
                    )}
                  >
                    {isPast ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
                  </div>
                  <span
                    className={cn(
                      "text-[10px] font-medium text-center hidden sm:block max-w-[70px] leading-tight",
                      isActive ? "text-primary" : "text-muted-foreground"
                    )}
                  >
                    {stage.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Active stage detail */}
          <div className="rounded-[8px] border border-primary/20 bg-primary/5 px-4 py-3 flex items-start gap-3">
            <div className="h-7 w-7 rounded-full bg-primary flex items-center justify-center shrink-0 mt-0.5">
              <span className="text-primary-foreground text-xs font-bold">
                {fundraisingStageIndex + 1}
              </span>
            </div>
            <div>
              <p className="font-sans font-bold text-sm text-primary">
                {FUNDRAISING_STAGES[fundraisingStageIndex].label}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {FUNDRAISING_STAGES[fundraisingStageIndex].description}
              </p>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* ── 6. Investor Watchlist ────────────────────────────────────────── */}
      <SectionCard
        icon={Bookmark}
        title="Investor Watchlist"
        subtitle="Investors you've saved for outreach."
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
              <Users className="h-6 w-6 text-primary" />
            </div>
            <div>
              <p className="font-sans font-bold text-lg leading-tight">
                {savedCount}
                <span className="text-muted-foreground font-normal text-base ml-1">
                  investor{savedCount !== 1 ? "s" : ""} saved
                </span>
              </p>
              <p className="text-sm text-muted-foreground">
                {savedCount === 0
                  ? "Start building your target list."
                  : "Your curated list of target investors."}
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            onClick={() => navigate("/investors")}
            className="gap-2 shrink-0"
          >
            <Globe className="h-4 w-4" />
            View Investors
          </Button>
        </div>

        {savedCount > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 gap-1.5">
              <Bookmark className="h-3 w-3" />
              {savedCount} on your watchlist
            </Badge>
            <Badge variant="outline" className="text-muted-foreground">
              Go to Investors to manage
            </Badge>
          </div>
        )}
      </SectionCard>

      {/* ── Sticky save footer ───────────────────────────────────────────── */}
      <div className="sticky bottom-0 left-0 right-0 py-3 flex items-center justify-between bg-background/80 backdrop-blur border-t border-border">
        <p className="text-xs text-muted-foreground">
          Changes auto-save after 1.5 seconds.
        </p>
        <div className="flex items-center gap-3">
          <SavedChip visible={savedVisible} />
          <Button onClick={handleSaveAll} disabled={isSaving} size="sm" className="gap-2">
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save All
          </Button>
        </div>
      </div>
    </div>
  );
}
