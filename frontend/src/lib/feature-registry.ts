import { LayoutDashboard, Database, BarChart3, Award, UserCheck, Users, Briefcase, Wrench, Layers2, Target, AudioWaveform, Crown, Scale, UserSearch, Dna, PenLine } from "@/components/icons";
import { PARKED_FEATURE_KEYS } from "@/lib/mvp";

// Single source of truth for every toggleable feature -- what's shown in the
// first-login FeaturePicker, and what AppLayout.tsx's nav filters against. Keep
// `key` stable once shipped (it's persisted in FounderProfile.enabled_features);
// only `label`/`icon`/`description` are safe to change freely.

export type FeatureGroup = "nav" | "agents" | "toolbox";

export interface FeatureDef {
  key: string;
  label: string;
  href: string;
  icon: React.ElementType;
  description?: string;
  group: FeatureGroup;
  /** Lives on Home ("Your workspace"), not in the nav bar (Investor tracker, Advisors).
   *  The bar keeps only what founders reach for every day; phones list these under More. */
  onHome?: boolean;
  alwaysOn?: boolean;       // Dashboard (the way back to the picker) and the Investor Match (core paid offer)
  defaultEnabled: boolean;  // starter set for a founder who's never chosen
}

/** Every feature, parked ones included (see lib/mvp.ts). */
export const ALL_FEATURES: FeatureDef[] = [
  { key: "dashboard", label: "Home", href: "/dashboard", icon: LayoutDashboard, group: "nav", alwaysOn: true, defaultEnabled: true, description: "Your home base — readiness score, top priority action, and quick links to everything else. Always on." },
  { key: "opportunities", label: "Funding", href: "/opportunities", icon: Award, group: "nav", description: "A live feed of grants, accelerators, and open investor calls curated for your sector and stage — worth checking whenever you're looking for what to apply to next.", defaultEnabled: true },
  { key: "vault", label: "Founder Vault", href: "/project", icon: Database, group: "nav", description: "Your startup's knowledge base — upload your deck, traction, and team info once, and every AI agent reads it to give you sharper, more specific feedback.", defaultEnabled: true },
  { key: "advisors", onHome: true, label: "Advisors", href: "/advisors", icon: UserCheck, group: "nav", description: "Book 1:1 time with vetted operators and investors for hands-on help — deck reviews, intros, or strategy sessions, paid per engagement.", defaultEnabled: true },
  { key: "market-intel", label: "Market", href: "/market-intelligence", icon: BarChart3, group: "nav", description: "Recent funding deals, market signals, and investor activity in your sector — useful once you're actively fundraising and want to know who's writing checks.", defaultEnabled: false },
  { key: "events", alwaysOn: true, label: "Events", href: "/sessions", icon: Users, group: "nav", description: "Live group sessions and community events with other founders and mentors — join scheduled calls and workshops. Always on.", defaultEnabled: true },
  { key: "gee", onHome: true, label: "Application helper", href: "/gee/helper", icon: PenLine, group: "nav", description: "Paste the questions from a grant or accelerator form; Gee drafts each answer from your Founder Vault, within the word limit, and saves the ones you approve for next time.", defaultEnabled: true },
  { key: "crm", onHome: true, label: "Investor tracker", href: "/crm", icon: Briefcase, group: "nav", description: "A lightweight pipeline to track every investor you've contacted — stage, last touch, and notes, so nothing falls through the cracks during a raise.", defaultEnabled: false },
  { key: "toolbox", label: "Toolbox", href: "/toolbox", icon: Wrench, group: "toolbox", description: "Runway, dilution, SAFE, loan, and cap table calculators — quick financial math you'll reach for constantly while planning a raise.", defaultEnabled: false },
  { key: "agent0", label: "Founder DNA", href: "/agent0", icon: Dna, group: "agents", description: "A structured assessment of your founder profile and readiness — helps every other agent tailor its feedback to how you actually think and work.", defaultEnabled: true },
  { key: "agent1-deck", label: "Deck Doctor", href: "/deck/review", icon: Layers2, group: "agents", description: "Upload your pitch deck for slide-by-slide investor feedback and concrete rewrites.", defaultEnabled: false },
  { key: "agent2-sim", label: "Pitch Simulator", href: "/simulation", icon: Target, group: "agents", description: "Practice pitching to a simulated VC that pushes back like a real investor would — a rehearsal room before the real thing.", defaultEnabled: false },
  { key: "agent3-pitch", label: "Pitch Master", href: "/pitch", icon: AudioWaveform, group: "agents", description: "Record your pitch delivery and get feedback on pacing, filler words, and confidence — for how you say it, not what's on the slide.", defaultEnabled: false },
  { key: "agent4-diy", label: "DIY King", href: "/diy", icon: Crown, group: "agents", description: "Curated prompts and skills to get more out of your own LLM subscription — for founders who'd rather self-serve than use the built-in agents.", defaultEnabled: false },
  { key: "agent5-terms", label: "Deal Room", href: "/term-sheet", icon: Scale, group: "agents", description: "Check a term sheet or SAFE before you sign, and model your raise: dilution, SAFE conversion, runway and cap table.", defaultEnabled: true },
  { key: "agent-investors", label: "Investor Match", href: "/investor-agent", icon: UserSearch, group: "agents", alwaysOn: true, description: "Confirm your sector, stage, country and raise — get the 5 (or 10) investors who fit best, why they fit, who to contact there, and founders they've backed who can introduce you.", defaultEnabled: true },
];

/** What the app shows: everything that isn't parked for after the MVP. */
export const FEATURE_REGISTRY: FeatureDef[] = ALL_FEATURES.filter((f) => !PARKED_FEATURE_KEYS.has(f.key));

/** Every visible feature starts switched ON for a new founder: someone who taps
 * "Continue" without reading still sees everything we have, and turns off what
 * they don't need (here or later from the Dashboard). `defaultEnabled` is kept
 * on each entry only as a record of the old starter set. */
export const DEFAULT_ENABLED_KEYS = FEATURE_REGISTRY.map((f) => f.key);

/** Fail OPEN: null/undefined (not-yet-onboarded, loading, or a fetch error) always
 * shows everything -- nav items only disappear from an explicit, successfully-saved list. */
export function filterByEnabled<T extends { key?: string; alwaysOn?: boolean }>(
  items: T[],
  enabled: string[] | null | undefined
): T[] {
  if (enabled == null) return items;
  return items.filter((i) => i.alwaysOn || (i.key && enabled.includes(i.key)));
}
