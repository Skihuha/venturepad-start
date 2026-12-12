// ── First-run welcome (founders) ─────────────────────────────────────────────
// Replaces the layout wizard, the cursor animation and the feature picker:
// one screen that says what the welcome gift holds (read from the founder's
// own pass, never assumed) and asks what they need most, then takes them there.
import { WeeklyOptIn } from "@/components/email/WeeklyOptIn";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Gift, Dna, FileSearch, Target, Compass, PieChart, Wallet, ArrowRight } from "@/components/icons";
import { trackEvent } from "@/lib/funnel";
import { GReaction } from "@/components/g/GReaction";
import { GCelebrate } from "@/components/g/GCelebrate";
import { allowanceList, loadBilling, timeLeft, remaining } from "@/lib/billing";

export const WELCOME_DONE_PREFIX = "vp-welcome-done:";
export const FIRST_NEED_KEY = "vp-first-need";

export const NEEDS = [
  { key: "ready", label: "Know if I'm ready to raise", tool: "Founder DNA", href: "/agent0", icon: Dna },
  { key: "deck", label: "Fix my pitch deck", tool: "Deck Doctor", href: "/deck/review", icon: FileSearch },
  { key: "practise", label: "Practise the hard questions", tool: "Pitch Simulator", href: "/simulation", icon: Target },
  { key: "investors", label: "Find investors who fit", tool: "Investor Match", href: "/investor-agent", icon: Compass },
  { key: "termsheet", label: "Understand a term sheet", tool: "Deal Room", href: "/term-sheet", icon: PieChart },
  { key: "grants", label: "Find grants and funding calls", tool: "Funding", href: "/opportunities", icon: Wallet },
] as const;

export function welcomeDone(userId: string): boolean {
  try { return localStorage.getItem(WELCOME_DONE_PREFIX + userId) === "1"; } catch { return true; }
}

export function WelcomeSheet({ userId, firstName, onTour, onClose }: {
  userId: string; firstName: string; onTour: () => void; onClose: () => void;
}) {
  const navigate = useNavigate();
  const { data: billing } = useQuery({ queryKey: ["billing"], queryFn: loadBilling, staleTime: 60_000, retry: false });
  const gift = billing?.passes.find((p) => p.product_id === "welcome");
  const giftLeft = gift ? allowanceList(remaining([gift])) : [];

  const finish = (href?: string, needKey?: string) => {
    try {
      localStorage.setItem(WELCOME_DONE_PREFIX + userId, "1");
      if (needKey) localStorage.setItem(FIRST_NEED_KEY, needKey);
    } catch { /* storage blocked */ }
    trackEvent("welcome_need", { need: needKey ?? (href ? "home" : "closed") });
    onClose();
    if (href) navigate(href);
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) finish(); }}>
      <DialogContent className="max-w-lg max-h-[92vh] overflow-y-auto p-5 sm:p-6" data-testid="welcome-sheet">
        <DialogTitle className="text-xl font-extrabold">Welcome{firstName ? `, ${firstName}` : ""}</DialogTitle>
        <DialogDescription className="text-sm text-muted-foreground">
          Everything is switched on. Pick what you need most and we'll take you straight there.
        </DialogDescription>
        {/* The account was just created: Gee acknowledges it once, with text. */}
        <div className="relative"><GReaction event="signup_success" /><GCelebrate id="signup" /></div>

        {gift && giftLeft.length > 0 && (
          <div className="rounded-[10px] border border-accent/30 bg-accent/10 p-3 flex items-start gap-3" data-testid="welcome-gift">
            <Gift className="h-5 w-5 text-accent shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold">Your welcome gift: {giftLeft.join(", ")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Free, {timeLeft(gift.ends_at)}. No payment needed.</p>
            </div>
          </div>
        )}

        <div className="grid gap-2">
          {NEEDS.map((n) => (
            <button key={n.key} type="button" onClick={() => finish(n.href, n.key)}
              className="flex items-center gap-3 rounded-[10px] border border-border p-3 min-h-[52px] text-left hover:border-primary/50 hover:bg-primary/5 transition-colors">
              <n.icon className="h-5 w-5 text-primary shrink-0" />
              <span className="flex-1">
                <span className="block text-sm font-semibold">{n.label}</span>
                <span className="block text-xs text-muted-foreground">{n.tool}</span>
              </span>
              <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
            </button>
          ))}
        </div>

        <WeeklyOptIn variant="tick" />

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <button type="button" onClick={() => { finish(); onTour(); }} className="flex-1 min-h-[40px] text-sm font-semibold text-primary hover:underline">
            Show me around first (1 minute)
          </button>
          <button type="button" onClick={() => finish("/dashboard")} className="flex-1 min-h-[40px] text-sm text-muted-foreground hover:text-foreground">
            Just take me Home
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
