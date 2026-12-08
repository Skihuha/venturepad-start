import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, ArrowRight, TrendingUp, Heart, Leaf, Users } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiClient } from "@/lib/api-client";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { cn } from "@/lib/utils";
import {
  SECTORS, STAGES, COUNTRIES, SUB_VERTICALS, BUSINESS_MODELS,
  CUSTOMER_SEGMENTS, REVENUE_RANGES, FUNDING_RANGES, TagSelect,
} from "./AuthPage";

const FOUNDER_TYPES = [
  { value: "for_profit", label: "For-Profit Startup", icon: TrendingUp },
  { value: "non_profit", label: "Non-Profit / NGO", icon: Heart },
  { value: "social_enterprise", label: "Social Enterprise", icon: Leaf },
  { value: "cooperative", label: "Cooperative / Community", icon: Users },
];

// Shown right after a Google OAuth signup, which (unlike email/password signup)
// has no multi-step wizard to collect startup_name/sector/stage/country — without
// this, those founders would have an empty profile and get materially worse
// investor matching. Skipped entirely if the profile is already filled in.
export default function CompleteProfilePage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [checking, setChecking] = useState(true);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState("");
  const [founderType, setFounderType] = useState("for_profit");
  const [startupName, setStartupName] = useState("");
  const [country, setCountry] = useState("Nigeria");
  const [sector, setSector] = useState("Fintech");
  const [stage, setStage] = useState("mvp");
  const [subVertical, setSubVertical] = useState("");
  const [businessModel, setBusinessModel] = useState("");
  const [customerSegment, setCustomerSegment] = useState("");
  const [revenueRange, setRevenueRange] = useState("");
  const [fundingRange, setFundingRange] = useState("");
  const [fundingTarget, setFundingTarget] = useState("");
  const [operatingCountries, setOperatingCountries] = useState<string[]>([]);

  useEffect(() => {
    apiClient.get<any>("/personalization/profile")
      .then((profile) => {
        if (profile.startup_name && profile.sector && profile.country) {
          // Already complete (e.g. returning Google user) — nothing to do here.
          navigate("/dashboard", { replace: true });
          return;
        }
        if (profile.full_name && profile.full_name !== "Founder") setFullName(profile.full_name);
        setChecking(false);
      })
      .catch(() => setChecking(false));
  }, [navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !startupName.trim()) {
      toast({ title: "A couple fields still needed", description: "Full name and startup name are required.", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      await apiClient.put("/personalization/profile", {
        full_name: fullName,
        founder_type: founderType,
        startup_name: startupName,
        country,
        sector,
        stage,
        sub_vertical: subVertical,
        business_model: businessModel,
        target_customer_segment: customerSegment,
        monthly_revenue_range: revenueRange,
        funding_raised_range: fundingRange,
        funding_target: fundingTarget,
        operating_countries: operatingCountries,
      });
      navigate("/dashboard", { replace: true });
    } catch (err: any) {
      toast({ title: "Couldn't save", description: err?.detail || err?.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <div className="w-full max-w-[420px]">
        <div className="flex items-center justify-center mb-8">
          <VenturePrepLogo size="lg" />
        </div>
        <Card className="p-8 shadow-none rounded-3xl bg-card border border-border">
          <div className="text-center mb-6">
            <h1 className="text-2xl font-extrabold">One last step</h1>
            <p className="text-sm text-muted-foreground mt-1">Tell us about your company so we can personalise your matches.</p>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Full Name *</label>
              <Input placeholder="e.g. Amara Osei" value={fullName} onChange={(e) => setFullName(e.target.value)} required
                className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Organisation Type</label>
              <div className="grid grid-cols-2 gap-2">
                {FOUNDER_TYPES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => setFounderType(t.value)}
                    className={cn(
                      "flex items-center gap-2 p-2.5 rounded-lg border text-xs font-medium text-left transition-colors",
                      founderType === t.value ? "border-primary bg-primary/5 text-foreground" : "border-border text-muted-foreground hover:border-primary/30"
                    )}
                  >
                    <t.icon className="h-3.5 w-3.5 shrink-0" /> {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {founderType === "for_profit" ? "Startup Name *" : "Organisation Name *"}
              </label>
              <Input placeholder="e.g. Paystack" value={startupName} onChange={(e) => setStartupName(e.target.value)} required
                className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Country / Region *</label>
              <select value={country} onChange={(e) => setCountry(e.target.value)}
                className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sector *</label>
                <select value={sector} onChange={(e) => setSector(e.target.value)}
                  className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                  {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Stage *</label>
                <select value={stage} onChange={(e) => setStage(e.target.value)}
                  className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                  {STAGES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
            </div>

            {!!SUB_VERTICALS[sector]?.length && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{sector} Specialisation (optional)</label>
                <select value={subVertical} onChange={(e) => setSubVertical(e.target.value)}
                  className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                  <option value="">Select one (optional)</option>
                  {SUB_VERTICALS[sector].map((sv) => <option key={sv} value={sv}>{sv}</option>)}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Business Model (optional)</label>
                <select value={businessModel} onChange={(e) => setBusinessModel(e.target.value)}
                  className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                  <option value="">Select (optional)</option>
                  {BUSINESS_MODELS.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Target Customer (optional)</label>
                <select value={customerSegment} onChange={(e) => setCustomerSegment(e.target.value)}
                  className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                  <option value="">Select (optional)</option>
                  {CUSTOMER_SEGMENTS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Monthly Revenue (optional)</label>
                <select value={revenueRange} onChange={(e) => setRevenueRange(e.target.value)}
                  className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                  <option value="">Select (optional)</option>
                  {REVENUE_RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Funding Raised (optional)</label>
                <select value={fundingRange} onChange={(e) => setFundingRange(e.target.value)}
                  className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                  <option value="">Select (optional)</option>
                  {FUNDING_RANGES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Funding Target (optional)</label>
              <Input placeholder="e.g. $750K seed round" value={fundingTarget} onChange={(e) => setFundingTarget(e.target.value)}
                className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
            </div>

            <TagSelect
              label="Also operating in (optional)"
              options={COUNTRIES.filter((c) => c !== country)}
              selected={operatingCountries}
              onChange={setOperatingCountries}
            />

            <Button type="submit" size="lg" className="w-full h-11 font-semibold border-0 mt-2" disabled={saving}
              style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}>
              {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Finish Setup <ArrowRight className="h-4 w-4 ml-2" />
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
