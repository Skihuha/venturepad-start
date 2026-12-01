// Shared advisor/investor application submission — used by both the
// email/password signup wizard (AuthPage.tsx) and the Google OAuth callback
// (AuthCallbackPage.tsx) so the request bodies stay in exactly one place.

export interface AdvisorApplicationData {
  full_name: string;
  bio: string;
  linkedin_url: string;
  portfolio_url?: string;
  expertise_areas: string[];
  years_experience: string;
  geography: string;
  why_join?: string;
}

export interface InvestorApplicationData {
  full_name: string;
  firm_name?: string;
  title?: string;
  investor_type?: string;
  linkedin_url?: string;
  check_size_min_usd?: string | number;
  check_size_max_usd?: string | number;
  target_sectors: string[];
  target_stages: string[];
  target_geographies: string[];
  target_business_models: string[];
}

import { apiClient } from "@/lib/api-client";

// Both submit through apiClient → Lovable Cloud route → public.role_applications.
// `token` is kept in the signature for existing callers; the Supabase session
// already carries the user's identity.

export async function submitAdvisorApplication(_token: string, data: AdvisorApplicationData): Promise<boolean> {
  try {
    await apiClient.post("/advisor/apply", {
      full_name: data.full_name,
      bio: data.bio,
      linkedin_url: data.linkedin_url,
      portfolio_url: data.portfolio_url || undefined,
      expertise_areas: data.expertise_areas,
      sector_focus: [] as string[],
      years_experience: data.years_experience,
      geography: data.geography,
      why_join: data.why_join || undefined,
    });
    return true;
  } catch (err) {
    console.warn("Advisor application submission error:", err);
    return false;
  }
}

export async function submitInvestorApplication(_token: string, data: InvestorApplicationData): Promise<{ ok: boolean; autoVerified?: boolean }> {
  try {
    const body = await apiClient.post<{ auto_verified?: boolean }>("/investor/apply", {
      full_name: data.full_name,
      firm_name: data.firm_name || undefined,
      title: data.title || undefined,
      investor_type: data.investor_type || undefined,
      linkedin_url: data.linkedin_url || undefined,
      check_size_min_usd: data.check_size_min_usd ? Number(data.check_size_min_usd) : undefined,
      check_size_max_usd: data.check_size_max_usd ? Number(data.check_size_max_usd) : undefined,
      target_sectors: data.target_sectors,
      target_stages: data.target_stages,
      target_geographies: data.target_geographies,
      target_business_models: data.target_business_models,
    });
    return { ok: true, autoVerified: !!body?.auto_verified };
  } catch (err) {
    console.warn("Investor application submission error:", err);
    return { ok: false };
  }
}
