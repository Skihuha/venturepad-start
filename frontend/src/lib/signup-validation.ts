// ── Sign-up completeness ─────────────────────────────────────────────────────
// Every sign-up field is required except the country fields (primary country,
// "also operating in", investor target geographies). These answers feed the
// investor graph, so a step can't be passed with any of them blank.
// Pure functions so the rules are unit-tested and shared by AuthPage and
// CompleteProfilePage (the post-Google profile form).

import { SUB_VERTICALS_KEYS_WITH_OPTIONS } from "./signup-options";

export interface SignupData {
  role: "founder" | "advisor" | "investor";
  founder_type: string;
  startup_name: string;
  sector: string;
  stage: string;
  impact_mission: string;
  funding_target: string;
  sub_vertical: string;
  business_model: string;
  target_customer_segment: string;
  monthly_revenue_range: string;
  funding_raised_range: string;
  linkedin_url: string;
  portfolio_url: string;
  years_experience: string;
  geography: string;
  expertise_areas: string[];
  bio: string;
  why_join: string;
  firm_name: string;
  title: string;
  investor_type: string;
  target_sectors: string[];
  target_stages: string[];
  target_business_models: string[];
  check_size_min_usd: string;
  check_size_max_usd: string;
  full_name: string;
  email: string;
  password: string;
}

const blank = (v: string | undefined | null) => !v || !String(v).trim();

export function isNonProfitType(t: string): boolean {
  return t === "non_profit" || t === "social_enterprise" || t === "cooperative";
}

/** Founder profile fields (used by both the wizard's steps 1–3 and CompleteProfilePage). */
export function founderProfileMissing(d: Pick<SignupData,
  "full_name" | "founder_type" | "startup_name" | "sector" | "stage" | "impact_mission" | "funding_target">): string[] {
  const m: string[] = [];
  if (blank(d.full_name)) m.push("Full name");
  if (blank(d.founder_type)) m.push("Organisation type");
  if (blank(d.startup_name)) m.push(isNonProfitType(d.founder_type) ? "Organisation name" : "Startup name");
  if (blank(d.sector)) m.push("Sector");
  if (blank(d.stage)) m.push("Stage");
  if (isNonProfitType(d.founder_type) && blank(d.impact_mission)) m.push("Impact mission");
  if (blank(d.funding_target)) m.push(isNonProfitType(d.founder_type) ? "Funding target" : "Raise target");
  return m;
}

export function founderDetailsMissing(d: Pick<SignupData,
  "sector" | "sub_vertical" | "business_model" | "target_customer_segment" | "monthly_revenue_range" | "funding_raised_range">): string[] {
  const m: string[] = [];
  if (SUB_VERTICALS_KEYS_WITH_OPTIONS.has(d.sector) && blank(d.sub_vertical)) m.push("Specialisation");
  if (blank(d.business_model)) m.push("Business model");
  if (blank(d.target_customer_segment)) m.push("Target customer");
  if (blank(d.monthly_revenue_range)) m.push("Monthly revenue");
  if (blank(d.funding_raised_range)) m.push("Funding raised so far");
  return m;
}

export function credentialsMissing(d: Pick<SignupData, "email" | "password">): string[] {
  const m: string[] = [];
  if (blank(d.email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim())) m.push("Email address");
  if ((d.password || "").length < 10) m.push("Password (10+ characters)");
  return m;
}

export function advisorBackgroundMissing(d: SignupData): string[] {
  const m: string[] = [];
  if (blank(d.full_name)) m.push("Full name");
  if (blank(d.years_experience)) m.push("Years of experience");
  if (blank(d.linkedin_url)) m.push("LinkedIn URL");
  if (blank(d.portfolio_url)) m.push("Portfolio / website");
  if (blank(d.geography)) m.push("Geography");
  return m;
}

export function investorBackgroundMissing(d: SignupData): string[] {
  const m: string[] = [];
  if (blank(d.full_name)) m.push("Full name");
  if (blank(d.firm_name)) m.push("Firm / fund name");
  if (blank(d.title)) m.push("Title");
  if (blank(d.investor_type)) m.push("Investor type");
  if (blank(d.linkedin_url)) m.push("LinkedIn URL");
  return m;
}

export function investorThesisMissing(d: SignupData): string[] {
  const m: string[] = [];
  if (d.target_sectors.length === 0) m.push("Target sectors");
  if (d.target_stages.length === 0) m.push("Target stages");
  if (d.target_business_models.length === 0) m.push("Business models");
  const min = Number(d.check_size_min_usd), max = Number(d.check_size_max_usd);
  if (blank(d.check_size_min_usd) || !(min > 0)) m.push("Check size min");
  if (blank(d.check_size_max_usd) || !(max > 0)) m.push("Check size max");
  else if (min > 0 && max < min) m.push("Check size max (must be at least the min)");
  return m;
}

/**
 * Fields still missing on a given wizard step.
 * Founder:  0 role · 1 organisation type · 2 profile · 3 company details · 4 login
 * Advisor:  0 role · 1 background · 2 expertise · 3 story · 4 login
 * Investor: 0 role · 1 background · 2 thesis · 3 login
 */
export function stepMissing(d: SignupData, step: number): string[] {
  if (step === 0) return d.role ? [] : ["Role"];
  if (d.role === "founder") {
    if (step === 1) return blank(d.founder_type) ? ["Organisation type"] : [];
    if (step === 2) return founderProfileMissing(d).filter((f) => f !== "Organisation type");
    if (step === 3) return founderDetailsMissing(d);
    return credentialsMissing(d);
  }
  if (d.role === "advisor") {
    if (step === 1) return advisorBackgroundMissing(d);
    if (step === 2) return d.expertise_areas.length ? [] : ["Expertise areas"];
    if (step === 3) {
      const m: string[] = [];
      if (blank(d.bio)) m.push("Professional bio");
      if (blank(d.why_join)) m.push("Why you want to advise");
      return m;
    }
    return credentialsMissing(d);
  }
  if (step === 1) return investorBackgroundMissing(d);
  if (step === 2) return investorThesisMissing(d);
  return credentialsMissing(d);
}

/** Every step before the login step — used before handing the form to Google. */
export function allProfileStepsMissing(d: SignupData): string[] {
  const last = d.role === "investor" ? 3 : 4;
  const out: string[] = [];
  for (let s = 0; s < last; s++) out.push(...stepMissing(d, s));
  return out;
}
