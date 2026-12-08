import { useState } from "react";
import { Gift, Copy, CheckCircle, Users, TrendingUp, Loader2, ExternalLink, Share2, Coins } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const FRONTEND_URL = import.meta.env.VITE_FRONTEND_URL || window.location.origin;

export default function ReferralPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const [applyCode, setApplyCode] = useState("");
  const [applying, setApplying] = useState(false);

  const { data: stats, isLoading } = useQuery({
    queryKey: ["referralStats"],
    queryFn: () => apiClient.get<any>("/referrals/stats"),
    staleTime: 60_000,
  });

  // Generate code on first load if not yet created
  const { mutate: generateCode, isPending: generating } = useMutation({
    mutationFn: () => apiClient.get<any>("/referrals/my-code"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["referralStats"] });
      toast({ title: "Referral code generated!" });
    },
  });

  const referralLink = stats?.code
    ? `${FRONTEND_URL}/login?ref=${stats.code}`
    : null;

  const copyLink = async () => {
    if (!referralLink) return;
    await navigator.clipboard.writeText(referralLink);
    setCopied(true);
    toast({ title: "Copied to clipboard!" });
    setTimeout(() => setCopied(false), 2500);
  };

  const handleApply = async () => {
    if (!applyCode.trim()) {
      toast({ title: "Enter a referral code", variant: "destructive" });
      return;
    }
    setApplying(true);
    try {
      const res = await apiClient.post<any>("/referrals/apply", { code: applyCode.trim().toUpperCase() });
      toast({
        title: "Referral applied!",
        description: res.message,
      });
      setApplyCode("");
      queryClient.invalidateQueries({ queryKey: ["referralStats"] });
      queryClient.invalidateQueries({ queryKey: ["creditsBalance"] });
    } catch (err: any) {
      toast({ title: "Failed to apply code", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto w-full space-y-6 animate-fade-in py-4 pb-12">
      {/* Header */}
      <div className="flex items-center gap-3 mb-1">
        <div className="h-10 w-10 rounded-[8px] bg-primary/10 flex items-center justify-center">
          <Gift className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="font-sans text-3xl font-bold">Refer & Earn</h1>
          <p className="text-muted-foreground text-sm">Invite fellow founders and earn credits for each one who joins.</p>
        </div>
      </div>

      {/* How it works */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { icon: Share2,      label: "Share your link",        desc: "Send your unique referral link to founder friends." },
          { icon: Users,       label: "They sign up",           desc: "Your friend creates a VenturePrep account via your link." },
          { icon: Coins,         label: "Both earn credits",      desc: `You earn ${stats?.credits_per_referral ?? 50} credits · they get 25 welcome credits.` },
        ].map((step, i) => (
          <Card key={i} className="p-4 flex flex-col items-center text-center gap-3">
            <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
              <step.icon className="h-5 w-5 text-primary" />
            </div>
            <p className="font-semibold text-sm">{step.label}</p>
            <p className="text-xs text-muted-foreground leading-relaxed">{step.desc}</p>
          </Card>
        ))}
      </div>

      {/* Your code + link */}
      <Card className="p-6 space-y-4">
        <h2 className="font-semibold text-base flex items-center gap-2">
          <Gift className="h-4 w-4 text-primary" /> Your Referral Link
        </h2>

        {isLoading ? (
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading...
          </div>
        ) : stats?.code ? (
          <div className="space-y-3">
            <div className="flex gap-2">
              <Input
                value={referralLink || ""}
                readOnly
                className="text-sm font-mono bg-muted/30 h-10"
              />
              <Button onClick={copyLink} variant={copied ? "default" : "outline"} className="shrink-0 gap-2 h-10">
                {copied ? <CheckCircle className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? "Copied!" : "Copy"}
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Your code:</span>
              <code className="text-sm font-bold font-mono bg-primary/10 text-primary px-2 py-0.5 rounded">
                {stats.code}
              </code>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              You haven't generated a referral code yet.
            </p>
            <Button onClick={() => generateCode()} disabled={generating} className="gap-2">
              {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gift className="h-4 w-4" />}
              Generate My Referral Code
            </Button>
          </div>
        )}
      </Card>

        {/* Stats */}
        {stats?.code && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            {[
              { label: "Total Referrals", value: stats.total_referrals ?? 0, icon: Users },
              { label: "Credited",        value: stats.credited_referrals ?? 0, icon: CheckCircle },
              { label: "Credits Earned",  value: stats.total_credits_earned ?? 0, icon: TrendingUp },
            ].map((s) => (
              <Card key={s.label} className="p-4 flex flex-col items-center text-center gap-1">
                <s.icon className="h-5 w-5 text-primary opacity-60 mb-1" />
                <p className="text-2xl font-bold">{s.value}</p>
                <p className="text-xs text-muted-foreground font-medium">{s.label}</p>
              </Card>
            ))}
          </div>
        )}

        {/* Referral list */}
        <Card className="p-4 sm:p-5 space-y-3">
          <h3 className="font-semibold text-sm">People you referred</h3>
          <div className="divide-y">
            {(() => {
              const list = stats?.referrals ?? [];
              if (list.length === 0) {
                return (
                  <p className="text-xs text-muted-foreground py-4 text-center">
                    No referrals yet — share your link above to start earning credits.
                  </p>
                );
              }

              return list.map((r: any, i: number) => (
                <div key={i} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="text-sm font-medium">{r.referred_name}</p>
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                      {new Date(r.joined_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                      <span className="text-[9px] bg-secondary border border-border/60 px-1.5 py-0.5 rounded uppercase font-black tracking-widest">{r.status || (r.credits_awarded ? "Active" : "Signed Up")}</span>
                    </p>
                  </div>
                  {r.credits_awarded ? (
                    <span className="text-xs font-bold text-emerald-600 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full flex items-center gap-1 w-fit">
                      <CheckCircle className="h-3.5 w-3.5" /> +{r.credits_amount || 50} credits
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-brand-600 bg-brand-500/10 border border-brand-500/20 px-2.5 py-1 rounded-full uppercase tracking-widest w-fit">Pending Action</span>
                  )}
                </div>
              ));
            })()}
          </div>
        </Card>

        {/* Apply a code you received */}
        <Card className="p-4 sm:p-5 space-y-3 border-dashed">
          <h3 className="font-semibold text-sm">Have a referral code?</h3>
          <p className="text-xs text-muted-foreground">Enter a friend's referral code to claim your welcome bonus credits.</p>
          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              placeholder="e.g. CHIDI-A3F2"
              value={applyCode}
              onChange={(e) => setApplyCode(e.target.value.toUpperCase())}
              className="font-mono uppercase h-10"
              maxLength={10}
            />
            <Button onClick={handleApply} disabled={applying || !applyCode.trim()} className="shrink-0 gap-2 h-10">
              {applying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gift className="h-4 w-4" />}
              Apply
            </Button>
          </div>
        </Card>
    </div>
  );
}
