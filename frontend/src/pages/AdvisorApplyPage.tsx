import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { UserCheck, Send, CheckCircle, Loader2, ChevronLeft, ArrowRight, Clock, XCircle, LogIn } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";

type ApplicationStatus = "not_applied" | "pending" | "approved" | "rejected";

const EXPERTISE_OPTIONS = [
  "Pitch Decks", "Financial Modeling", "B2B SaaS", "Go-To-Market",
  "Due Diligence", "Fundraising Strategy", "Storytelling & Narrative",
  "Legal & Term Sheets", "Product Strategy", "Africa Market Entry",
  "Impact / ESG Reporting", "Grant Writing",
];

const SECTOR_OPTIONS = [
  "Fintech", "Agtech", "Healthtech", "Edtech", "Logistics",
  "E-commerce", "Climate/Cleantech", "SaaS / B2B", "Social Impact", "Other",
];

const GEOGRAPHY_OPTIONS = [
  "East Africa", "West Africa", "Southern Africa", "North Africa",
  "Pan-Africa", "Global / Diaspora",
];

function MultiSelect({
  options, selected, onChange, label,
}: { options: string[]; selected: string[]; onChange: (v: string[]) => void; label: string }) {
  const toggle = (o: string) =>
    onChange(selected.includes(o) ? selected.filter((x) => x !== o) : [...selected, o]);
  return (
    <div role="group" aria-label={label} className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button aria-pressed={!!(selected.includes(o))}
            key={o} type="button" onClick={() => toggle(o)}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all",
              selected.includes(o)
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-muted text-muted-foreground border-border hover:border-primary/40"
            )}
          >
            {o}
          </button>
        ))}
      </div>
      {selected.length === 0 && (
        <p className="text-xs text-muted-foreground">Select at least one</p>
      )}
    </div>
  );
}

export default function AdvisorApplyPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const { toast } = useToast();
  const userEmail = useAuthStore((s) => s.user?.email);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const [checkingStatus, setCheckingStatus] = useState(true);
  const [existingStatus, setExistingStatus] = useState<ApplicationStatus>("not_applied");
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated) {
      setCheckingStatus(false);
      return;
    }
    apiClient
      .get<{ status: ApplicationStatus; rejection_reason?: string | null }>("/advisor/application-status")
      .then((res) => {
        setExistingStatus(res.status);
        setRejectionReason(res.rejection_reason || null);
      })
      .catch(() => setExistingStatus("not_applied"))
      .finally(() => setCheckingStatus(false));
  }, [isAuthenticated]);

  const [form, setForm] = useState({
    full_name: "",
    linkedin_url: "",
    portfolio_url: "",
    years_experience: "3-5",
    geography: "East Africa",
    expertise_areas: [] as string[],
    sector_focus: [] as string[],
    bio: "",
    why_join: "",
  });

  const set = (k: keyof typeof form, v: any) => setForm((f) => ({ ...f, [k]: v }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.full_name || !form.bio || !form.linkedin_url) {
      toast({ title: "Incomplete", description: "Please fill all required fields.", variant: "destructive" });
      return;
    }
    if (form.expertise_areas.length === 0) {
      toast({ title: "Select expertise", description: "Choose at least one area of expertise.", variant: "destructive" });
      return;
    }

    setLoading(true);
    try {
      await apiClient.post("/advisor/apply", form);
      setSubmitted(true);
    } catch (err: any) {
      toast({ title: "Submission Failed", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (checkingStatus) {
    return (
      <div className="max-w-xl mx-auto py-24 text-center">
        <Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" />
      </div>
    );
  }

  if (existingStatus === "pending" && !submitted) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center animate-in fade-in space-y-6">
        <div className="h-24 w-24 rounded-full bg-brand-500/10 flex items-center justify-center mx-auto">
          <Clock className="h-12 w-12 text-brand-500" />
        </div>
        <h1 className="font-sans text-3xl font-bold">Application Under Review</h1>
        <p className="text-muted-foreground text-lg max-w-md mx-auto leading-relaxed">
          We've got your application. Our team typically reviews within <strong>48 hours</strong>
          {userEmail ? <> — we'll email <strong>{userEmail}</strong> with the decision.</> : "."}
        </p>
        <Button variant="outline" size="lg" onClick={() => navigate("/")}>
          Back to Home
        </Button>
      </div>
    );
  }

  if (existingStatus === "approved" && !submitted) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center animate-in fade-in space-y-6">
        <div className="h-24 w-24 rounded-full bg-green-500/10 flex items-center justify-center mx-auto">
          <CheckCircle className="h-12 w-12 text-green-500" />
        </div>
        <h1 className="font-sans text-3xl font-bold">You're Already an Advisor</h1>
        <p className="text-muted-foreground text-lg max-w-md mx-auto leading-relaxed">
          Your application was approved. Head to your dashboard to manage requests.
        </p>
        <Button size="lg" onClick={() => navigate("/advisor/panel")} className="gap-2">
          <ArrowRight className="h-4 w-4" /> Go to Advisor Dashboard
        </Button>
      </div>
    );
  }

  if (existingStatus === "rejected" && !submitted) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center animate-in fade-in space-y-6">
        <div className="h-24 w-24 rounded-full bg-rose-500/10 flex items-center justify-center mx-auto">
          <XCircle className="h-12 w-12 text-rose-500" />
        </div>
        <h1 className="font-sans text-3xl font-bold">Application Not Approved</h1>
        <p className="text-muted-foreground text-lg max-w-md mx-auto leading-relaxed">
          {rejectionReason || "Your application wasn't approved this time."}
        </p>
        <p className="text-sm text-muted-foreground">You're welcome to update your details and reapply.</p>
        <Button size="lg" onClick={() => setExistingStatus("not_applied")} className="gap-2">
          <Send className="h-4 w-4" /> Reapply
        </Button>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center animate-in fade-in space-y-6">
        <div className="h-24 w-24 rounded-full bg-green-500/10 flex items-center justify-center mx-auto">
          <CheckCircle className="h-12 w-12 text-green-500" />
        </div>
        <h1 className="font-sans text-3xl font-bold">Application Received!</h1>
        <p className="text-muted-foreground text-lg max-w-md mx-auto leading-relaxed">
          Thank you, <strong>{form.full_name}</strong>. Our team will review your credentials within
          <strong> 48 hours</strong>{userEmail ? <> and notify you at <strong>{userEmail}</strong></> : null}.
        </p>
        <div className="p-4 rounded-[8px] bg-primary/5 border border-primary/20 text-sm text-muted-foreground max-w-sm mx-auto">
          <p className="font-semibold text-foreground mb-1">What happens next?</p>
          <ol className="text-left space-y-1 list-decimal list-inside">
            <li>Admin reviews your application</li>
            <li>You receive an email approval</li>
            <li>Log in to access your Advisor Dashboard</li>
          </ol>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
          <Button size="lg" onClick={() => window.location.href = '/login'} className="gap-2">
            <LogIn className="h-4 w-4" /> Log In Now
          </Button>
          <Button variant="outline" size="lg" onClick={() => window.location.href = '/'}>
            Back to Home
          </Button>
        </div>
      </div>
    );
  }

  const STEPS = [
    "Your Background",
    "Areas of Expertise",
    "Your Story",
  ];

  return (
    <div className="max-w-2xl mx-auto py-10 space-y-8 animate-in fade-in">
      {/* Header */}
      <div className="text-center space-y-2">
        <div className="h-14 w-14 rounded-[8px] bg-primary/10 flex items-center justify-center mx-auto mb-4">
          <UserCheck className="h-7 w-7 text-primary" />
        </div>
        <h1 className="font-sans text-2xl lg:text-3xl font-bold">Join the Expert Advisor Network</h1>
        <p className="text-muted-foreground max-w-md mx-auto">
          Help African founders secure funding. Monetise your expertise and make real impact.
        </p>
      </div>

      {/* Progress */}
      <div className="flex items-center gap-2 justify-center">
        {STEPS.map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            <div className={cn(
              "h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors",
              i < step ? "bg-primary text-primary-foreground" :
              i === step ? "bg-primary/20 text-primary border-2 border-primary" :
              "bg-muted text-muted-foreground"
            )}>
              {i < step ? "✓" : i + 1}
            </div>
            <span className={cn("text-xs font-semibold hidden sm:block", i === step ? "text-foreground" : "text-muted-foreground")}>
              {s}
            </span>
            {i < STEPS.length - 1 && <div className="h-0.5 w-6 sm:w-12 bg-border mx-1" />}
          </div>
        ))}
      </div>

      <Card className="p-8 shadow-none border-border/70 rounded-[8px]">
        <form onSubmit={handleSubmit} className="space-y-6">

          {/* ── STEP 0: BACKGROUND ── */}
          {step === 0 && (
            <div className="space-y-5 animate-in fade-in slide-in-from-bottom-4">
              <div className="space-y-1.5">
                <Label htmlFor="fn" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Full Name *</Label>
                <Input id="fn" value={form.full_name} onChange={(e) => set("full_name", e.target.value)} placeholder="Jane Osei" required className="h-11" />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="li" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">LinkedIn URL *</Label>
                <Input id="li" value={form.linkedin_url} onChange={(e) => set("linkedin_url", e.target.value)} placeholder="https://linkedin.com/in/..." required className="h-11" />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="po" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Portfolio / Website (optional)</Label>
                <Input id="po" value={form.portfolio_url} onChange={(e) => set("portfolio_url", e.target.value)} placeholder="https://..." className="h-11" />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="advisor-apply-years-of-experience" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Years of Experience *</Label>
                  <select id="advisor-apply-years-of-experience" value={form.years_experience} onChange={(e) => set("years_experience", e.target.value)}
                    className="flex h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                    <option value="1-3">1–3 years</option>
                    <option value="3-5">3–5 years</option>
                    <option value="5-10">5–10 years</option>
                    <option value="10+">10+ years</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="advisor-apply-geography" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Geography *</Label>
                  <select id="advisor-apply-geography" value={form.geography} onChange={(e) => set("geography", e.target.value)}
                    className="flex h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                    {GEOGRAPHY_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </div>
              </div>

              <Button type="button" size="lg" className="w-full"
                disabled={!form.full_name || !form.linkedin_url}
                onClick={() => setStep(1)}>
                Next: Expertise <ArrowRight className="h-4 w-4 ml-2" />
              </Button>
            </div>
          )}

          {/* ── STEP 1: EXPERTISE ── */}
          {step === 1 && (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4">
              <MultiSelect
                label="Areas of Expertise * (select all that apply)"
                options={EXPERTISE_OPTIONS}
                selected={form.expertise_areas}
                onChange={(v) => set("expertise_areas", v)}
              />
              <MultiSelect
                label="Sector Focus * (select all that apply)"
                options={SECTOR_OPTIONS}
                selected={form.sector_focus}
                onChange={(v) => set("sector_focus", v)}
              />
              <div className="flex gap-3 pt-2">
                <Button type="button" variant="outline" onClick={() => setStep(0)} className="flex-1">
                  <ChevronLeft className="h-4 w-4 mr-1" /> Back
                </Button>
                <Button type="button" disabled={form.expertise_areas.length === 0}
                  onClick={() => setStep(2)} className="flex-1">
                  Next: Your Story <ArrowRight className="h-4 w-4 ml-2" />
                </Button>
              </div>
            </div>
          )}

          {/* ── STEP 2: STORY ── */}
          {step === 2 && (
            <div className="space-y-5 animate-in fade-in slide-in-from-bottom-4">
              <div className="space-y-1.5">
                <Label htmlFor="bio" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Professional Bio * <span className="normal-case text-muted-foreground font-normal">(this appears on your public advisor profile)</span>
                </Label>
                <Textarea id="bio" value={form.bio} onChange={(e) => set("bio", e.target.value)}
                  placeholder="e.g. I was VP of Investments at a pan-African VC, reviewed 300+ startups annually for 7 years. I now help founders build airtight narratives and defensible financial models..."
                  rows={5} required className="resize-none" />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="why" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Why do you want to advise on VenturePrep? (optional)
                </Label>
                <Textarea id="why" value={form.why_join} onChange={(e) => set("why_join", e.target.value)}
                  placeholder="What motivates you to support African founders..."
                  rows={3} className="resize-none" />
              </div>

              {/* Summary box */}
              <div className="p-4 rounded-[8px] bg-muted/40 border text-xs space-y-1">
                <p className="font-semibold text-foreground mb-1.5">Application Summary</p>
                <div className="flex justify-between"><span className="text-muted-foreground">Name</span><span className="font-medium">{form.full_name}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Experience</span><span className="font-medium">{form.years_experience} yrs</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Geography</span><span className="font-medium">{form.geography}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Expertise</span><span className="font-medium text-right max-w-[60%]">{form.expertise_areas.join(", ")}</span></div>
              </div>

              <div className="flex gap-3">
                <Button type="button" variant="outline" onClick={() => setStep(1)} className="flex-1">
                  <ChevronLeft className="h-4 w-4 mr-1" /> Back
                </Button>
                <Button type="submit" disabled={loading || !form.bio} className="flex-1 gap-2">
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Submit Application
                </Button>
              </div>
            </div>
          )}
        </form>
      </Card>

      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link to="/login" className="text-primary font-semibold hover:underline">Sign In</Link>
      </p>
    </div>
  );
}
