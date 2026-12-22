import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, ArrowRight, Landmark, CheckCircle } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiClient } from "@/lib/api-client";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { cn } from "@/lib/utils";
import { SECTORS, STAGES, COUNTRIES, BUSINESS_MODELS, TagSelect } from "./AuthPage";

// Shown right after a Google OAuth signup as an investor — mirrors the depth
// of the email/password investor wizard (background + thesis). Submits to the
// same /investor/apply endpoint, which runs the hybrid work-email verification
// (personal domains rejected outright; a work domain matching an existing
// InvestorListing auto-verifies instantly, otherwise it falls to admin review).
export default function CompleteInvestorApplicationPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<null | { autoVerified: boolean }>(null);

  const [fullName, setFullName] = useState("");
  const [firmName, setFirmName] = useState("");
  const [title, setTitle] = useState("");
  const [investorType, setInvestorType] = useState("VC");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [targetSectors, setTargetSectors] = useState<string[]>([]);
  const [targetStages, setTargetStages] = useState<string[]>([]);
  const [targetGeographies, setTargetGeographies] = useState<string[]>([]);
  const [targetBusinessModels, setTargetBusinessModels] = useState<string[]>([]);
  const [checkSizeMin, setCheckSizeMin] = useState("");
  const [checkSizeMax, setCheckSizeMax] = useState("");

  useEffect(() => {
    apiClient.get<any>("/investor/application-status")
      .then((status) => {
        if (status.status && status.status !== "not_applied") {
          navigate("/investor/dashboard", { replace: true });
          return;
        }
        setChecking(false);
      })
      .catch(() => setChecking(false));
  }, [navigate]);

  const toggleStage = (value: string) => {
    setTargetStages((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !firmName.trim() || !linkedinUrl.trim()) {
      toast({ title: "A few fields still needed", description: "Full name, firm name, and LinkedIn are required.", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      const body = await apiClient.post<any>("/investor/apply", {
        full_name: fullName,
        firm_name: firmName,
        title: title || undefined,
        investor_type: investorType,
        linkedin_url: linkedinUrl,
        check_size_min_usd: checkSizeMin ? Number(checkSizeMin) : undefined,
        check_size_max_usd: checkSizeMax ? Number(checkSizeMax) : undefined,
        target_sectors: targetSectors,
        target_stages: targetStages,
        target_geographies: targetGeographies,
        target_business_models: targetBusinessModels,
      });
      setResult({ autoVerified: !!body.auto_verified });
    } catch {
      toast({ title: "Couldn't submit application", description: "Please try again.", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (result) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-background">
        <div className="max-w-lg w-full text-center space-y-6 animate-in fade-in">
          <div className={cn("h-20 w-20 rounded-full flex items-center justify-center mx-auto",
            result.autoVerified ? "bg-green-500/10" : "bg-brand-500/10")}>
            <CheckCircle className={cn("h-10 w-10", result.autoVerified ? "text-green-500" : "text-brand-500")} />
          </div>
          <h1 className="font-sans text-3xl font-bold">{result.autoVerified ? "You're verified!" : "Application Submitted!"}</h1>
          <p className="text-muted-foreground text-lg leading-relaxed max-w-md mx-auto">
            {result.autoVerified
              ? "We recognised your firm's work email domain, so your account is verified — you're in."
              : "We couldn't auto-match your firm to our directory, so a quick admin review is needed before you get deal-flow access."}
          </p>
          <Button size="lg" onClick={() => navigate("/investor/dashboard")}>Go to Dashboard</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background py-10">
      <div className="w-full max-w-[420px]">
        <div className="flex items-center justify-center mb-8">
          <VenturePrepLogo size="lg" />
        </div>
        <Card className="p-8 shadow-none rounded-3xl bg-card border border-border">
          <div className="text-center mb-6">
            <div className="h-12 w-12 rounded-[8px] bg-primary/10 flex items-center justify-center mx-auto mb-3">
              <Landmark className="h-6 w-6 text-primary" />
            </div>
            <h1 className="text-2xl font-extrabold">Finish your investor application</h1>
            <p className="text-sm text-muted-foreground mt-1">Firm details and thesis — verified via your work email.</p>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="complete-investor-application-full-name" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Full Name *</label>
              <Input id="complete-investor-application-full-name" placeholder="e.g. Jane Osei" value={fullName} onChange={(e) => setFullName(e.target.value)} required
                className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="complete-investor-application-firm-fund-name" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Firm / Fund Name *</label>
                <Input id="complete-investor-application-firm-fund-name" placeholder="e.g. Novastar Ventures" value={firmName} onChange={(e) => setFirmName(e.target.value)} required
                  className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="complete-investor-application-title" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Title</label>
                <Input id="complete-investor-application-title" placeholder="e.g. Principal" value={title} onChange={(e) => setTitle(e.target.value)}
                  className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="complete-investor-application-investor-type" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Investor Type *</label>
              <select id="complete-investor-application-investor-type" value={investorType} onChange={(e) => setInvestorType(e.target.value)}
                className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                <option value="VC">VC</option>
                <option value="Angel">Angel</option>
                <option value="DFI">DFI</option>
                <option value="Family Office">Family Office</option>
                <option value="Accelerator">Accelerator</option>
                <option value="Corporate">Corporate / CVC</option>
                <option value="Impact fund">Impact fund</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="complete-investor-application-linkedin-url" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">LinkedIn URL *</label>
              <Input id="complete-investor-application-linkedin-url" placeholder="https://linkedin.com/in/..." value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} required
                className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
            </div>

            <TagSelect label="Target Sectors (optional)" options={SECTORS} selected={targetSectors} onChange={setTargetSectors} />

            <div role="group" aria-label="Target Stages" className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Target Stages (optional)</p>
              <div className="flex flex-wrap gap-2">
                {STAGES.map((s) => {
                  const selected = targetStages.includes(s.value);
                  return (
                    <button aria-pressed={!!selected} key={s.value} type="button" onClick={() => toggleStage(s.value)}
                      className={cn("px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all",
                        selected ? "bg-primary text-primary-foreground border-primary" : "bg-transparent text-muted-foreground border-border hover:border-primary/40")}>
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <TagSelect label="Target Geographies (optional)" options={COUNTRIES} selected={targetGeographies} onChange={setTargetGeographies} />
            <TagSelect label="Business Models (optional)" options={BUSINESS_MODELS} selected={targetBusinessModels} onChange={setTargetBusinessModels} />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="complete-investor-application-check-size-min" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Check Size Min (USD)</label>
                <Input id="complete-investor-application-check-size-min" type="number" placeholder="e.g. 25000" value={checkSizeMin} onChange={(e) => setCheckSizeMin(e.target.value)}
                  className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="complete-investor-application-check-size-max" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Check Size Max (USD)</label>
                <Input id="complete-investor-application-check-size-max" type="number" placeholder="e.g. 500000" value={checkSizeMax} onChange={(e) => setCheckSizeMax(e.target.value)}
                  className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
              </div>
            </div>

            <Button type="submit" size="lg" className="w-full h-11 font-semibold border-0 mt-2" disabled={submitting}
              style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Submit Application <ArrowRight className="h-4 w-4 ml-2" />
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
