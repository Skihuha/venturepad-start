import { describe, it, expect } from "vitest";
import { stepMissing, allProfileStepsMissing, type SignupData } from "@/lib/signup-validation";

const base: SignupData = {
  role: "founder", founder_type: "for_profit", startup_name: "Acme", sector: "Fintech", stage: "seed",
  impact_mission: "", funding_target: "$500K", sub_vertical: "Payments", business_model: "B2B",
  target_customer_segment: "SMEs", monthly_revenue_range: "1k_10k", funding_raised_range: "none",
  linkedin_url: "", portfolio_url: "", years_experience: "", geography: "", expertise_areas: [], bio: "", why_join: "",
  firm_name: "", title: "", investor_type: "", target_sectors: [], target_stages: [], target_business_models: [],
  check_size_min_usd: "", check_size_max_usd: "", full_name: "Amara Osei", email: "a@acme.co", password: "longenough",
};

describe("sign-up completeness", () => {
  it("passes a complete founder with no country", () => {
    expect(allProfileStepsMissing(base)).toEqual([]);
    expect(stepMissing(base, 4)).toEqual([]);
  });

  it("requires the raise target and company details", () => {
    const d = { ...base, funding_target: "", business_model: "", monthly_revenue_range: "" };
    expect(stepMissing(d, 2)).toContain("Raise target");
    expect(stepMissing(d, 3)).toEqual(["Business model", "Monthly revenue"]);
  });

  it("requires the specialisation only when the sector has a list", () => {
    expect(stepMissing({ ...base, sub_vertical: "" }, 3)).toContain("Specialisation");
    expect(stepMissing({ ...base, sector: "Other", sub_vertical: "" }, 3)).toEqual([]);
  });

  it("requires the impact mission for non-profits", () => {
    expect(stepMissing({ ...base, founder_type: "non_profit" }, 2)).toContain("Impact mission");
  });

  it("requires investor thesis but not geographies", () => {
    const inv: SignupData = {
      ...base, role: "investor", full_name: "Jane", firm_name: "Fund", title: "Partner", investor_type: "VC",
      linkedin_url: "https://linkedin.com/in/x", target_sectors: ["Fintech"], target_stages: ["seed"],
      target_business_models: ["B2B"], check_size_min_usd: "25000", check_size_max_usd: "500000",
    };
    expect(allProfileStepsMissing(inv)).toEqual([]);
    expect(stepMissing({ ...inv, check_size_max_usd: "100" }, 2)).toEqual(["Check size max (must be at least the min)"]);
    expect(stepMissing({ ...inv, title: "" }, 1)).toEqual(["Title"]);
  });

  it("requires every advisor field including portfolio and motivation", () => {
    const adv: SignupData = { ...base, role: "advisor", years_experience: "5-10", linkedin_url: "x", geography: "East Africa" };
    expect(stepMissing(adv, 1)).toEqual(["Portfolio / website"]);
    expect(stepMissing({ ...adv, bio: "Ex-VC" }, 3)).toEqual(["Why you want to advise"]);
  });

  it("checks the login step", () => {
    expect(stepMissing({ ...base, password: "short" }, 4)).toEqual(["Password (10+ characters)"]);
    expect(stepMissing({ ...base, email: "nope" }, 4)).toEqual(["Email address"]);
  });
});
