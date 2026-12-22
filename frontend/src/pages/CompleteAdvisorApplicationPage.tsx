import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, ArrowRight, UserCheck, Hourglass } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiClient } from "@/lib/api-client";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { EXPERTISE_OPTIONS, GEOGRAPHY_OPTIONS, TagSelect } from "./AuthPage";

// Shown right after a Google OAuth signup as an advisor — mirrors the depth of
// the email/password advisor application wizard (background, expertise, bio),
// since signInWithOAuth has no multi-step form of its own. Submits to the same
// /advisor/apply endpoint used by email signup, so both paths land in the same
// admin-review queue with the same required fields.
export default function CompleteAdvisorApplicationPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [fullName, setFullName] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [yearsExperience, setYearsExperience] = useState("3-5");
  const [geography, setGeography] = useState("East Africa");
  const [expertiseAreas, setExpertiseAreas] = useState<string[]>([]);
  const [bio, setBio] = useState("");
  const [whyJoin, setWhyJoin] = useState("");

  useEffect(() => {
    apiClient.get<any>("/advisor/application-status")
      .then((status) => {
        if (status.status && status.status !== "not_applied") {
          // Already applied (e.g. returning user) — nothing to do here.
          navigate("/advisor/panel", { replace: true });
          return;
        }
        setChecking(false);
      })
      .catch(() => setChecking(false));

    apiClient.get<any>("/personalization/profile").then((p) => {
      if (p.full_name && p.full_name !== "Founder") setFullName(p.full_name);
    }).catch(() => {});
  }, [navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !linkedinUrl.trim() || !bio.trim()) {
      toast({ title: "A few fields still needed", description: "Full name, LinkedIn, and bio are required.", variant: "destructive" });
      return;
    }
    if (expertiseAreas.length === 0) {
      toast({ title: "Select expertise", description: "Choose at least one area of expertise.", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.post("/advisor/apply", {
        full_name: fullName,
        bio,
        linkedin_url: linkedinUrl,
        portfolio_url: portfolioUrl || undefined,
        expertise_areas: expertiseAreas,
        sector_focus: [],
        years_experience: yearsExperience,
        geography,
        why_join: whyJoin || undefined,
      });
      navigate("/advisor/panel", { replace: true });
    } catch (err: any) {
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

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background py-10">
      <div className="w-full max-w-[420px]">
        <div className="flex items-center justify-center mb-8">
          <VenturePrepLogo size="lg" />
        </div>
        <Card className="p-8 shadow-none rounded-3xl bg-card border border-border">
          <div className="text-center mb-6">
            <div className="h-12 w-12 rounded-[8px] bg-primary/10 flex items-center justify-center mx-auto mb-3">
              <UserCheck className="h-6 w-6 text-primary" />
            </div>
            <h1 className="text-2xl font-extrabold">Finish your advisor application</h1>
            <p className="text-sm text-muted-foreground mt-1">A few details for admin review — takes about a minute.</p>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="complete-advisor-application-full-name" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Full Name *</label>
              <Input id="complete-advisor-application-full-name" placeholder="e.g. Jane Osei" value={fullName} onChange={(e) => setFullName(e.target.value)} required
                className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="complete-advisor-application-years-experience" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Years Experience *</label>
                <select id="complete-advisor-application-years-experience" value={yearsExperience} onChange={(e) => setYearsExperience(e.target.value)}
                  className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                  <option value="1-3">1–3 years</option>
                  <option value="3-5">3–5 years</option>
                  <option value="5-10">5–10 years</option>
                  <option value="10+">10+ years</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="complete-advisor-application-geography" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Geography *</label>
                <select id="complete-advisor-application-geography" value={geography} onChange={(e) => setGeography(e.target.value)}
                  className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                  {GEOGRAPHY_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="complete-advisor-application-linkedin-url" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">LinkedIn URL *</label>
              <Input id="complete-advisor-application-linkedin-url" placeholder="https://linkedin.com/in/..." value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} required
                className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="complete-advisor-application-portfolio-website" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Portfolio / Website (optional)</label>
              <Input id="complete-advisor-application-portfolio-website" placeholder="https://..." value={portfolioUrl} onChange={(e) => setPortfolioUrl(e.target.value)}
                className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
            </div>

            <TagSelect label="Expertise Areas * (select all that apply)" options={EXPERTISE_OPTIONS} selected={expertiseAreas} onChange={setExpertiseAreas} />

            <div className="space-y-1.5">
              <label htmlFor="complete-advisor-application-professional-bio" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Professional Bio *</label>
              <Textarea id="complete-advisor-application-professional-bio" placeholder="e.g. I was VP of Investments at a pan-African VC, reviewed 300+ startups annually for 7 years..."
                value={bio} onChange={(e) => setBio(e.target.value)} rows={4} required
                className="resize-none bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="complete-advisor-application-why-do-you-want-to-advise-on" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Why do you want to advise on VenturePrep? (optional)</label>
              <Textarea id="complete-advisor-application-why-do-you-want-to-advise-on" placeholder="What motivates you to help African founders..."
                value={whyJoin} onChange={(e) => setWhyJoin(e.target.value)} rows={2}
                className="resize-none bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
            </div>

            <div className="p-3 rounded-[8px] bg-brand-500/5 border border-brand-200 text-xs space-y-1">
              <p className="font-semibold text-accent"><Hourglass className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle" />Approval required</p>
              <p className="text-muted-foreground">An admin reviews your application within 48 hours. You'll be notified by email.</p>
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
