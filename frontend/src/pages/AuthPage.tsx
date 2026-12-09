import { cloudMe } from "@/lib/cloud-me";
import { pythonApiBase } from "@/lib/backend-config";
import { useState, useEffect } from "react";
import { useNavigate, useSearchParams, useLocation, Link } from "react-router-dom";
import { trackEvent } from "@/lib/funnel";
import { rememberReturnTo, takeReturnTo } from "@/lib/return-to";
import { EmbeddedBrowserScreen } from "@/components/onboarding/EmbeddedBrowserScreen";
import { supabase } from "@/lib/supabase";
import { signInWithGoogle } from "@/lib/google-auth";
import { authCallbackUrl } from "@/lib/auth-redirect";
import { isEmbeddedBrowser, EMBEDDED_BROWSER_MESSAGE } from "@/lib/embedded-browser";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Loader2, ArrowRight, ChevronLeft, CheckCircle2, TrendingUp, Heart, Handshake, Leaf, Users, Clock, CheckCircle, Landmark, LogIn, Hourglass, Lock } from "@/components/icons";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { cn } from "@/lib/utils";
import { submitAdvisorApplication, submitInvestorApplication } from "@/lib/application-submit";
import { useAuthStore } from "@/stores/auth-store";
import { queryClient } from "@/App";
import {
  SECTORS, STAGES, COUNTRIES, EXPERTISE_OPTIONS, GEOGRAPHY_OPTIONS, SUB_VERTICALS,
  BUSINESS_MODELS, CUSTOMER_SEGMENTS, REVENUE_RANGES, FUNDING_RANGES,
} from "@/lib/signup-options";
import { stepMissing, allProfileStepsMissing, isNonProfitType } from "@/lib/signup-validation";
export {
  SECTORS, STAGES, COUNTRIES, EXPERTISE_OPTIONS, GEOGRAPHY_OPTIONS, SUB_VERTICALS,
  BUSINESS_MODELS, CUSTOMER_SEGMENTS, REVENUE_RANGES, FUNDING_RANGES,
};

// ─── Constants ────────────────────────────────────────────────────────────────
// Option lists live in lib/signup-options; re-exported for CompleteProfilePage.

// ─── Step indicator dots ──────────────────────────────────────────────────────
function StepDots({ current, total }: { current: number; total: number }) {
  return (
    <div className="flex items-center justify-center gap-2 mb-8">
      {Array.from({ length: total }).map((_, i) => (
        <span key={i} className={cn(
          "h-2 rounded-full transition-all duration-300",
          i < current ? "w-6 bg-primary" : i === current ? "w-4 bg-primary/60" : "w-2 bg-muted"
        )} />
      ))}
    </div>
  );
}

// ─── Selectable card ─────────────────────────────────────────────────────────
function SelectCard({ selected, onClick, icon: Icon, label, desc }: {
  selected: boolean; onClick: () => void; icon: React.ElementType; label: string; desc?: string;
}) {
  return (
    <button type="button" onClick={onClick} className={cn(
      "w-full text-left p-4 rounded-[8px] border-2 transition-all duration-200 flex items-start gap-4 group",
      selected ? "border-primary bg-primary/5 shadow-sm" : "border-border hover:border-primary/40 hover:bg-muted/30"
    )}>
      <span className={cn(
        "h-10 w-10 rounded-lg flex items-center justify-center shrink-0 transition-colors",
        selected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary"
      )}>
        <Icon className="h-5 w-5" />
      </span>
      <span className="flex-1">
        <span className="block font-semibold text-sm">{label}</span>
        {desc && <span className="block text-xs text-muted-foreground mt-0.5 leading-snug">{desc}</span>}
      </span>
      {selected && <CheckCircle2 className="h-5 w-5 text-primary ml-auto shrink-0 mt-0.5" />}
    </button>
  );
}

// ─── Tag multi-select ─────────────────────────────────────────────────────────
export function TagSelect({ options, selected, onChange, label, optional = false }: {
  options: string[]; selected: string[]; onChange: (v: string[]) => void; label: string; optional?: boolean;
}) {
  const toggle = (o: string) =>
    onChange(selected.includes(o) ? selected.filter((x) => x !== o) : [...selected, o]);
  return (
    <div className="space-y-2">
      <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</label>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o} type="button" onClick={() => toggle(o)} className={cn(
            "px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all",
            selected.includes(o)
              ? "bg-primary text-primary-foreground border-primary"
              : "bg-muted text-muted-foreground border-border hover:border-primary/40"
          )}>{o}</button>
        ))}
      </div>
      {!optional && selected.length === 0 && <p className="text-xs text-destructive">Select at least one</p>}
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function AuthPage() {
  const [searchParams] = useSearchParams();
  const [isSignUp, setIsSignUp] = useState(searchParams.get("signup") === "1");
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(0);
  const inAppBrowser = isEmbeddedBrowser();
  const [dismissedInApp, setDismissedInApp] = useState(false);
  const [advisorPending, setAdvisorPending] = useState(false); // show post-signup pending screen
  const [investorResult, setInvestorResult] = useState<null | { autoVerified: boolean }>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();

  // Remember where a signed-out visitor was heading (ProtectedRoute's state.from,
  // or ?next=) so sign-in — including the Google redirect — returns them there.
  useEffect(() => {
    const from = (location.state as any)?.from;
    const path = from ? `${from.pathname || ""}${from.search || ""}` : searchParams.get("next");
    if (path) rememberReturnTo(path);
  }, [location.state, searchParams]);

  // ── Shared signup data ─────────────────────────────────────────────────────
  const [data, setData] = useState({
    // Role
    role: "founder" as "founder" | "advisor" | "investor",
    // Founder fields
    founder_type: "" as "" | "for_profit" | "non_profit" | "social_enterprise" | "cooperative",
    startup_name: "",
    country: "",
    sector: "",
    stage: "",
    impact_mission: "",
    funding_target: "",
    // Classification fields (required — they feed investor matching and the graph)
    sub_vertical: "",
    business_model: "",
    target_customer_segment: "",
    monthly_revenue_range: "",
    funding_raised_range: "",
    operating_countries: [] as string[],
    // Advisor fields
    linkedin_url: "",
    portfolio_url: "",
    years_experience: "",
    geography: "",
    expertise_areas: [] as string[],
    bio: "",
    why_join: "",
    // Investor fields
    firm_name: "",
    title: "",
    investor_type: "",
    target_sectors: [] as string[],
    target_stages: [] as string[],
    target_geographies: [] as string[],
    target_business_models: [] as string[],
    check_size_min_usd: "",
    check_size_max_usd: "",
    // Shared
    full_name: "",
    email: searchParams.get("email") || "",
    password: "",
  });

  // Login state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showOTP, setShowOTP] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [tempAuthData, setTempAuthData] = useState<any>(null);

  const set = (k: keyof typeof data, v: any) => setData((d) => ({ ...d, [k]: v }));

  const isNonProfit = isNonProfitType(data.founder_type);
  // Every field except the country ones must be filled before moving on.
  const missing = stepMissing(data, step);
  useEffect(() => { if (isSignUp) trackEvent("signup_step", { step, role: data.role }); }, [step, isSignUp]); // eslint-disable-line react-hooks/exhaustive-deps
  const canContinue = missing.length === 0;

  // ── Step definitions per role ──────────────────────────────────────────────
  // Founder:  role(0) → founder_type(1) → profile(2) → company details(3) → credentials(4)
  // Advisor:  role(0) → background(1) → expertise(2) → bio(3) → credentials(4)
  // Investor: role(0) → background(1) → thesis(2) → credentials(3)
  const totalSteps = data.role === "investor" ? 4 : 5;

  // ── GOOGLE SIGN-IN ──────────────────────────────────────────────────────────
  // Used for both login and signup — Supabase's OAuth flow creates the account
  // on first sign-in and logs in on every subsequent one, so one handler covers
  // both. `signInWithOAuth` has no way to attach custom user_metadata (unlike
  // signUp) — the role the user picked on the signup screen is stashed in
  // sessionStorage and AuthCallbackPage claims it server-side via the
  // claim_signup_role RPC once the OAuth session exists.
  const handleGoogleSignIn = async (role?: "founder" | "advisor" | "investor") => {
    if (isEmbeddedBrowser()) {
      toast({ title: "Open in your browser to use Google", description: EMBEDDED_BROWSER_MESSAGE, variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      if (role) {
        sessionStorage.setItem("vp_pending_oauth_role", role);
      }
      const result = await signInWithGoogle();
      if (result.error) throw result.error;
      if (result.redirected) return;
      if (result.openedNewTab) {
        // Framed (e.g. Lovable's editor preview): Google opened in a new tab.
        setLoading(false);
        toast({ title: "Continue in the new tab", description: "Google sign-in opened in a new tab — finish there, then reload this page." });
        return;
      }
      navigate("/auth/callback");
    } catch (err: any) {
      setLoading(false);
      toast({ title: "Google sign-in failed", description: err.message, variant: "destructive" });
    }
  };

  // Used on the LAST wizard step, once every field has been filled in. Unlike
  // handleGoogleSignIn above (which only carries the role), this stashes the
  // ENTIRE collected form — role, full_name, sector, stage, firm_name, thesis
  // fields, everything — so nothing typed gets lost across the OAuth redirect.
  // AuthCallbackPage reads it back and applies it via updateUser() once the
  // Google session exists, then submits the advisor/investor application.
  const handleGoogleSignUpWithData = async () => {
    const stillNeeded = allProfileStepsMissing(data);
    if (stillNeeded.length) {
      toast({ title: "A few details still needed", description: stillNeeded.join(", "), variant: "destructive" });
      return;
    }
    if (isEmbeddedBrowser()) {
      toast({ title: "Open in your browser to use Google", description: EMBEDDED_BROWSER_MESSAGE, variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      const { password: _pw, email: _email, ...dataToCarry } = data;
      sessionStorage.setItem("vp_pending_oauth_data", JSON.stringify(dataToCarry));
      const result = await signInWithGoogle();
      if (result.error) throw result.error;
      if (result.redirected) return;
      if (result.openedNewTab) {
        // Framed (e.g. Lovable's editor preview): Google opened in a new tab.
        setLoading(false);
        toast({ title: "Continue in the new tab", description: "Google sign-in opened in a new tab — finish there, then reload this page." });
        return;
      }
      navigate("/auth/callback");
    } catch (err: any) {
      setLoading(false);
      toast({ title: "Google sign-in failed", description: err.message, variant: "destructive" });
    }
  };

  // ── LOGIN ──────────────────────────────────────────────────────────────────
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data: authData, error } = await supabase.auth.signInWithPassword({
        email: loginEmail.trim(),
        password: loginPassword,
      });
      if (error) throw error;
      if (!authData?.session?.access_token || !authData?.user) {
        throw new Error("Invalid email or password, or email is not confirmed yet.");
      }

      await completeLogin(authData);
    } catch (err: any) {
      toast({ title: "Login failed", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const base = pythonApiBase;
      const resp = await fetch(`${base}/auth/otp/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: loginEmail, code: otpCode }),
      });
      
      if (!resp.ok) {
        const err = await resp.json();
        throw new Error(err.detail || "Invalid code");
      }

      completeLogin(tempAuthData);
    } catch (err: any) {
      toast({ title: "Verification failed", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const completeLogin = async (authData: any) => {
    const metadataRole = authData.user?.user_metadata?.role || "founder";
    let role = metadataRole;
    const token = authData.session?.access_token || authData.access_token;

    if (!token || !authData.user) {
      toast({
        title: "Login failed",
        description: "Could not establish an authenticated session. Please check your credentials.",
        variant: "destructive",
      });
      return;
    }

    // Immediately wire the token provider for any subsequent API requests
    apiClient.setTokenProvider(() => token);

    const fallbackUser = {
      id: authData.user?.id || "",
      email: authData.user?.email || loginEmail || "",
      full_name: authData.user?.user_metadata?.full_name || authData.user?.user_metadata?.name || "User",
      role: metadataRole,
      avatar_url: null,
      created_at: authData.user?.created_at || "",
      founder_type: authData.user?.user_metadata?.founder_type || "for_profit",
      sector: authData.user?.user_metadata?.sector || "",
      stage: authData.user?.user_metadata?.stage || "",
      country: authData.user?.user_metadata?.country || "",
    };

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const resp = await cloudMe();
      clearTimeout(timer);
      if (resp.ok) {
        const me = await resp.json();
        role = me.role || metadataRole;
        queryClient.clear();
        useAuthStore.getState().setUser({
          ...fallbackUser,
          id: me.id || fallbackUser.id,
          email: me.email || fallbackUser.email,
          full_name: me.full_name || fallbackUser.full_name,
          role: me.role || metadataRole,
          created_at: me.created_at || fallbackUser.created_at,
          founder_type: me.founder_type || fallbackUser.founder_type,
          sector: me.sector || fallbackUser.sector,
          stage: me.stage || fallbackUser.stage,
          country: me.country || fallbackUser.country,
        }, token, true);
      } else {
        // Fallback if cloudMe returned non-OK: use authenticated session user
        queryClient.clear();
        useAuthStore.getState().setUser(fallbackUser as any, token, true);
      }
    } catch {
      // Backend/cloudMe unreachable — fall back to the metadata role and user
      queryClient.clear();
      useAuthStore.getState().setUser(fallbackUser as any, token, true);
    }

    const fromAgent0 = searchParams.get("from") === "agent0";
    const returnTo = takeReturnTo();
    trackEvent("login_done", { role });

    if (returnTo && role !== "admin") navigate(returnTo);
    else if (role === "admin") navigate("/admin/dashboard");
    else if (role === "advisor") navigate("/advisor/panel");
    else if (role === "investor") navigate("/investor/dashboard");
    else if (fromAgent0) navigate("/agent0");
    else navigate("/dashboard");

    toast({ title: "Welcome back", description: "Successfully logged in." });
  };



  // submitInvestorApplication / submitAdvisorApplication live in
  // @/lib/application-submit — shared with AuthCallbackPage.tsx's Google
  // OAuth path so both submission flows use exactly the same request body.

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const stillNeeded = allProfileStepsMissing(data);
    if (stillNeeded.length) {
      toast({ title: "A few details still needed", description: stillNeeded.join(", "), variant: "destructive" });
      return;
    }
    if (data.password.length < 8) {
      toast({ title: "Password too short", description: "Use at least 8 characters.", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      const { data: authData, error } = await supabase.auth.signUp({
        email: data.email,
        password: data.password,
        options: {
          emailRedirectTo: authCallbackUrl(),
          data: {
            role: data.role,
            full_name: data.full_name,
            startup_name: data.startup_name,
            founder_type: data.founder_type,
            sector: data.sector,
            stage: data.stage,
            country: data.country,
            impact_mission: data.impact_mission,
            funding_target: data.funding_target,
            sub_vertical: data.sub_vertical,
            business_model: data.business_model,
            target_customer_segment: data.target_customer_segment,
            monthly_revenue_range: data.monthly_revenue_range,
            funding_raised_range: data.funding_raised_range,
            operating_countries: data.operating_countries,
            linkedin_url: data.linkedin_url,
            expertise_areas: data.expertise_areas,
            years_experience: data.years_experience,
            geography: data.geography,
            firm_name: data.firm_name,
            title: data.title,
            investor_type: data.investor_type,
          },
        },
      });
      if (error) throw error;
      trackEvent("signup_done", { role: data.role, method: "email" });

      // Confirmation email: sent by Supabase Auth itself (Resend SMTP).
      // Welcome email: sent once on first sign-in (lib/welcome-email.ts).

      if (data.role === "advisor") {
        const token = authData.session?.access_token;
        const applied = token ? await submitAdvisorApplication(token, data) : false;
        if (applied) {
          setAdvisorPending(true);
        } else {
          toast({
            title: "Account created — application needs a retry",
            description: "We couldn't submit your advisor application. Please try again from the Advisor Apply page.",
            variant: "destructive",
          });
          navigate("/advisor/apply");
        }
      } else if (data.role === "investor") {
        const token = authData.session?.access_token;
        const result = token ? await submitInvestorApplication(token, data) : { ok: false };
        if (result.ok) {
          setInvestorResult({ autoVerified: !!result.autoVerified });
        } else {
          toast({
            title: "Account created — application needs a retry",
            description: "We couldn't submit your investor application. Please try again.",
            variant: "destructive",
          });
          navigate("/complete-investor-application");
        }
      } else {
        if (authData?.session?.access_token) {
          await completeLogin(authData);
        } else {
          toast({
            title: "Verification Email Sent!",
            description: "Account created! Please check your inbox and confirm your email to sign in.",
            duration: 9000,
          });
          setIsSignUp(false);
          setLoginEmail(data.email);
        }
      }
    } catch (err: any) {
      toast({ title: "Sign up failed", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };


  // ── ADVISOR PENDING SCREEN ─────────────────────────────────────────────────
  if (advisorPending) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-background">
        <div className="max-w-lg w-full text-center space-y-6 animate-in fade-in">
          <div className="h-20 w-20 rounded-full bg-brand-500/10 flex items-center justify-center mx-auto">
            <Clock className="h-10 w-10 text-brand-500" />
          </div>
          <h1 className="font-sans text-3xl font-bold">Application Submitted!</h1>
          <p className="text-muted-foreground text-lg leading-relaxed max-w-md mx-auto">
            Thanks, <strong className="text-foreground">{data.full_name.split(" ")[0]}</strong>! Your advisor application is now with our team for review.
          </p>
          <div className="p-5 rounded-[8px] bg-muted/40 border text-sm text-left space-y-3 max-w-sm mx-auto">
            <p className="font-semibold text-foreground">What happens next:</p>
            <div className="space-y-2">
              {[
                "Admin reviews your background & expertise",
                "You receive an email notification on decision",
                "Once approved, log in to access your Advisor Dashboard",
              ].map((s, i) => (
                <div key={i} className="flex items-start gap-3">
                  <span className="h-5 w-5 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">{i + 1}</span>
                  <span className="text-muted-foreground">{s}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <Button size="lg" onClick={() => navigate("/login")} className="gap-2">
              <LogIn className="h-4 w-4" /> Back to Login
            </Button>
            <Button variant="outline" size="lg" onClick={() => navigate("/")}>
              Back to Home
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ── INVESTOR RESULT SCREEN ────────────────────────────────────────────────
  if (investorResult) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-background">
        <div className="max-w-lg w-full text-center space-y-6 animate-in fade-in">
          <div className={cn("h-20 w-20 rounded-full flex items-center justify-center mx-auto",
            investorResult.autoVerified ? "bg-green-500/10" : "bg-brand-500/10")}>
            {investorResult.autoVerified
              ? <CheckCircle className="h-10 w-10 text-green-500" />
              : <Clock className="h-10 w-10 text-brand-500" />}
          </div>
          <h1 className="font-sans text-3xl font-bold">
            {investorResult.autoVerified ? "You're verified!" : "Application Submitted!"}
          </h1>
          <p className="text-muted-foreground text-lg leading-relaxed max-w-md mx-auto">
            {investorResult.autoVerified
              ? `Welcome, ${data.full_name.split(" ")[0]}! We recognised your firm's work email domain, so your account is verified — you're in.`
              : `Thanks, ${data.full_name.split(" ")[0]}! We couldn't auto-match your firm to our directory, so a quick admin review is needed before you get deal-flow access.`}
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <Button size="lg" onClick={() => navigate(investorResult.autoVerified ? "/investor/dashboard" : "/login")} className="gap-2">
              <ArrowRight className="h-4 w-4" /> {investorResult.autoVerified ? "Go to Dashboard" : "Back to Login"}
            </Button>
            <Button variant="outline" size="lg" onClick={() => navigate("/")}>
              Back to Home
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ── RENDER ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen flex items-center justify-center p-3 sm:p-4 bg-background">
      <div className="w-full max-w-[440px]">
        {/* Logo */}
        <Link to="/" className="flex items-center justify-center mb-6 sm:mb-8 hover:opacity-80 transition-opacity">
          <VenturePrepLogo size="lg" />
        </Link>

        <Card className="p-4 sm:p-8 shadow-none rounded-2xl sm:rounded-3xl bg-card border border-border">

          {inAppBrowser && !dismissedInApp ? (
            <EmbeddedBrowserScreen onContinue={() => setDismissedInApp(true)} />
          ) : !isSignUp ? (
            <>
              <div className="text-center mb-8">
                <h1 className="text-2xl font-extrabold tracking-tight">
                  {showOTP ? "Verify it's you" : "Welcome back"}
                </h1>
                <p className="text-sm text-muted-foreground mt-1">
                  {showOTP 
                    ? `Vee sent a code to ${loginEmail}` 
                    : "Log in to access your command center."}
                </p>
              </div>

              {!showOTP ? (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-foreground">Email address</label>
                    <Input type="email" placeholder="founder@startup.com" value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)} required
                      className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-foreground">Password</label>
                    <Input type="password" placeholder="••••••••" value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)} required
                      className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                  </div>
                  <Button type="submit" size="lg" className="w-full h-11 font-semibold border-0" disabled={loading}
                    style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}>
                    {loading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                    Log In to VenturePrep
                  </Button>

                  <div className="relative my-4 flex items-center justify-center">
                    <span className="absolute w-full border-t border-border"></span>
                    <span className="relative bg-card px-3 text-xs text-muted-foreground uppercase tracking-wider font-semibold">Or continue with</span>
                  </div>

                  <Button type="button" variant="outline" onClick={() => handleGoogleSignIn()} size="lg" className="w-full h-11 font-semibold" disabled={loading}>
                    <svg className="h-4 w-4 mr-2" viewBox="0 0 24 24">
                      <path fill="#EA4335" d="M12.24 10.285V14.4h6.887c-.648 2.41-2.519 4.114-5.136 4.114-3.478 0-6.3-2.823-6.3-6.3 0-3.478 2.822-6.3 6.3-6.3 1.542 0 2.94.557 4.025 1.488l3.155-3.155C19.125 2.228 15.908 1 12.24 1 5.922 1 1 5.922 1 12.24s4.922 11.24 11.24 11.24c6.236 0 11.24-5.004 11.24-11.24 0-.746-.075-1.485-.24-2.203l-10.999-.052z"/>
                    </svg>
                    Continue with Google
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOTP} className="space-y-6">
                  <div className="space-y-2 text-center">
                    <label className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Verification Code</label>
                    <Input 
                      type="text" 
                      placeholder="000000" 
                      value={otpCode}
                      maxLength={6}
                      onChange={(e) => setOtpCode(e.target.value)} 
                      required
                      className="h-14 bg-input border-border text-center text-3xl font-black tracking-[0.5em] focus-visible:ring-primary/50" 
                    />
                  </div>
                  <Button type="submit" size="lg" className="w-full h-12 font-bold border-0" disabled={loading || otpCode.length < 6}
                    style={{ background: "#000", color: "hsl(var(--accent))", boxShadow: "0 4px 16px rgba(0,0,0,0.2)" }}>
                    {loading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                    Confirm Identity
                  </Button>
                  <button 
                    type="button" 
                    onClick={() => setShowOTP(false)}
                    className="w-full text-xs text-muted-foreground hover:text-primary transition-colors"
                  >
                    Back to password
                  </button>
                </form>
              )}

              {!showOTP && (
                <p className="text-center text-sm text-muted-foreground mt-6">
                  Don't have an account?{" "}
                  <button onClick={() => { setIsSignUp(true); setStep(0); }} className="text-primary font-semibold hover:underline">
                    Start your journey
                  </button>
                </p>
              )}
            </>
          ) : (

          /* ══ SIGNUP MULTI-STEP ══════════════════════════════════════════════ */
          <form onSubmit={step === totalSteps - 1 ? handleSignUp : (e) => e.preventDefault()}>
            <StepDots current={step} total={totalSteps} />

            {/* ── STEP 0: ROLE ── */}
            {step === 0 && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-400">
                <div className="text-center mb-6">
                  <h1 className="text-2xl font-extrabold">I am joining as a...</h1>
                  <p className="text-sm text-muted-foreground mt-1">This determines your tools and experience.</p>
                </div>
                <SelectCard selected={data.role === "founder"} onClick={() => set("role", "founder")}
                  icon={TrendingUp} label="Founder"
                  desc="I'm building a company and preparing to raise capital or grants." />
                <SelectCard selected={data.role === "advisor"} onClick={() => { set("role", "advisor"); }}
                  icon={Handshake} label="Advisor / Mentor"
                  desc="I want to review pitch decks and mentor founders on VenturePrep. Requires admin approval." />
                <SelectCard selected={data.role === "investor"} onClick={() => { set("role", "investor"); }}
                  icon={Landmark} label="Investor"
                  desc="I want to see deal flow from founders on VenturePrep. Requires a work email." />
                <Button type="button" size="lg" className="w-full mt-2 border-0 text-white"
                  onClick={() => setStep(1)}
                  style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}>
                  Continue <ArrowRight className="h-4 w-4 ml-2" />
                </Button>
                <p className="text-xs text-muted-foreground text-center">
                  A few quick details, then you'll choose how to finish creating your account.
                </p>
              </div>
            )}

            {/* ══ FOUNDER-SPECIFIC STEPS ══════════════════════════════════════ */}

            {/* ── STEP 1 (Founder): ORGANISATION TYPE ── */}
            {step === 1 && data.role === "founder" && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-400">
                <div className="text-center mb-6">
                  <h1 className="text-2xl font-extrabold">What kind of organisation?</h1>
                  <p className="text-sm text-muted-foreground mt-1">Shapes funding types, AI prompts, and investor profiles surfaced for you.</p>
                </div>
                <SelectCard selected={data.founder_type === "for_profit"} onClick={() => set("founder_type", "for_profit")}
                  icon={TrendingUp} label="For-Profit Startup" desc="Raising from VCs, angels, accelerators, or debt." />
                <SelectCard selected={data.founder_type === "non_profit"} onClick={() => set("founder_type", "non_profit")}
                  icon={Heart} label="Non-Profit / NGO" desc="Seeking grants, foundations, DFIs, or philanthropic capital." />
                <SelectCard selected={data.founder_type === "social_enterprise"} onClick={() => set("founder_type", "social_enterprise")}
                  icon={Leaf} label="Social Enterprise" desc="Blended finance — impact investors, grants + equity." />
                <SelectCard selected={data.founder_type === "cooperative"} onClick={() => set("founder_type", "cooperative")}
                  icon={Users} label="Cooperative / Community" desc="Member-owned, seeking cooperative or community development capital." />
                <div className="flex gap-3 pt-2">
                  <Button type="button" variant="outline" onClick={() => setStep(0)} className="flex-1"><ChevronLeft className="h-4 w-4 mr-1" /> Back</Button>
                  <Button type="button" disabled={!canContinue} onClick={() => setStep(2)} className="flex-1 border-0"
                    style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}>Continue <ArrowRight className="h-4 w-4 ml-2" /></Button>
                </div>
              </div>
            )}

            {/* ── STEP 2 (Founder): PROFILE ── */}
            {step === 2 && data.role === "founder" && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-400">
                <div className="text-center mb-4">
                  <h1 className="text-2xl font-extrabold">Tell us about yourself</h1>
                  <p className="text-sm text-muted-foreground mt-1">Powers personalised AI coaching across every module.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Full Name *</label>
                    <Input placeholder="e.g. Amara Osei" value={data.full_name}
                      onChange={(e) => set("full_name", e.target.value)} required
                      className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {isNonProfit ? "Organisation Name *" : "Startup Name *"}
                    </label>
                    <Input placeholder={isNonProfit ? "e.g. GreenRoots Africa" : "e.g. Paystack"}
                      value={data.startup_name} onChange={(e) => set("startup_name", e.target.value)} required
                      className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Country / Region (optional)</label>
                  <select value={data.country} onChange={(e) => set("country", e.target.value)}
                    className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                    <option value="">Select country (optional)</option>
                    {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sector *</label>
                    <select value={data.sector} onChange={(e) => { set("sector", e.target.value); set("sub_vertical", ""); }}
                      className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                      <option value="">Select sector</option>
                      {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Stage *</label>
                    <select value={data.stage} onChange={(e) => set("stage", e.target.value)}
                      className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                      <option value="">Select stage</option>
                      {STAGES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                  </div>
                </div>
                {isNonProfit && (
                  <div className="p-4 rounded-[8px] bg-green-500/5 border border-green-500/20 space-y-3">
                    <p className="text-xs font-semibold text-green-700 dark:text-green-400 uppercase tracking-wide">Impact Profile</p>
                    <Input aria-label="Impact mission (required)" placeholder="Impact mission * e.g. Climate adaptation for smallholder farmers"
                      value={data.impact_mission} onChange={(e) => set("impact_mission", e.target.value)}
                      className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                    <Input aria-label="Funding target (required)" placeholder="Funding target * e.g. $500K DFI grant"
                      value={data.funding_target} onChange={(e) => set("funding_target", e.target.value)}
                      className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                  </div>
                )}
                {!isNonProfit && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Raise Target *</label>
                    <Input placeholder="e.g. $750K seed round" value={data.funding_target}
                      onChange={(e) => set("funding_target", e.target.value)}
                      className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                  </div>
                )}
                <div className="flex gap-3 pt-2">
                  <Button type="button" variant="outline" onClick={() => setStep(1)} className="flex-1"><ChevronLeft className="h-4 w-4 mr-1" /> Back</Button>
                  <Button type="button" disabled={!canContinue} onClick={() => setStep(3)} className="flex-1 border-0"
                    style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}>Continue <ArrowRight className="h-4 w-4 ml-2" /></Button>
                </div>
              </div>
            )}

            {/* ── STEP 3 (Founder): COMPANY DETAILS — optional, improves investor matching ── */}
            {step === 3 && data.role === "founder" && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-400">
                <div className="text-center mb-4">
                  <h1 className="text-2xl font-extrabold">A bit more detail</h1>
                  <p className="text-sm text-muted-foreground mt-1">This sharpens your investor matches. Every field is needed.</p>
                </div>

                {!!SUB_VERTICALS[data.sector]?.length && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{data.sector} Specialisation *</label>
                    <select value={data.sub_vertical} onChange={(e) => set("sub_vertical", e.target.value)}
                      className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                      <option value="">Select one</option>
                      {SUB_VERTICALS[data.sector].map((sv) => <option key={sv} value={sv}>{sv}</option>)}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Business Model *</label>
                    <select value={data.business_model} onChange={(e) => set("business_model", e.target.value)}
                      className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                      <option value="">Select</option>
                      {BUSINESS_MODELS.map((b) => <option key={b} value={b}>{b}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Target Customer *</label>
                    <select value={data.target_customer_segment} onChange={(e) => set("target_customer_segment", e.target.value)}
                      className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                      <option value="">Select</option>
                      {CUSTOMER_SEGMENTS.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Monthly Revenue *</label>
                    <select value={data.monthly_revenue_range} onChange={(e) => set("monthly_revenue_range", e.target.value)}
                      className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                      <option value="">Select</option>
                      {REVENUE_RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Funding Raised So Far *</label>
                    <select value={data.funding_raised_range} onChange={(e) => set("funding_raised_range", e.target.value)}
                      className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                      <option value="">Select</option>
                      {FUNDING_RANGES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                    </select>
                  </div>
                </div>

                <TagSelect
                  label="Also operating in (beyond your primary country, optional)"
                  optional
                  options={COUNTRIES.filter((c) => c !== data.country)}
                  selected={data.operating_countries}
                  onChange={(v) => set("operating_countries", v)}
                />

                <div className="flex gap-3 pt-2">
                  <Button type="button" variant="outline" onClick={() => setStep(2)} className="flex-1"><ChevronLeft className="h-4 w-4 mr-1" /> Back</Button>
                  <Button type="button" disabled={!canContinue} onClick={() => setStep(4)} className="flex-1 border-0"
                    style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}>Continue <ArrowRight className="h-4 w-4 ml-2" /></Button>
                </div>
              </div>
            )}

            {/* ── STEP 4 (Founder): CREDENTIALS ── */}
            {step === 4 && data.role === "founder" && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-400">
                <div className="text-center mb-4">
                  <h1 className="text-2xl font-extrabold">Create your login</h1>
                  <p className="text-sm text-muted-foreground mt-1">Almost done, <strong className="text-foreground">{data.full_name.split(" ")[0] || "there"}</strong>!</p>
                </div>
                <div className="p-3 rounded-[8px] bg-muted/50 border text-xs space-y-1 mb-2">
                  <div className="flex justify-between"><span className="text-muted-foreground">Type</span><span className="font-semibold capitalize">{data.founder_type.replace(/_/g, " ")}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Sector</span><span className="font-semibold">{data.sector}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Country</span><span className="font-semibold">{data.country || "Not given"}</span></div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Email Address *</label>
                  <Input type="email" placeholder="founder@startup.com" value={data.email}
                    onChange={(e) => set("email", e.target.value)} required
                    className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Password * (min 8 chars)</label>
                  <Input type="password" placeholder="••••••••" value={data.password}
                    onChange={(e) => set("password", e.target.value)} required
                    className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                </div>
                <div className="flex gap-3 pt-2">
                  <Button type="button" variant="outline" onClick={() => setStep(3)} className="flex-1"><ChevronLeft className="h-4 w-4 mr-1" /> Back</Button>
                  <Button type="submit" disabled={loading || !canContinue} className="flex-1 border-0"
                    style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}>
                    {loading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                    Create Account <ArrowRight className="h-4 w-4 ml-2" />
                  </Button>
                </div>
                <div className="relative my-2 flex items-center justify-center">
                  <span className="absolute w-full border-t border-border"></span>
                  <span className="relative bg-card px-3 text-xs text-muted-foreground uppercase tracking-wider font-semibold">Or</span>
                </div>
                <Button type="button" variant="outline" onClick={handleGoogleSignUpWithData} size="lg" className="w-full h-11 font-semibold" disabled={loading}>
                  <svg className="h-4 w-4 mr-2" viewBox="0 0 24 24">
                    <path fill="#EA4335" d="M12.24 10.285V14.4h6.887c-.648 2.41-2.519 4.114-5.136 4.114-3.478 0-6.3-2.823-6.3-6.3 0-3.478 2.822-6.3 6.3-6.3 1.542 0 2.94.557 4.025 1.488l3.155-3.155C19.125 2.228 15.908 1 12.24 1 5.922 1 1 5.922 1 12.24s4.922 11.24 11.24 11.24c6.236 0 11.24-5.004 11.24-11.24 0-.746-.075-1.485-.24-2.203l-10.999-.052z"/>
                  </svg>
                  Continue with Google instead
                </Button>
                <p className="text-xs text-muted-foreground text-center">
                  Everything you just filled in comes with you either way.
                </p>
              </div>
            )}

            {/* ══ ADVISOR-SPECIFIC STEPS ══════════════════════════════════════ */}

            {/* ── STEP 1 (Advisor): BACKGROUND ── */}
            {step === 1 && data.role === "advisor" && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-400">
                <div className="text-center mb-4">
                  <h1 className="text-2xl font-extrabold">Your Background</h1>
                  <p className="text-sm text-muted-foreground mt-1">Tell us about your professional experience.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Full Name *</label>
                    <Input placeholder="Jane Osei" value={data.full_name}
                      onChange={(e) => set("full_name", e.target.value)} required
                      className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Years Experience *</label>
                    <select value={data.years_experience} onChange={(e) => set("years_experience", e.target.value)}
                      className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                      <option value="">Select</option>
                      <option value="1-3">1–3 years</option>
                      <option value="3-5">3–5 years</option>
                      <option value="5-10">5–10 years</option>
                      <option value="10+">10+ years</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">LinkedIn URL *</label>
                  <Input placeholder="https://linkedin.com/in/..." value={data.linkedin_url}
                    onChange={(e) => set("linkedin_url", e.target.value)} required
                    className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Portfolio / Website *</label>
                  <Input placeholder="https://..." value={data.portfolio_url}
                    onChange={(e) => set("portfolio_url", e.target.value)}
                    className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Geography *</label>
                  <select value={data.geography} onChange={(e) => set("geography", e.target.value)}
                    className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                    <option value="">Select</option>
                    {GEOGRAPHY_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </div>
                <div className="flex gap-3 pt-2">
                  <Button type="button" variant="outline" onClick={() => setStep(0)} className="flex-1"><ChevronLeft className="h-4 w-4 mr-1" /> Back</Button>
                  <Button type="button" disabled={!canContinue} onClick={() => setStep(2)} className="flex-1 border-0"
                    style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}>
                    Next: Expertise <ArrowRight className="h-4 w-4 ml-2" />
                  </Button>
                </div>
              </div>
            )}

            {/* ── STEP 2 (Advisor): EXPERTISE ── */}
            {step === 2 && data.role === "advisor" && (
              <div className="space-y-5 animate-in fade-in slide-in-from-bottom-4 duration-400">
                <div className="text-center mb-4">
                  <h1 className="text-2xl font-extrabold">Areas of Expertise</h1>
                  <p className="text-sm text-muted-foreground mt-1">Select everything that applies to your experience.</p>
                </div>
                <TagSelect label="Expertise Areas * (select all that apply)"
                  options={EXPERTISE_OPTIONS} selected={data.expertise_areas}
                  onChange={(v) => set("expertise_areas", v)} />
                <div className="flex gap-3 pt-2">
                  <Button type="button" variant="outline" onClick={() => setStep(1)} className="flex-1"><ChevronLeft className="h-4 w-4 mr-1" /> Back</Button>
                  <Button type="button" disabled={!canContinue} onClick={() => setStep(3)} className="flex-1 border-0"
                    style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}>
                    Next: Your Story <ArrowRight className="h-4 w-4 ml-2" />
                  </Button>
                </div>
              </div>
            )}

            {/* ── STEP 3 (Advisor): BIO ── */}
            {step === 3 && data.role === "advisor" && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-400">
                <div className="text-center mb-4">
                  <h1 className="text-2xl font-extrabold">Your Story</h1>
                  <p className="text-sm text-muted-foreground mt-1">This appears on your public advisor profile.</p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Professional Bio *</label>
                  <Textarea placeholder="e.g. I was VP of Investments at a pan-African VC, reviewed 300+ startups annually for 7 years..."
                    value={data.bio} onChange={(e) => set("bio", e.target.value)} rows={5} required
                    className="resize-none bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Why do you want to advise on VenturePrep? *</label>
                  <Textarea placeholder="What motivates you to help African founders..."
                    value={data.why_join} onChange={(e) => set("why_join", e.target.value)} rows={2}
                    className="resize-none bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                </div>
                <div className="flex gap-3 pt-2">
                  <Button type="button" variant="outline" onClick={() => setStep(2)} className="flex-1"><ChevronLeft className="h-4 w-4 mr-1" /> Back</Button>
                  <Button type="button" disabled={!canContinue} onClick={() => setStep(4)} className="flex-1 border-0"
                    style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}>
                    Final Step <ArrowRight className="h-4 w-4 ml-2" />
                  </Button>
                </div>
              </div>
            )}

            {/* ── STEP 4 (Advisor): CREDENTIALS ── */}
            {step === 4 && data.role === "advisor" && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-400">
                <div className="text-center mb-4">
                  <h1 className="text-2xl font-extrabold">Create your login</h1>
                  <p className="text-sm text-muted-foreground mt-1">
                    Almost done, <strong className="text-foreground">{data.full_name.split(" ")[0] || "there"}</strong>! Your application goes to admin for approval.
                  </p>
                </div>
                <div className="p-3 rounded-[8px] bg-brand-500/5 border border-brand-200 text-xs space-y-1">
                  <p className="font-semibold text-brand-700"><Hourglass className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle" />Approval required</p>
                  <p className="text-muted-foreground">After signing up, an admin reviews your application within 48 hours. You'll be notified by email.</p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Email Address *</label>
                  <Input type="email" placeholder="jane@vcfirm.com" value={data.email}
                    onChange={(e) => set("email", e.target.value)} required
                    className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Password * (min 8 chars)</label>
                  <Input type="password" placeholder="••••••••" value={data.password}
                    onChange={(e) => set("password", e.target.value)} required
                    className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                </div>
                <div className="flex gap-3 pt-2">
                  <Button type="button" variant="outline" onClick={() => setStep(3)} className="flex-1"><ChevronLeft className="h-4 w-4 mr-1" /> Back</Button>
                  <Button type="submit" disabled={loading || !canContinue} className="flex-1 border-0"
                    style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}>
                    {loading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                    Submit Application <ArrowRight className="h-4 w-4 ml-2" />
                  </Button>
                </div>
                <div className="relative my-2 flex items-center justify-center">
                  <span className="absolute w-full border-t border-border"></span>
                  <span className="relative bg-card px-3 text-xs text-muted-foreground uppercase tracking-wider font-semibold">Or</span>
                </div>
                <Button type="button" variant="outline" onClick={handleGoogleSignUpWithData} size="lg" className="w-full h-11 font-semibold" disabled={loading}>
                  <svg className="h-4 w-4 mr-2" viewBox="0 0 24 24">
                    <path fill="#EA4335" d="M12.24 10.285V14.4h6.887c-.648 2.41-2.519 4.114-5.136 4.114-3.478 0-6.3-2.823-6.3-6.3 0-3.478 2.822-6.3 6.3-6.3 1.542 0 2.94.557 4.025 1.488l3.155-3.155C19.125 2.228 15.908 1 12.24 1 5.922 1 1 5.922 1 12.24s4.922 11.24 11.24 11.24c6.236 0 11.24-5.004 11.24-11.24 0-.746-.075-1.485-.24-2.203l-10.999-.052z"/>
                  </svg>
                  Continue with Google instead
                </Button>
                <p className="text-xs text-muted-foreground text-center">
                  Everything you just filled in comes with you either way.
                </p>
              </div>
            )}

            {/* ══ INVESTOR-SPECIFIC STEPS ══════════════════════════════════════ */}

            {/* ── STEP 1 (Investor): BACKGROUND ── */}
            {step === 1 && data.role === "investor" && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-400">
                <div className="text-center mb-4">
                  <h1 className="text-2xl font-extrabold">Your Background</h1>
                  <p className="text-sm text-muted-foreground mt-1">We verify investor accounts via your work email domain.</p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Full Name *</label>
                  <Input placeholder="e.g. Jane Osei" value={data.full_name}
                    onChange={(e) => set("full_name", e.target.value)} required
                    className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Firm / Fund Name *</label>
                    <Input placeholder="e.g. Novastar Ventures" value={data.firm_name}
                      onChange={(e) => set("firm_name", e.target.value)} required
                      className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Title *</label>
                    <Input placeholder="e.g. Principal" value={data.title}
                      onChange={(e) => set("title", e.target.value)}
                      className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Investor Type *</label>
                  <select value={data.investor_type} onChange={(e) => set("investor_type", e.target.value)}
                    className="flex h-11 w-full rounded-md border border-input bg-input px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50">
                    <option value="">Select</option>
                    <option value="VC">VC</option>
                    <option value="Angel">Angel</option>
                    <option value="DFI">DFI</option>
                    <option value="Family Office">Family Office</option>
                    <option value="Accelerator">Accelerator</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">LinkedIn URL *</label>
                  <Input placeholder="https://linkedin.com/in/..." value={data.linkedin_url}
                    onChange={(e) => set("linkedin_url", e.target.value)} required
                    className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                </div>
                <div className="flex gap-3 pt-2">
                  <Button type="button" variant="outline" onClick={() => setStep(0)} className="flex-1"><ChevronLeft className="h-4 w-4 mr-1" /> Back</Button>
                  <Button type="button" disabled={!canContinue} onClick={() => setStep(2)} className="flex-1 border-0"
                    style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}>
                    Next: Thesis <ArrowRight className="h-4 w-4 ml-2" />
                  </Button>
                </div>
              </div>
            )}

            {/* ── STEP 2 (Investor): THESIS ── */}
            {step === 2 && data.role === "investor" && (
              <div className="space-y-5 animate-in fade-in slide-in-from-bottom-4 duration-400">
                <div className="text-center mb-4">
                  <h1 className="text-2xl font-extrabold">Your Thesis</h1>
                  <p className="text-sm text-muted-foreground mt-1">This powers your deal-flow matches. Target geographies are optional.</p>
                </div>
                <TagSelect label="Target Sectors *" options={SECTORS} selected={data.target_sectors} onChange={(v) => set("target_sectors", v)} />
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Target Stages *</label>
                  <div className="flex flex-wrap gap-2">
                    {STAGES.map((s) => {
                      const selected = data.target_stages.includes(s.value);
                      return (
                        <button key={s.value} type="button"
                          onClick={() => set("target_stages", selected ? data.target_stages.filter((v) => v !== s.value) : [...data.target_stages, s.value])}
                          className={cn("px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all",
                            selected ? "bg-primary text-primary-foreground border-primary" : "bg-transparent text-muted-foreground border-border hover:border-primary/40")}>
                          {s.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <TagSelect label="Target Geographies (optional)" optional options={COUNTRIES} selected={data.target_geographies} onChange={(v) => set("target_geographies", v)} />
                <TagSelect label="Business Models *" options={BUSINESS_MODELS} selected={data.target_business_models} onChange={(v) => set("target_business_models", v)} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Check Size Min (USD) *</label>
                    <Input type="number" placeholder="e.g. 25000" value={data.check_size_min_usd}
                      onChange={(e) => set("check_size_min_usd", e.target.value)}
                      className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Check Size Max (USD) *</label>
                    <Input type="number" placeholder="e.g. 500000" value={data.check_size_max_usd}
                      onChange={(e) => set("check_size_max_usd", e.target.value)}
                      className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                  </div>
                </div>
                <div className="flex gap-3 pt-2">
                  <Button type="button" variant="outline" onClick={() => setStep(1)} className="flex-1"><ChevronLeft className="h-4 w-4 mr-1" /> Back</Button>
                  <Button type="button" disabled={!canContinue} onClick={() => setStep(3)} className="flex-1 border-0"
                    style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}>
                    Final Step <ArrowRight className="h-4 w-4 ml-2" />
                  </Button>
                </div>
              </div>
            )}

            {/* ── STEP 3 (Investor): CREDENTIALS ── */}
            {step === 3 && data.role === "investor" && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-400">
                <div className="text-center mb-4">
                  <h1 className="text-2xl font-extrabold">Create your login</h1>
                  <p className="text-sm text-muted-foreground mt-1">
                    Almost done, <strong className="text-foreground">{data.full_name.split(" ")[0] || "there"}</strong>!
                  </p>
                </div>
                <div className="p-3 rounded-[8px] bg-primary/5 border border-primary/20 text-xs space-y-1">
                  <p className="font-semibold text-foreground"><Lock className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle" />Work email required</p>
                  <p className="text-muted-foreground">
                    We verify investor accounts by matching your work email domain against our investor directory —
                    instant if we recognise your firm, otherwise a quick admin review. Personal email domains (Gmail, Yahoo, etc.) aren't accepted.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Work Email Address *</label>
                  <Input type="email" placeholder="jane@yourfund.com" value={data.email}
                    onChange={(e) => set("email", e.target.value)} required
                    className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Password * (min 8 chars)</label>
                  <Input type="password" placeholder="••••••••" value={data.password}
                    onChange={(e) => set("password", e.target.value)} required
                    className="h-11 bg-input border-border text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/50" />
                </div>
                <div className="flex gap-3 pt-2">
                  <Button type="button" variant="outline" onClick={() => setStep(2)} className="flex-1"><ChevronLeft className="h-4 w-4 mr-1" /> Back</Button>
                  <Button type="submit" disabled={loading || !canContinue} className="flex-1 border-0"
                    style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}>
                    {loading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                    Create Account <ArrowRight className="h-4 w-4 ml-2" />
                  </Button>
                </div>
                <div className="relative my-2 flex items-center justify-center">
                  <span className="absolute w-full border-t border-border"></span>
                  <span className="relative bg-card px-3 text-xs text-muted-foreground uppercase tracking-wider font-semibold">Or</span>
                </div>
                <Button type="button" variant="outline" onClick={handleGoogleSignUpWithData} size="lg" className="w-full h-11 font-semibold" disabled={loading}>
                  <svg className="h-4 w-4 mr-2" viewBox="0 0 24 24">
                    <path fill="#EA4335" d="M12.24 10.285V14.4h6.887c-.648 2.41-2.519 4.114-5.136 4.114-3.478 0-6.3-2.823-6.3-6.3 0-3.478 2.822-6.3 6.3-6.3 1.542 0 2.94.557 4.025 1.488l3.155-3.155C19.125 2.228 15.908 1 12.24 1 5.922 1 1 5.922 1 12.24s4.922 11.24 11.24 11.24c6.236 0 11.24-5.004 11.24-11.24 0-.746-.075-1.485-.24-2.203l-10.999-.052z"/>
                  </svg>
                  Continue with Google instead
                </Button>
                <p className="text-xs text-muted-foreground text-center">
                  Use your firm's Google Workspace account — the same work-email rule applies either way.
                </p>
              </div>
            )}

            {step > 0 && !canContinue && (
              <p className="mt-3 text-xs text-muted-foreground text-center" data-testid="signup-missing">
                Still needed: {missing.join(", ")}
              </p>
            )}

            <p className="text-center text-sm text-muted-foreground mt-6">
              Already have an account?{" "}
              <button type="button" onClick={() => setIsSignUp(false)} className="text-primary font-semibold hover:underline">Log In</button>
            </p>
          </form>
          )}
        </Card>
      </div>
    </div>
  );
}
