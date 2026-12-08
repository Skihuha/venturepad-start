import { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Stethoscope, CheckCircle2, ArrowRight, ChevronLeft, Presentation } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import DeckReviewPage from "./DeckReviewPage";
import DeckBuildPage from "./DeckBuildPage";
import deckStudioVisual from "@/assets/deck-studio-visual.png";
import { HowToButton } from "@/components/ui/HowToButton";
import { DECK_BUILDER_PARKED } from "@/lib/mvp";

type DeckTab = "architect" | "doctor" | null;

const TAB_META = {
  architect: {
    icon: Presentation,
    color: "text-purple-500",
    bg: "bg-purple-500/10",
    label: "Deck Architect",
    tagline: "Build a world-class pitch deck from scratch",
    description:
      "Start here if you don't have a deck yet — or need to rebuild yours from the ground up. Deck Architect uses your Founder DNA profile and a guided AI workflow to produce a complete, investor-ready deck structure in minutes.",
    achieves: [
      "Full deck outline tailored to your raise & sector",
      "Slide-by-slide narrative with investor-tested framing",
      "Exportable structure you can drop into any design tool",
    ],
  },
  doctor: {
    icon: Stethoscope,
    color: "text-blue-500",
    bg: "bg-blue-500/10",
    label: "Deck Doctor",
    tagline: "Get brutal, slide-by-slide investor feedback on your existing deck",
    description:
      "Upload your current pitch deck as a PDF. Deck Doctor reads every slide the way a VC would — scoring your narrative, problem framing, market size, traction, and ask. It flags the exact slides killing your chances and gives you a specific rewrite.",
    achieves: [
      "Slide-by-slide pass / concern / fail verdict",
      "Investor reaction written in plain English",
      "Concrete rewrites for every weak slide",
    ],
  },
};

export default function DeckPage() {
  const location = useLocation();
  const navigate = useNavigate();
  
  // Determine initial state based on URL, or default to null for the gateway
  const getInitialTab = (): DeckTab => {
    // Deck Maker (Architect) is parked for the MVP: the page is Deck Doctor only.
    if (DECK_BUILDER_PARKED) return "doctor";
    if (location.pathname.includes("review") || location.pathname.includes("doctor")) return "doctor";
    if (location.pathname.includes("architect") || location.pathname.includes("build")) return "architect";
    return null;
  };

  const [activeTab, setActiveTab] = useState<DeckTab>(getInitialTab());

  // Keep URL in sync
  useEffect(() => {
    if (activeTab === "doctor") {
      window.history.replaceState(null, "", "/deck/review"); // a real route, so a reload works
    } else if (activeTab === "architect") {
      window.history.replaceState(null, "", "/deck/architect");
    } else {
      window.history.replaceState(null, "", "/deck");
    }
  }, [activeTab]);

  if (activeTab === null) {
    return (
      <div className="max-w-5xl mx-auto w-full flex flex-col items-center justify-center min-h-[75vh] space-y-10 animate-in fade-in zoom-in-95 duration-500 py-10 px-4">
        <div className="text-center space-y-4">
          <div className="inline-flex items-center justify-center p-2 bg-primary/10 rounded-2xl mb-2">
            <Presentation className="h-6 w-6 text-primary" />
          </div>
          <h1 className="text-4xl md:text-5xl font-black font-sans tracking-tight">Deck Studio Gateway</h1>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            Select an AI agent below based on where you are in your fundraising journey.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full max-w-4xl">
          {/* Deck Architect Card */}
          <Card 
            className="group relative overflow-hidden p-8 border-2 border-border hover:border-purple-500/40 hover:shadow-xl transition-all duration-300 cursor-pointer flex flex-col h-full bg-card hover:bg-purple-500/[0.02]"
            onClick={() => setActiveTab("architect")}
          >
            <div className="h-16 w-16 rounded-2xl bg-purple-500/10 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
              <Presentation className="h-8 w-8 text-purple-600 dark:text-purple-400" />
            </div>
            <h2 className="text-2xl font-black mb-2">Deck Architect</h2>
            <p className="font-semibold text-purple-600 dark:text-purple-400 mb-4 text-sm">I need to build a deck from scratch</p>
            <p className="text-muted-foreground text-sm leading-relaxed mb-8 flex-1">
              Start with your Founder DNA profile and let AI generate a complete, investor-ready deck structure tailored to your raise.
            </p>
            <div className="space-y-2.5 mb-8">
              {TAB_META.architect.achieves.map((feat, i) => (
                <div key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 text-purple-500 shrink-0 mt-0.5" />
                  <span>{feat}</span>
                </div>
              ))}
            </div>
            <Button className="w-full gap-2 bg-purple-600 hover:bg-purple-700 text-white mt-auto group-hover:shadow-md transition-all">
              Start Building <ArrowRight className="h-4 w-4" />
            </Button>
          </Card>

          {/* Deck Doctor Card */}
          <Card 
            className="group relative overflow-hidden p-8 border-2 border-border hover:border-blue-500/40 hover:shadow-xl transition-all duration-300 cursor-pointer flex flex-col h-full bg-card hover:bg-blue-500/[0.02]"
            onClick={() => setActiveTab("doctor")}
          >
            <div className="h-16 w-16 rounded-2xl bg-blue-500/10 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
              <Stethoscope className="h-8 w-8 text-blue-600 dark:text-blue-400" />
            </div>
            <h2 className="text-2xl font-black mb-2">Deck Doctor</h2>
            <p className="font-semibold text-blue-600 dark:text-blue-400 mb-4 text-sm">I have an existing deck to review</p>
            <p className="text-muted-foreground text-sm leading-relaxed mb-8 flex-1">
              Upload your PDF pitch deck and get brutal, slide-by-slide feedback exactly how a VC would analyze it, plus actionable rewrites.
            </p>
            <div className="space-y-2.5 mb-8">
              {TAB_META.doctor.achieves.map((feat, i) => (
                <div key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
                  <span>{feat}</span>
                </div>
              ))}
            </div>
            <Button className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white mt-auto group-hover:shadow-md transition-all">
              Upload Deck <ArrowRight className="h-4 w-4" />
            </Button>
          </Card>
        </div>
      </div>
    );
  }

  const meta = TAB_META[activeTab];
  const Icon = meta.icon;

  return (
    <div className="max-w-5xl mx-auto w-full flex flex-col space-y-4 animate-fade-in py-4 pb-12">
      
      {/* Back to gateway button */}
      {!DECK_BUILDER_PARKED && <button 
        onClick={() => setActiveTab(null)}
        className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors w-fit mb-2"
      >
        <ChevronLeft className="h-4 w-4" /> Back to Studio Gateway
      </button>}

      {/* ── Agent description banner ── */}
      <div className="mb-6 rounded-xl border bg-gradient-to-br from-card to-muted/30 flex flex-col md:flex-row overflow-hidden shadow-sm">
        <div className="flex-1 p-6 lg:p-8 space-y-4">
          <div className="flex items-start gap-4">
            <div className={cn("h-12 w-12 rounded-xl flex items-center justify-center shrink-0 shadow-inner", meta.bg)}>
              <Icon className={cn("h-6 w-6", meta.color)} />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <h1 className="font-sans text-2xl font-black">{meta.label}</h1>
                <span className={cn("text-[10px] font-bold uppercase tracking-widest px-2.5 py-0.5 rounded-full border", meta.bg, meta.color, `border-${meta.color.split('-')[1]}-200`)}>AI Agent</span>
                <HowToButton agentId="deck" size="sm" />
              </div>
              <p className={cn("text-sm font-bold", meta.color)}>{meta.tagline}</p>
            </div>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">{meta.description}</p>
        </div>
        <div className="hidden md:flex w-[35%] bg-muted/20 border-l border-border/50 items-center justify-center p-4 relative overflow-hidden group">
          <div className="absolute inset-0 bg-gradient-to-br from-white/20 to-transparent pointer-events-none z-10" />
          <img 
            src={deckStudioVisual} 
            alt="Agent Visual" 
            className="w-full h-full object-contain filter drop-shadow-none group-hover:scale-105 transition-transform duration-700 mix-blend-multiply" 
          />
        </div>
      </div>

      {/* ── Tab switcher (secondary nav) ── */}
      {!DECK_BUILDER_PARKED && <div className="flex items-center gap-1 p-1 bg-muted rounded-lg w-fit mb-6 shrink-0">
        {(["architect", "doctor"] as const).map((tab) => {
          const t = TAB_META[tab];
          const TIcon = t.icon;
          return (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={cn(
                "flex items-center gap-2 px-5 py-2 rounded-md text-sm font-bold transition-all duration-150",
                activeTab === tab
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted-foreground/5"
              )}
            >
              <TIcon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>}

      {/* ── Page content ── */}
      <div className="flex-1 min-h-0 bg-card rounded-xl border p-1 shadow-sm">
        {activeTab === "doctor" ? <DeckReviewPage /> : <DeckBuildPage />}
      </div>
    </div>
  );
}
