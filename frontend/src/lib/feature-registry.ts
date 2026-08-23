import {
  LayoutDashboard, Database, BarChart3, Award, UserCheck, Users, Briefcase, Wrench,
  Brain, Layers2, Target, AudioWaveform, Crown, Scale,
} from "lucide-react";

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
  alwaysOn?: boolean;       // true only for Dashboard -- the only way back to the picker
  defaultEnabled: boolean;  // starter set for a founder who's never chosen
}

export const FEATURE_REGISTRY: FeatureDef[] = [
  { key: "dashboard", label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, group: "nav", alwaysOn: true, defaultEnabled: true },
  { key: "opportunities", label: "Opportunities", href: "/opportunities", icon: Award, group: "nav", description: "Grants, accelerators, and open investor calls", defaultEnabled: true },
  { key: "vault", label: "Vault", href: "/project", icon: Database, group: "nav", description: "Your founder knowledge base and saved context", defaultEnabled: true },
  { key: "advisors", label: "Advisors", href: "/advisors", icon: UserCheck, group: "nav", description: "Book vetted experts for hands-on help", defaultEnabled: true },
  { key: "market-intel", label: "Market Intel", href: "/market-intelligence", icon: BarChart3, group: "nav", description: "Recent deals, market signals, investor and company data", defaultEnabled: false },
  { key: "events", label: "Events", href: "/sessions", icon: Users, group: "nav", description: "Group sessions and community events", defaultEnabled: false },
  { key: "crm", label: "CRM", href: "/crm", icon: Briefcase, group: "nav", description: "Track your investor outreach pipeline", defaultEnabled: false },
  { key: "toolbox", label: "Toolbox", href: "/toolbox", icon: Wrench, group: "toolbox", description: "Runway, dilution, SAFE, loan, cap table calculators", defaultEnabled: false },
  { key: "agent0", label: "A0 · Founder DNA", href: "/agent0", icon: Brain, group: "agents", description: "Psychological readiness & founder profile", defaultEnabled: true },
  { key: "agent1-deck", label: "A1 · Deck Master", href: "/deck/build", icon: Layers2, group: "agents", description: "Build & review your pitch deck", defaultEnabled: false },
  { key: "agent2-sim", label: "A2 · Investor Sim", href: "/simulation", icon: Target, group: "agents", description: "VC interrogation simulator", defaultEnabled: false },
  { key: "agent3-pitch", label: "A3 · Pitch Master", href: "/pitch", icon: AudioWaveform, group: "agents", description: "Pitch delivery coach", defaultEnabled: false },
  { key: "agent4-diy", label: "A4 · DIY King", href: "/diy", icon: Crown, group: "agents", description: "Prompts & skills for your LLM", defaultEnabled: false },
  { key: "agent5-terms", label: "A5 · Deal Interrogator", href: "/term-sheet", icon: Scale, group: "agents", description: "VC term sheet & dilution audit", defaultEnabled: false },
];

export const DEFAULT_ENABLED_KEYS = FEATURE_REGISTRY.filter((f) => f.defaultEnabled).map((f) => f.key);

/** Fail OPEN: null/undefined (not-yet-onboarded, loading, or a fetch error) always
 * shows everything -- nav items only disappear from an explicit, successfully-saved list. */
export function filterByEnabled<T extends { key: string; alwaysOn?: boolean }>(
  items: T[],
  enabled: string[] | null | undefined
): T[] {
  if (enabled == null) return items;
  return items.filter((i) => i.alwaysOn || enabled.includes(i.key));
}
