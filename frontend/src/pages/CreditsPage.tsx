import { useState, useEffect } from "react";
import {
  Zap, CreditCard, Check, Loader2, TrendingDown, TrendingUp,
  Clock, Sparkles, Coins, Info, Smartphone,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/utils";

const FEATURE_COSTS = [
  { feature: "Agent 0 — Founder DNA", cost: 5, icon: "🧠", note: "FREE for your first run" },
  { feature: "Investor Simulation", cost: 10, icon: "🎯" },
  { feature: "Deck Doctor", cost: 8, icon: "🔬" },
  { feature: "Deck Architect", cost: 15, icon: "✨" },
  { feature: "Voice Analysis", cost: 3, icon: "🎙️" },
  { feature: "Video Analysis", cost: 3, icon: "🎬" },
];

const AI_PROVIDERS = [
  { name: "Claude", company: "Anthropic", emoji: "⚡", note: "Best for structured analysis & pitch coaching" },
  { name: "Gemini", company: "Google", emoji: "♊", note: "Best for video presence & multimodal feedback" },
  { name: "GPT-4o", company: "OpenAI", emoji: "🤖", note: "Alternative for voice & text analysis" },
];

export default function CreditsPage() {
  const { toast } = useToast();
  const [purchasing, setPurchasing] = useState<string | null>(null);
  const [mpesaPack, setMpesaPack] = useState<any | null>(null);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [mpesaLoading, setMpesaLoading] = useState(false);

  const { data: balanceData, isLoading: isBalanceLoading, refetch } = useQuery({
    queryKey: ["creditsBalance"],
    queryFn: () => apiClient.get<any>("/credits/balance"),
  });

  const { data: packsData, isLoading: isPacksLoading } = useQuery({
    queryKey: ["creditPacks"],
    queryFn: () => apiClient.get<any>("/credits/packs"),
  });

  const balance = balanceData?.balance ?? 0;
  const lifetimeSpent = balanceData?.lifetime_spent ?? 0;
  const transactions = balanceData?.transactions || [];
  const packs = packsData?.packs || [];

  const handlePurchasePaystack = async (packId: string) => {
    setPurchasing(packId);
    try {
      const res = await apiClient.post<any>("/credits/purchase", { pack_id: packId });
      if (res.checkout_url) {
        window.location.href = res.checkout_url;
      }
    } catch (e: any) {
      toast({ title: "Purchase failed", description: e.detail || e.message, variant: "destructive" });
    } finally {
      setPurchasing(null);
    }
  };

  const handlePurchaseMpesa = async () => {
    if (!mpesaPack || !phoneNumber) return;
    setMpesaLoading(true);
    try {
      const res = await apiClient.post<any>("/credits/purchase/mpesa", {
        pack_id: mpesaPack.id,
        phone_number: phoneNumber
      });
      if (res.status === "pending") {
        toast({
          title: "STK Push Sent",
          description: "Please enter your M-Pesa PIN on your phone to complete the purchase.",
        });
        setMpesaPack(null);
      }
    } catch (e: any) {
      toast({ title: "M-Pesa failed", description: e.detail || e.message, variant: "destructive" });
    } finally {
      setMpesaLoading(false);
    }
  };

  // Paystack redirect params (set in callback_url)
  const params = new URLSearchParams(window.location.search);
  const justPurchased = params.get("success") === "1";
  const newCredits = params.get("credits");
  const paystackRef = params.get("trxref") || params.get("reference");

  // Auto-verify payment if we have a reference and haven't credited yet
  const [verifying, setVerifying] = useState(false);
  useEffect(() => {
    if (justPurchased && paystackRef && !verifying) {
      setVerifying(true);
      apiClient.get(`/credits/verify/${paystackRef}`)
        .then(() => refetch())
        .catch(() => {/* webhook may have already handled it */})
        .finally(() => setVerifying(false));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="max-w-4xl mx-auto space-y-8 animate-fade-in py-6 pb-16">

      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-[8px] bg-primary/10 flex items-center justify-center">
          <Coins className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="font-sans text-2xl lg:text-3xl font-bold">VenturePrepCredits</h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            One unified currency · Works with Claude, Gemini & GPT · Pay only for what you use
          </p>
        </div>
      </div>

      {/* Purchase success banner */}
      {justPurchased && (
        <div className="bg-green-500/10 border border-green-500/30 rounded-[8px] p-4 flex items-center gap-3">
          <Check className="h-5 w-5 text-green-500 shrink-0" />
          <p className="text-sm font-semibold text-green-700 dark:text-green-400">
            {newCredits ? `${Number(newCredits).toLocaleString()} credits added to your account!` : "Credits added successfully!"}
          </p>
        </div>
      )}

      {/* Balance + how it works */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Card className="p-6 border-2 border-primary/20 bg-gradient-to-br from-primary/5 to-transparent">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">Your Balance</p>
          {isBalanceLoading ? (
            <div className="h-12 w-24 bg-muted animate-pulse rounded" />
          ) : (
            <div className="flex items-end gap-2">
              <span className="text-5xl font-black text-primary tabular-nums">{balance.toLocaleString()}</span>
              <span className="text-lg text-muted-foreground mb-1">VPCredits</span>
            </div>
          )}
          <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
            <span>Lifetime used: <strong>{lifetimeSpent}</strong></span>
          </div>
          <p className="text-xs text-muted-foreground mt-2 border-t pt-2">
            New accounts receive <strong>50 free credits</strong> on signup
          </p>
        </Card>

        <Card className="p-6 bg-gradient-to-br from-amber-500/5 to-transparent border-amber-500/20">
          <div className="flex items-center gap-2 mb-3">
            <Sparkles className="h-4 w-4 text-amber-500" />
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">How VPCredits Work</p>
          </div>
          <ul className="space-y-2 text-xs text-muted-foreground">
            <li className="flex gap-2 items-start">
              <span className="text-amber-500 font-bold shrink-0 mt-0.5">→</span>
              One credit price — same cost whether you use Claude, Gemini, or GPT
            </li>
            <li className="flex gap-2 items-start">
              <span className="text-amber-500 font-bold shrink-0 mt-0.5">→</span>
              Credits deduct when AI starts processing (not on file upload)
            </li>
            <li className="flex gap-2 items-start">
              <span className="text-amber-500 font-bold shrink-0 mt-0.5">→</span>
              No subscription — buy a pack, use at your own pace, never expire
            </li>
            <li className="flex gap-2 items-start">
              <span className="text-amber-500 font-bold shrink-0 mt-0.5">→</span>
              Prompts library is free — credits only apply to live AI sessions
            </li>
          </ul>
        </Card>
      </div>

      {/* AI Providers */}
      <div className="space-y-3">
        <h2 className="font-sans font-bold text-lg flex items-center gap-2">
          <Info className="h-4 w-4 text-muted-foreground" /> Supported AI Providers
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {AI_PROVIDERS.map((p) => (
            <div key={p.name} className="flex items-start gap-3 p-4 rounded-[8px] border bg-card">
              <span className="text-2xl">{p.emoji}</span>
              <div>
                <p className="font-bold text-sm">{p.name} <span className="text-xs text-muted-foreground font-normal">by {p.company}</span></p>
                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{p.note}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Credit packs */}
      <div className="space-y-4">
        <h2 className="font-sans font-bold text-xl">Buy Credits</h2>
        {isPacksLoading ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Card key={i} className="p-5 animate-pulse h-44" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {packs.map((pack: any) => (
              <Card
                key={pack.id}
                className={cn(
                  "p-5 relative flex flex-col gap-3 border-2 transition-all hover:shadow-none",
                  pack.popular ? "border-primary bg-primary/5 shadow-sm" : "hover:border-primary/40"
                )}
              >
                {pack.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <Badge className="bg-primary text-primary-foreground text-xs px-3 py-0.5 shadow">
                      Most Popular
                    </Badge>
                  </div>
                )}
                <div>
                  <p className="font-bold text-sm text-muted-foreground">{pack.name}</p>
                  <p className="text-3xl font-black text-primary mt-1 tabular-nums">
                    {pack.credits >= 1000 ? `${pack.credits / 1000}k` : pack.credits}
                  </p>
                  <p className="text-xs text-muted-foreground">VPCredits</p>
                </div>
                <div className="mt-auto space-y-1">
                  <p className="text-xs text-muted-foreground">
                    ${(pack.price_usd / pack.credits * 100).toFixed(1)}¢ / credit
                  </p>
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <Button
                      size="sm"
                      className="gap-1.5"
                      variant={pack.popular ? "default" : "outline"}
                      onClick={() => handlePurchasePaystack(pack.id)}
                      disabled={!!purchasing}
                    >
                      {purchasing === pack.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <CreditCard className="h-3 w-3" />
                      )}
                      Paystack
                    </Button>
                    <Button
                      size="sm"
                      className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white border-none"
                      onClick={() => setMpesaPack(pack)}
                      disabled={!!purchasing}
                    >
                      <Smartphone className="h-3 w-3" />
                      M-Pesa
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground text-center">
          Secure checkout via Paystack or M-Pesa · Cards, Mobile Money & Bank Transfer · No recurring charges
        </p>
      </div>

      {/* M-Pesa Dialog */}
      <Dialog open={!!mpesaPack} onOpenChange={(open) => !open && setMpesaPack(null)}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Smartphone className="h-5 w-5 text-emerald-600" />
              M-Pesa STK Push
            </DialogTitle>
            <DialogDescription>
              Buy {mpesaPack?.credits} VPCredits for KES {mpesaPack?.price_kes}.
              Enter your Safaricom number to receive the prompt.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="phone">Phone Number</Label>
              <Input
                id="phone"
                placeholder="254712345678"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
              />
              <p className="text-[10px] text-muted-foreground">
                Format: 2547XXXXXXXX or 07XXXXXXXX
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button
              className="w-full bg-emerald-600 hover:bg-emerald-700"
              onClick={handlePurchaseMpesa}
              disabled={mpesaLoading || !phoneNumber}
            >
              {mpesaLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Pay KES {mpesaPack?.price_kes}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Feature pricing */}
      <div className="space-y-4">
        <h2 className="font-sans font-bold text-xl">Feature Pricing</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {FEATURE_COSTS.map((item) => (
            <div
              key={item.feature}
              className="flex items-center justify-between p-4 rounded-[8px] border bg-card hover:bg-muted/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <span className="text-xl">{item.icon}</span>
                <div>
                  <p className="text-sm font-semibold">{item.feature}</p>
                  {item.note && (
                    <p className="text-xs text-green-600 dark:text-green-400 font-medium">{item.note}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 bg-primary/10 px-3 py-1 rounded-full">
                <Zap className="h-3 w-3 text-primary" />
                <span className="text-sm font-bold text-primary tabular-nums">{item.cost}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Transaction history */}
      {transactions.length > 0 && (
        <div className="space-y-4">
          <h2 className="font-sans font-bold text-xl flex items-center gap-2">
            <Clock className="h-5 w-5 text-muted-foreground" /> Transaction History
          </h2>
          <div className="space-y-2">
            {transactions.map((tx: any) => (
              <div key={tx.id} className="flex items-center justify-between p-3.5 rounded-[8px] border bg-card">
                <div className="flex items-center gap-3">
                  {tx.amount > 0 ? (
                    <TrendingUp className="h-4 w-4 text-green-500 shrink-0" />
                  ) : (
                    <TrendingDown className="h-4 w-4 text-muted-foreground shrink-0" />
                  )}
                  <div>
                    <p className="text-sm font-medium">{tx.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {tx.created_at
                        ? new Date(tx.created_at).toLocaleDateString("en-US", {
                            month: "short", day: "numeric", year: "numeric",
                          })
                        : ""}
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    "text-sm font-bold tabular-nums",
                    tx.amount > 0
                      ? "text-green-600 dark:text-green-400"
                      : "text-muted-foreground"
                  )}
                >
                  {tx.amount > 0 ? "+" : ""}{tx.amount}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
