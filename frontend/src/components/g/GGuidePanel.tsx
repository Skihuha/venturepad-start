// ── Ask MyGee: contextual guidance, opened only on request ───────────────────────
// A side sheet (bottom sheet on phones) with guidance for the current screen.
// Radix Dialog underneath: focus moves in, Esc closes, focus returns to the
// button, and the page behind keeps its state (nothing is unmounted).
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, MessageCircle, Target } from "@/components/icons";
import { useAuthStore } from "@/stores/auth-store";
import { loadFounderPath } from "@/lib/founder-path";
import { startTourFromAnywhere } from "@/lib/gee-walk";
import { askGee } from "./GeePointer";
import { HoldToTalk, canHoldToTalk } from "./HoldToTalk";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { toolForPath } from "@/lib/tools";
import { G_GUIDE, G_UI, G_POINT, type GGuide } from "@/content/g-copy";
import { startPointing } from "./GeePointer";
import { canFollow, geeFollowOn, setGeeFollow } from "./GeeFollower";
import { GeeColourPicker } from "./GeeColourPicker";
import { Switch } from "@/components/ui/switch";
import { G_WALK } from "@/content/g-copy";
import { G_PERSONA } from "@/config/g-persona";
import { GAvatar } from "./GAvatar";
import { GCharacter } from "./GCharacter";

/** Guidance for a path: the tool's own guide, Home's, or the general one. */
export function guideForPath(pathname: string): GGuide {
  if (pathname.startsWith("/dashboard")) return G_GUIDE.home!;
  const tool = toolForPath(pathname);
  return (tool && G_GUIDE[tool.slug]) || G_GUIDE.general!;
}

export function GGuidePanel({ guide, open, onOpenChange, trigger }: {
  guide?: GGuide; open?: boolean; onOpenChange?: (o: boolean) => void; trigger?: React.ReactNode;
}) {
  const { pathname } = useLocation();
  const isMobile = useIsMobile();
  const g = guide ?? guideForPath(pathname);
  // The tool's first-visit tips live here now (they used to sit at the top of the tool).
  const hints = toolForPath(pathname)?.hints ?? [];
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {trigger && <SheetTrigger asChild>{trigger}</SheetTrigger>}
      <SheetContent side={isMobile ? "bottom" : "right"} className={cn("flex flex-col gap-4 overflow-y-auto", isMobile ? "max-h-[85vh] rounded-t-2xl" : "w-full sm:max-w-md")} data-testid="g-guide">
        <SheetHeader className="text-left">
          <div className="flex items-end gap-3">
            <GCharacter pose="thinking" size="xs" className="h-16" />
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{G_PERSONA.name} · {G_PERSONA.role}</p>
              <SheetTitle className="text-lg font-black">{g.title}</SheetTitle>
            </div>
          </div>
          <SheetDescription className="text-sm text-foreground">{g.intro}</SheetDescription>
        </SheetHeader>
        {open !== false && <NeedAHand close={() => onOpenChange?.(false)} />}
        <ul className="space-y-2.5">
          {g.tips.map((t) => (
            <li key={t} className="flex gap-2.5 text-sm leading-relaxed">
              <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
              <span>{t}</span>
            </li>
          ))}
        </ul>
        {hints.length > 0 && (
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">{G_UI.firstTime}</p>
            <ul className="space-y-1.5">
              {hints.map((t) => (
                <li key={t} className="flex gap-2.5 text-sm leading-relaxed">
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {/* Ask MyGee about this: point at any part of the screen (GeePointer). */}
        <div className="rounded-lg border border-accent/40 bg-accent/5 p-3">
          <button type="button" data-testid="gee-point-start"
            onClick={() => { onOpenChange?.(false); setTimeout(startPointing, 250); }}
            className="w-full flex items-center justify-between gap-2 min-h-[44px] text-sm font-bold">
            <span className="inline-flex items-center gap-2"><Target className="h-4 w-4 text-accent" /> {G_POINT.pointButton}</span>
            <ArrowRight className="h-4 w-4 text-accent shrink-0" />
          </button>
          <p className="text-xs text-muted-foreground">{isMobile ? G_POINT.pointHelpPhone : G_POINT.pointHelpDesktop}</p>
        </div>
        {!isMobile && canFollow() && <FollowSwitch />}
        <GeeColourPicker where="panel" className="rounded-lg border border-border p-3" />
        {g.links.length > 0 && (
          <div className="grid gap-2 pt-1">
            {g.links.map((l) => (
              <Link key={l.href} to={l.href} onClick={() => onOpenChange?.(false)}
                className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 min-h-[44px] text-sm font-semibold hover:border-accent/60 hover:bg-accent/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {l.label} <ArrowRight className="h-4 w-4 text-accent shrink-0" />
              </Link>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground mt-auto">{G_PERSONA.tagline} Your decisions stay yours.</p>
      </SheetContent>
    </Sheet>
  );
}

/** "Need a hand?": the three ways out of being stuck, at the top of Ask MyGee. */
function NeedAHand({ close }: { close: () => void }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const user = useAuthStore((s) => s.user);
  const founder = user?.role === "founder";
  const { data: path } = useQuery({ queryKey: ["founder-path"], queryFn: loadFounderPath, staleTime: 60_000, enabled: founder });
  const next = founder ? path?.next ?? null : null;
  const goNext = next && !pathname.startsWith(next.href.split("?")[0]) ? next : null;
  const talk = canHoldToTalk();
  const row = "w-full flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 min-h-[44px] text-sm font-semibold text-left hover:border-accent/60 hover:bg-accent/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  if (!user) return null;
  return (
    <div className="rounded-xl border border-accent/40 bg-accent/5 p-3 space-y-2" data-testid="need-a-hand">
      <p className="text-sm font-black">{G_WALK.handTitle}</p>
      {goNext && (
        <button type="button" className={row} data-testid="hand-next" onClick={() => { close(); navigate(goNext.href); }}>
          <span className="min-w-0">{G_WALK.handNext(goNext.label)}</span> <ArrowRight className="h-4 w-4 text-accent shrink-0" />
        </button>
      )}
      <button type="button" className={row} data-testid="hand-tour" onClick={() => { close(); setTimeout(startTourFromAnywhere, 300); }}>
        {founder ? G_WALK.handTourVideo : G_WALK.handTour} <ArrowRight className="h-4 w-4 text-accent shrink-0" />
      </button>
      <div className="flex items-center gap-2">
        <button type="button" className={row} data-testid="hand-ask" onClick={() => { close(); setTimeout(() => askGee(""), 250); }}>
          <span className="inline-flex items-center gap-2"><MessageCircle className="h-4 w-4 text-accent" /> {G_WALK.handAsk}</span>
        </button>
        {talk && <HoldToTalk where="ask" showNote={false} onText={(t) => { close(); setTimeout(() => askGee(t), 250); }} />}
      </div>
      {talk && <p className="text-xs text-muted-foreground">{G_WALK.holdHint}</p>}
    </div>
  );
}

/** Computers: switch the cursor follower (GeeFollower) on or off. */
function FollowSwitch() {
  const [on, setOn] = useState(geeFollowOn);
  return (
    <label className="flex items-start gap-3 rounded-lg border border-border p-3 cursor-pointer" data-testid="gee-follow-switch">
      <Switch checked={on} onCheckedChange={(v) => { setOn(v); setGeeFollow(v); }} aria-label={G_WALK.followLabel} className="mt-0.5" />
      <span className="text-sm">
        <span className="block font-semibold">{G_WALK.followLabel}</span>
        <span className="block text-xs text-muted-foreground">{G_WALK.followHelp}</span>
      </span>
    </label>
  );
}

/** The explicit "Ask MyGee" button, with its panel. */
export function AskGButton({ guide, className, compact = false }: { guide?: GGuide; className?: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <GGuidePanel guide={guide} open={open} onOpenChange={setOpen} trigger={
      <button type="button" aria-label={G_UI.askGLabel} data-testid="ask-g"
        className={cn("g-tinted inline-flex items-center gap-1.5 rounded-full border pl-1 pr-3 min-h-[40px] text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", compact && "pr-1", className)}>
        <GAvatar size="sm" />
        {!compact && <span>{G_UI.askG}</span>}
      </button>
    } />
  );
}
