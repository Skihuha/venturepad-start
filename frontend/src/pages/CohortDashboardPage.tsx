import React, { useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Users, Briefcase, Coins, Shield, Link, Plus, Calendar,
  TrendingUp, Scale, Lock, CheckCircle2, Loader2, Copy, AlertTriangle, ShieldAlert
} from "@/components/icons";
import { cn } from "@/lib/utils";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

interface Startup {
  user_id: string;
  founder_name: string;
  startup_name: string;
  sector: string;
  stage: string;
  readiness_score: number | null;
  credits_consumed: number | null;
  dna_archetype: string;
  target_raise_usd: number | null;
  sharing_settings: {
    share_dna?: boolean;
    share_deck_reviews?: boolean;
    share_vault?: boolean;
  };
}

interface CohortDashboardData {
  cohort_id: string;
  cohort_name: string;
  org_name: string;
  credit_pool: number;
  credit_limit_per_founder: number;
  stats: {
    total_startups: number;
    total_mentors: number;
    average_readiness: number | null;
  };
  startups: Startup[];
}

export default function CohortDashboardPage() {
  const { toast } = useToast();
  const { user } = useAuthStore();
  
  // Loading & State variables
  const [loading, setLoading] = useState(true);
  const [myCohort, setMyCohort] = useState<{ cohort_id: string; role: string } | null>(null);
  const [dashboardData, setDashboardData] = useState<CohortDashboardData | null>(null);
  
  // Invite token redeem state
  const [searchParams] = useSearchParams();
  const [tokenInput, setTokenInput] = useState(searchParams.get("token") ?? "");

  // Admin: set up a new programme (organisation + cohort)
  const [setup, setSetup] = useState({ org_name: "", cohort_name: "", start_date: "", end_date: "" });
  const [creating, setCreating] = useState(false);
  const handleCreateProgramme = async () => {
    setCreating(true);
    try {
      await apiClient.post("/accelerator/create", setup);
      toast({ title: "Programme created", description: "You're its admin. Invite founders and mentors from the portal." });
      fetchMyCohort();
    } catch (err: any) {
      toast({ variant: "destructive", title: "Couldn't create the programme", description: err.detail || err.message });
    } finally {
      setCreating(false);
    }
  };
  const [redeeming, setRedeeming] = useState(false);

  // Invite link generation state
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("founder");
  const [generatingInvite, setGeneratingInvite] = useState(false);
  const [generatedUrl, setGeneratedUrl] = useState("");

  // Group Session Creation state
  const [sessionTitle, setSessionTitle] = useState("");
  const [sessionDesc, setSessionDesc] = useState("");
  const [sessionType, setSessionType] = useState("workshop");
  const [sessionDate, setSessionDate] = useState("");
  const [sessionLink, setSessionLink] = useState("");
  const [scheduling, setScheduling] = useState(false);

  // Load active cohort membership
  const fetchMyCohort = async () => {
    try {
      setLoading(true);
      const res = await apiClient.get<{ cohort_id: string; role: string }>("/accelerator/my-cohort");
      setMyCohort(res);
      await fetchDashboard(res.cohort_id);
    } catch (err: any) {
      // 404 is expected if they are not onboarding yet
      if (err.status_code !== 404) {
        toast({
          variant: "destructive",
          title: "Dashboard Error",
          description: err.detail || "Failed to fetch cohort membership"
        });
      }
      setLoading(false);
    }
  };

  const fetchDashboard = async (cohortId: string) => {
    try {
      const data = await apiClient.get<CohortDashboardData>(`/accelerator/cohort/${cohortId}/dashboard`);
      setDashboardData(data);
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Metrics Error",
        description: err.detail || "Failed to fetch cohort metrics dashboard"
      });
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    fetchMyCohort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Redeem an invite link
  const handleRedeemInvite = async () => {
    if (!tokenInput.trim()) return;
    setRedeeming(true);
    try {
      const cleanToken = tokenInput.trim();
      // Extract from raw URL if they paste the full link
      const token = cleanToken.includes("token=") ? cleanToken.split("token=")[1].split("&")[0] : cleanToken;
      
      const res = await apiClient.post<{ ok: boolean; cohort_id: string; role: string }>("/accelerator/invite/accept", {
        token
      });
      
      if (res.ok) {
        toast({
          title: "Welcome Aboard!",
          description: `You have successfully joined the cohort as a ${res.role}.`
        });
        setTokenInput("");
        fetchMyCohort();
      }
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Onboarding Failed",
        description: err.detail || "Invite token has expired or is invalid."
      });
    } finally {
      setRedeeming(false);
    }
  };

  // Generate Invite URL
  const handleGenerateInvite = async () => {
    if (!myCohort?.cohort_id || !inviteEmail.trim()) return;
    setGeneratingInvite(true);
    try {
      const res = await apiClient.post<{ invite_url: string; emailed?: boolean }>("/accelerator/invite/generate", {
        cohort_id: myCohort.cohort_id,
        email: inviteEmail.trim().toLowerCase(),
        role: inviteRole,
        expires_in_hours: 48
      });
      
      setGeneratedUrl(res.invite_url);
      setInviteEmail("");
      toast({
        title: res.emailed ? "Invite emailed" : "Invite link ready",
        description: res.emailed
          ? "We emailed the link. You can also copy it below. It works once, for their email only."
          : "We couldn't email it, so send the link yourself. It works once, for their email only."
      });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Invite Generation Failed",
        description: err.detail || "You do not have administrative permissions to invite users."
      });
    } finally {
      setGeneratingInvite(false);
    }
  };

  // Copy helper
  const handleCopyUrl = () => {
    if (!generatedUrl) return;
    navigator.clipboard.writeText(generatedUrl);
    toast({
      title: "Copied!",
      description: "Invitation link copied to clipboard."
    });
  };

  // Schedule Cohort Group Session
  const handleScheduleSession = async () => {
    if (!myCohort?.cohort_id || !sessionTitle.trim() || !sessionDate) return;
    setScheduling(true);
    try {
      // Ensure ISO date format
      const formattedDate = new Date(sessionDate).toISOString();
      await apiClient.post(`/accelerator/cohort/${myCohort.cohort_id}/session`, {
        title: sessionTitle.trim(),
        description: sessionDesc.trim() || undefined,
        session_type: sessionType,
        scheduled_at: formattedDate,
        meeting_link: sessionLink.trim() || undefined,
        max_attendees: 50
      });
      
      toast({
        title: "Session Scheduled!",
        description: `"${sessionTitle}" is active. Founders in the cohort will see it in their portal.`
      });
      setSessionTitle("");
      setSessionDesc("");
      setSessionLink("");
      setSessionDate("");
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Scheduler Failed",
        description: err.detail || "Only cohort partners/admins can schedule group sessions."
      });
    } finally {
      setScheduling(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <Loader2 className="h-8 w-8 text-primary animate-spin" />
        <p className="text-sm text-muted-foreground">Loading Accelerator Portal...</p>
      </div>
    );
  }

  // ── ONBOARDING STATE: Enter token to join ──────────────────────────────
  if (!myCohort) {
    return (
      <div className="max-w-md mx-auto py-12 px-4">
        <Card className="p-6 border-border/40 shadow-none bg-card/20 rounded-[8px] flex flex-col gap-6">
          <div className="flex flex-col gap-2 text-center items-center">
            <div className="h-12 w-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-2">
              <Shield className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold text-foreground">Join Accelerator Portal</h1>
            <p className="text-xs text-muted-foreground max-w-xs leading-relaxed">
              Your programme's sessions, your cohort and your readiness, in one place. Paste the invite link your programme manager sent you.
            </p>
          </div>

          <div className="space-y-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="token" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Invite link
              </label>
              <textarea
                id="token"
                rows={4}
                value={tokenInput}
                onChange={e => setTokenInput(e.target.value)}
                placeholder="Paste the invite link here"
                className="w-full bg-background border border-border/60 hover:border-muted-foreground/30 focus:border-primary text-xs rounded-[6px] px-3.5 py-2.5 outline-none resize-none transition-all leading-relaxed"
              />
            </div>
            
            <Button
              onClick={handleRedeemInvite}
              disabled={redeeming || !tokenInput.trim()}
              className="w-full h-11 bg-primary text-primary-foreground hover:bg-primary/95 text-xs font-bold rounded-[6px] transition-all shadow-none"
            >
              {redeeming ? <Loader2 className="h-4 w-4 animate-spin" /> : "Redeem & Link Account"}
            </Button>
          </div>

          <div className="flex items-start gap-2.5 bg-brand-500/10 border border-brand-500/20 px-3.5 py-3 rounded-[6px]">
            <AlertTriangle className="h-4 w-4 text-brand-500 shrink-0 mt-0.5" />
            <p className="text-xs text-brand-600 dark:text-brand-400 leading-normal">
              An invite works once and only for the email address it was sent to. Sign in with that email before you paste it.
            </p>
          </div>
        
          {user?.role === "admin" && (
            <div className="space-y-3 border-t border-border/40 pt-5">
              <h3 className="text-sm font-bold">Set up a programme (admin)</h3>
              {([
                ["org_name", "Organisation (e.g. the incubator)", "text"],
                ["cohort_name", "Cohort name", "text"],
                ["start_date", "Starts", "date"],
                ["end_date", "Ends", "date"],
              ] as const).map(([k, label, type]) => (
                <label key={k} className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
                  {label}
                  <input
                    type={type}
                    value={setup[k]}
                    onChange={(e) => setSetup((x) => ({ ...x, [k]: e.target.value }))}
                    className="h-10 bg-background border border-border/60 focus:border-primary text-sm text-foreground rounded-[6px] px-3 outline-none"
                  />
                </label>
              ))}
              <Button
                onClick={handleCreateProgramme}
                disabled={creating || !setup.org_name.trim() || !setup.cohort_name.trim() || !setup.start_date || !setup.end_date}
                variant="outline"
                className="w-full h-11 text-xs font-bold"
              >
                {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create programme"}
              </Button>
            </div>
          )}
        </Card>
      </div>
    );
  }

  // ── LOGGED IN PORTAL STATE: Render Dashboard ──────────────────────────────
  const isCohortAdmin = myCohort.role === "partner" || myCohort.role === "admin";

  return (
    <div className="space-y-8 py-6 max-w-7xl mx-auto px-4 sm:px-6">
      
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border/40 pb-6 shrink-0">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-widest text-primary bg-primary/10 px-2 py-0.5 rounded">
              {dashboardData?.org_name || "Enterprise Tier"}
            </span>
            <Badge variant="outline" className="text-xs uppercase font-bold text-muted-foreground">
              {myCohort.role} Mode
            </Badge>
          </div>
          <h1 className="text-3xl font-black tracking-tight text-foreground">
            {dashboardData?.cohort_name || "Cohort Portal"}
          </h1>
        </div>
      </div>

      {/* ── SECTION: Core Stats Cards ──────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="p-5 border-border/40 shadow-none bg-card/25 rounded-[8px] flex items-center gap-4">
          <div className="h-10 w-10 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Users className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wider font-bold text-muted-foreground">Cohort Startups</p>
            <h3 className="text-2xl font-black text-foreground mt-0.5">
              {dashboardData?.stats.total_startups || 0}
            </h3>
          </div>
        </Card>

        <Card className="p-5 border-border/40 shadow-none bg-card/25 rounded-[8px] flex items-center gap-4">
          <div className="h-10 w-10 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
            <Coins className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between">
              <p className="text-xs uppercase tracking-wider font-bold text-muted-foreground">Corporate Credit Pool</p>
              {isCohortAdmin && <span className="text-xs text-primary hover:underline cursor-pointer">Top up</span>}
            </div>
            <h3 className="text-2xl font-black text-foreground mt-0.5">
              {dashboardData?.credit_pool || 0} <span className="text-xs font-semibold text-muted-foreground">credits</span>
            </h3>
          </div>
        </Card>

        <Card className="p-5 border-border/40 shadow-none bg-card/25 rounded-[8px] flex items-center gap-4">
          <div className="h-10 w-10 rounded-full bg-blue-500/10 text-blue-500 flex items-center justify-center shrink-0">
            <TrendingUp className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wider font-bold text-muted-foreground">Batch Average Readiness</p>
            <h3 className="text-2xl font-black text-foreground mt-0.5">
              {dashboardData?.stats.average_readiness == null ? "—" : `${dashboardData.stats.average_readiness}/100`}
            </h3>
          </div>
        </Card>
      </div>

      {/* ── SECTION: Cohort startups Grid ───────────────────────────────────── */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Briefcase className="h-5 w-5 text-primary" /> Startups Readiness Matrix
          </h2>
          <span className="text-xs text-muted-foreground">Consent status enforces privacy barriers</span>
        </div>

        <Card className="border-border/40 rounded-[8px] shadow-none bg-card/20 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border/40 bg-muted/40 uppercase font-black text-muted-foreground tracking-wider text-xs">
                  <th className="px-4 py-3.5">Startup & Founder</th>
                  <th className="px-4 py-3.5">Industry & Stage</th>
                  <th className="px-4 py-3.5 text-center">Readiness Progress</th>
                  <th className="px-4 py-3.5">DNA Archetype</th>
                  <th className="px-4 py-3.5 text-right">Target Raise</th>
                  <th className="px-4 py-3.5 text-right">Pool Credits spent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {dashboardData?.startups.map((s, idx) => (
                  <tr key={idx} className="hover:bg-muted/15 transition-colors">
                    <td className="px-4 py-3.5">
                      <div className="font-bold text-foreground">{s.startup_name}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">{s.founder_name}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="capitalize text-foreground font-semibold">{s.sector}</div>
                      <div className="text-xs uppercase font-bold text-muted-foreground mt-0.5">{s.stage}</div>
                    </td>
                    <td className="px-4 py-3.5 align-middle">
                      <div className="flex items-center gap-3 max-w-[160px] mx-auto">
                        <div className="h-2 w-full rounded-full bg-border overflow-hidden">
                          <div
                            className="h-full bg-primary rounded-full transition-all"
                            style={{ width: `${Math.min(s.readiness_score ?? 0, 100)}%` }}
                          />
                        </div>
                        <span className="font-black text-xs shrink-0 text-foreground">{s.readiness_score == null ? "—" : Math.round(s.readiness_score)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      {s.dna_archetype === "Private" ? (
                        <span className="inline-flex items-center gap-1 text-muted-foreground text-xs">
                          <Lock className="h-2.5 w-2.5" /> Gated Private
                        </span>
                      ) : (
                        <Badge className="bg-primary/10 text-primary border-primary/20 text-xs font-bold">
                          {s.dna_archetype}
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right text-foreground font-bold">
                      {s.target_raise_usd ? (
                        `$${s.target_raise_usd.toLocaleString()}`
                      ) : (
                        <span className="text-muted-foreground text-xs font-normal flex items-center justify-end gap-1">
                          <Lock className="h-2.5 w-2.5" /> Gated Private
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right text-foreground font-bold font-mono">
                      {s.credits_consumed ?? "—"} <span className="text-xs font-normal text-muted-foreground">spent</span>
                    </td>
                  </tr>
                ))}
                
                {dashboardData?.startups.length === 0 && (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-muted-foreground">
                      No startup cohort members have linked their profiles yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* ── SECTION: Admin Action Panels ────────────────────────────────────── */}
      {isCohortAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-4">
          
          {/* Panel A: Onboarding Invites Center */}
          <Card className="p-6 border-border/40 rounded-[8px] bg-card/20 shadow-none flex flex-col gap-5">
            <div className="space-y-1">
              <h3 className="font-bold text-base text-foreground flex items-center gap-2">
                <Link className="h-4.5 w-4.5 text-primary" /> Invites & Onboarding Center
              </h3>
              <p className="text-xs text-muted-foreground">
                Create a single-use invite link for one email address.
              </p>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2 flex flex-col gap-1.5">
                  <label htmlFor="inv_email" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Target Founder Email
                  </label>
                  <input
                    id="inv_email"
                    type="email"
                    value={inviteEmail}
                    onChange={e => setInviteEmail(e.target.value)}
                    placeholder="founder@startup.com"
                    className="w-full bg-background border border-border/60 hover:border-muted-foreground/30 focus:border-primary text-xs rounded-[6px] h-10 px-3.5 outline-none transition-all"
                  />
                </div>
                
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="inv_role" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Cohort Role
                  </label>
                  <select
                    id="inv_role"
                    value={inviteRole}
                    onChange={e => setInviteRole(e.target.value)}
                    className="w-full bg-background border border-border/60 hover:border-muted-foreground/30 focus:border-primary text-xs rounded-[6px] h-10 px-2 outline-none transition-all cursor-pointer text-foreground"
                  >
                    <option value="founder">Founder</option>
                    <option value="mentor">Mentor</option>
                    <option value="partner">Partner</option>
                  </select>
                </div>
              </div>

              <Button
                onClick={handleGenerateInvite}
                disabled={generatingInvite || !inviteEmail.trim()}
                className="h-10 bg-primary text-primary-foreground hover:bg-primary/95 text-xs font-bold rounded-[6px] w-full shadow-none transition-all"
              >
                {generatingInvite ? <Loader2 className="h-4 w-4 animate-spin" /> : "Sign Invitation Token"}
              </Button>

              {/* Generated link widget */}
              {generatedUrl && (
                <div className="flex items-center gap-2 bg-background border border-border/60 rounded-[6px] h-10 px-3.5 overflow-hidden w-full transition-all">
                  <span className="text-xs text-muted-foreground truncate flex-1 leading-none">{generatedUrl}</span>
                  <button aria-label="Copy invite link"
                    onClick={handleCopyUrl}
                    className="h-7 w-7 rounded flex items-center justify-center hover:bg-muted text-muted-foreground shrink-0 transition-colors"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </Card>

          {/* Panel B: Masterclasses and sessions */}
          <Card className="p-6 border-border/40 rounded-[8px] bg-card/20 shadow-none flex flex-col gap-5">
            <div className="space-y-1">
              <h3 className="font-bold text-base text-foreground flex items-center gap-2">
                <Calendar className="h-4.5 w-4.5 text-primary" /> Masterclasses and sessions
              </h3>
              <p className="text-xs text-muted-foreground">
                Schedule group office hours and practice investor meetings.
              </p>
            </div>

            <div className="space-y-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="sess_title" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Session Title
                </label>
                <input
                  id="sess_title"
                  type="text"
                  value={sessionTitle}
                  onChange={e => setSessionTitle(e.target.value)}
                  placeholder="Series A Term Sheet Masterclass"
                  className="w-full bg-background border border-border/60 hover:border-muted-foreground/30 focus:border-primary text-xs rounded-[6px] h-10 px-3.5 outline-none transition-all"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="sess_type" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Class Format
                  </label>
                  <select
                    id="sess_type"
                    value={sessionType}
                    onChange={e => setSessionType(e.target.value)}
                    className="w-full bg-background border border-border/60 hover:border-muted-foreground/30 focus:border-primary text-xs rounded-[6px] h-10 px-2 outline-none transition-all cursor-pointer text-foreground"
                  >
                    <option value="workshop">Interactive Workshop</option>
                    <option value="masterclass">Masterclass (Lecture)</option>
                    <option value="office_hours">Office Hours</option>
                    <option value="ama">AMA Session</option>
                  </select>
                </div>
                
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="sess_date" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Scheduled Time
                  </label>
                  <input
                    id="sess_date"
                    type="datetime-local"
                    value={sessionDate}
                    onChange={e => setSessionDate(e.target.value)}
                    className="w-full bg-background border border-border/60 hover:border-muted-foreground/30 focus:border-primary text-xs rounded-[6px] h-10 px-3 outline-none transition-all text-foreground"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="sess_link" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Meeting Zoom / Meet Link
                </label>
                <input
                  id="sess_link"
                  type="text"
                  value={sessionLink}
                  onChange={e => setSessionLink(e.target.value)}
                  placeholder="https://zoom.us/j/987654321..."
                  className="w-full bg-background border border-border/60 hover:border-muted-foreground/30 focus:border-primary text-xs rounded-[6px] h-10 px-3.5 outline-none transition-all"
                />
              </div>

              <Button
                onClick={handleScheduleSession}
                disabled={scheduling || !sessionTitle.trim() || !sessionDate}
                className="h-10 bg-primary text-primary-foreground hover:bg-primary/95 text-xs font-bold rounded-[6px] w-full shadow-none transition-all"
              >
                {scheduling ? <Loader2 className="h-4 w-4 animate-spin" /> : "Schedule Masterclass & Broadcast"}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Cohort Mentoring Notice */}
      <div className="flex items-start gap-3 bg-primary/5 border border-primary/10 px-4 py-3.5 rounded-[8px] max-w-3xl">
        <ShieldAlert className="h-5 w-5 text-primary shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h4 className="text-xs font-bold text-foreground">Cohort Vetting & Privacy Framework</h4>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Startups in the program retain complete data privacy controls. Mentors and Managers can only inspect slide scorecard analytics or DNA profiles if founders enable sharing. Aggregate progress ratings are always synced to cohort grids automatically.
          </p>
        </div>
      </div>

    </div>
  );
}
