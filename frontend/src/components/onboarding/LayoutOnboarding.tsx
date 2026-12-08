import { useState, useEffect } from "react";
import { Sun, Moon, Palette, Layout, PanelLeft, CheckCircle2, ArrowRight, Monitor, Loader2, LayoutDashboard } from "@/components/icons";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { GhostCursorTour } from "./GhostCursorTour";

// Small CSS-only mockups so the layout choice isn't made blind from a generic
// icon + a paragraph -- no image assets needed, crisp at any DPI, theme-aware
// for free since they're built from the same design tokens as the real thing.
export function PillNavPreview({ active }: { active: boolean }) {
  return (
    <div className={cn(
      "relative h-[72px] rounded-[8px] border overflow-hidden transition-colors",
      active ? "border-accent/40 bg-accent/5" : "border-border bg-muted/30"
    )}>
      {/* mock content lines */}
      <div className="absolute top-2.5 left-2.5 right-2.5 space-y-1">
        <div className="h-1.5 w-3/5 rounded-full bg-foreground/10" />
        <div className="h-1.5 w-2/5 rounded-full bg-foreground/10" />
      </div>
      {/* floating pill bar */}
      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1 px-1.5 py-1 rounded-full bg-foreground/90 shadow-sm">
        <div className="h-2.5 w-2.5 rounded-full bg-accent" />
        <div className="h-2.5 w-2.5 rounded-full bg-background/40" />
        <div className="h-2.5 w-2.5 rounded-full bg-background/40" />
        <div className="h-2.5 w-2.5 rounded-full bg-background/40" />
      </div>
    </div>
  );
}

export function SidebarNavPreview({ active }: { active: boolean }) {
  return (
    <div className={cn(
      "relative h-[72px] rounded-[8px] border overflow-hidden flex transition-colors",
      active ? "border-accent/40 bg-accent/5" : "border-border bg-muted/30"
    )}>
      {/* vertical bar */}
      <div className="w-6 shrink-0 border-r border-border/60 bg-foreground/[0.04] flex flex-col items-center gap-1.5 py-2.5">
        <div className="h-2 w-2 rounded-sm bg-accent" />
        <div className="h-2 w-2 rounded-sm bg-foreground/15" />
        <div className="h-2 w-2 rounded-sm bg-foreground/15" />
      </div>
      {/* mock content lines */}
      <div className="flex-1 p-2.5 space-y-1">
        <div className="h-1.5 w-4/5 rounded-full bg-foreground/10" />
        <div className="h-1.5 w-3/5 rounded-full bg-foreground/10" />
        <div className="h-1.5 w-2/5 rounded-full bg-foreground/10" />
      </div>
    </div>
  );
}

interface LayoutOnboardingProps {
  onComplete: (theme: string, layout: string) => void;
}

export function LayoutOnboarding({ onComplete }: LayoutOnboardingProps) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [theme, setTheme] = useState("dark");
  const [layout, setLayout] = useState("pill") as any;
  const [showTour, setShowTour] = useState(false);

  useEffect(() => {
    // AppLayout already decides whether to mount this component at all (via
    // the "vp-onboarding-done" key) -- this used to ALSO gate on a second,
    // DIFFERENT key ("vp_onboarding_layout_seen") before actually opening.
    // If that second key was ever set independently of this component (e.g.
    // stale state from an earlier build), the two could get out of sync: this
    // component would mount but silently never open, onComplete would never
    // fire, and the app would fall through to whatever layout/theme already
    // happened to be in localStorage -- which is exactly how "every account
    // defaults to sidebar" could happen without anyone ever choosing it.
    // Single source of truth now: if we're mounted, we're supposed to show.
    setTimeout(() => setOpen(true), 1500);
  }, []);

  const handleFinish = () => {
    setShowTour(true);
    // After 6 seconds of guided tour, finish
    setTimeout(() => {
      localStorage.setItem("vp-theme", theme);
      localStorage.setItem("vp-layout", layout);
      onComplete(theme, layout);
      setOpen(false);
      setShowTour(false);
    }, 6000);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-4xl max-h-[90dvh] md:max-h-[85vh] w-[calc(100vw-16px)] md:w-full p-0 overflow-hidden border-none bg-background rounded-[20px] md:rounded-[32px] shadow-none">
        <div className="flex flex-col md:flex-row h-full md:min-h-[450px] max-h-[90dvh] md:max-h-[85vh] overflow-y-auto">
          {/* Left visual side */}
          <div className="hidden md:flex md:w-[32%] shrink-0 bg-black p-8 text-white flex-col justify-between relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-gold/20 via-transparent to-transparent opacity-50" />

            <div className="relative z-10">
              <div className="h-12 w-12 rounded-[8px] bg-accent/20 flex items-center justify-center mb-6 border border-accent/30">
                <LayoutDashboard className="h-6 w-6 text-accent" />
              </div>
              <h2 className="text-3xl font-sans font-black leading-tight">
                Personalise Your Space
              </h2>
              <p className="text-sm text-white/60 mt-4 leading-relaxed">
                Choose the look and feel that fits your workflow. You can always change this in your profile settings.
              </p>
            </div>

            <div className="relative z-10 pt-8">
               <div className="flex items-center gap-2 mb-4">
                  <div className={cn("h-1 w-8 rounded-full transition-all", step === 1 ? "bg-accent" : "bg-white/20")} />
                  <div className={cn("h-1 w-8 rounded-full transition-all", step === 2 ? "bg-accent" : "bg-white/20")} />
               </div>
               <p className="text-[10px] uppercase tracking-[0.2em] font-black text-accent">Step {step} of 2</p>
            </div>
          </div>

          {/* Right content side */}
          <div className="flex-1 p-5 pt-8 md:p-12 flex flex-col justify-center bg-card/10">
             {step === 1 ? (
                <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-500">
                   <div>
                      <h3 className="text-xl font-bold flex items-center gap-2">
                         <Palette className="h-5 w-5 text-accent" />
                         Choose Your Theme
                      </h3>
                      <p className="text-sm text-muted-foreground mt-1">Select the visual palette that feels right.</p>
                   </div>

                   <div className="grid grid-cols-1 gap-3">
                      {[
                        { id: "light", label: "Brilliant Light", icon: Sun, desc: "Clean, high-contrast, professional." },
                        { id: "dark", label: "Midnight Gold", icon: Moon, desc: "Focused, elegant, easy on the eyes." },
                        { id: "solarized", label: "Solarized Paper", icon: Palette, desc: "Warm tones, reduced blue light." }
                      ].map((t) => (
                         <button
                           key={t.id}
                           onClick={() => setTheme(t.id)}
                           className={cn(
                             "flex items-center gap-4 p-4 rounded-[8px] border-2 transition-all text-left group",
                             theme === t.id ? "border-accent bg-accent/5 shadow-none" : "border-border hover:border-accent/30 hover:bg-muted/50"
                           )}
                         >
                            <div className={cn(
                              "h-10 w-10 rounded-[8px] flex items-center justify-center transition-colors",
                              theme === t.id ? "bg-accent text-black" : "bg-secondary group-hover:bg-accent/10"
                            )}>
                               <t.icon className="h-5 w-5" />
                            </div>
                            <div className="flex-1">
                               <p className="text-sm font-bold">{t.label}</p>
                               <p className="text-xs text-muted-foreground mt-0.5">{t.desc}</p>
                            </div>
                            {theme === t.id && <CheckCircle2 className="h-5 w-5 text-accent" />}
                         </button>
                      ))}
                   </div>

                   <Button className="w-full h-12 rounded-[8px] bg-black text-white font-bold gap-2" onClick={() => setStep(2)}>
                      Next: Choose Layout
                      <ArrowRight className="h-4 w-4" />
                   </Button>
                </div>
             ) : (
                <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-500">
                   <div>
                      <h3 className="text-xl font-bold flex items-center gap-2">
                         <Layout className="h-5 w-5 text-accent" />
                         Navigation Style
                      </h3>
                      <p className="text-sm text-muted-foreground mt-1">How do you prefer to move between tools?</p>
                   </div>

                   <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <button
                        onClick={() => setLayout("pill")}
                        className={cn(
                          "flex flex-col gap-3 p-4 rounded-[8px] border-2 transition-all text-left",
                          layout === "pill" ? "border-accent bg-accent/5 shadow-none" : "border-border hover:border-accent/30 hover:bg-muted/50"
                        )}
                      >
                         <PillNavPreview active={layout === "pill"} />
                         <div className="flex items-center justify-between">
                            <div className={cn(
                              "h-8 w-8 rounded-[8px] flex items-center justify-center shrink-0",
                              layout === "pill" ? "bg-accent text-black" : "bg-secondary"
                            )}>
                               <Monitor className="h-4 w-4" />
                            </div>
                            {layout === "pill" && <CheckCircle2 className="h-5 w-5 text-accent shrink-0" />}
                         </div>
                         <div>
                            <p className="text-sm font-bold italic">Focus Bar (Dynamic Pill)</p>
                            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                               A floating navigation bar at the bottom that stays out of your way until you need it. Maximum focus on your content.
                            </p>
                         </div>
                      </button>

                      <button
                        onClick={() => setLayout("sidebar")}
                        className={cn(
                          "flex flex-col gap-3 p-4 rounded-[8px] border-2 transition-all text-left",
                          layout === "sidebar" ? "border-accent bg-accent/5 shadow-none" : "border-border hover:border-accent/30 hover:bg-muted/50"
                        )}
                      >
                         <SidebarNavPreview active={layout === "sidebar"} />
                         <div className="flex items-center justify-between">
                            <div className={cn(
                              "h-8 w-8 rounded-[8px] flex items-center justify-center shrink-0",
                              layout === "sidebar" ? "bg-accent text-black" : "bg-secondary"
                            )}>
                               <PanelLeft className="h-4 w-4" />
                            </div>
                            {layout === "sidebar" && <CheckCircle2 className="h-5 w-5 text-accent shrink-0" />}
                         </div>
                         <div>
                            <p className="text-sm font-bold italic">System Sidebar</p>
                            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                               A classic, persistent enterprise sidebar on the left. Best for power users who jump between many agents quickly.
                            </p>
                         </div>
                      </button>
                   </div>

                   <div className="flex gap-3 pt-2">
                       <Button variant="ghost" className="px-6 rounded-[8px] text-xs font-bold uppercase tracking-widest" onClick={() => setStep(1)}>
                         Back
                       </Button>
                       <Button
                         className="flex-1 h-12 rounded-[8px] bg-accent text-black font-black shadow-none shadow-gold/20"
                         onClick={handleFinish}
                         disabled={showTour}
                       >
                         {showTour ? <Loader2 className="h-5 w-5 animate-spin" /> : "Get Started"}
                       </Button>
                   </div>
                </div>
             )}
          </div>
        </div>
        <GhostCursorTour active={showTour} targetLayout={layout} />
      </DialogContent>
    </Dialog>
  );
}
