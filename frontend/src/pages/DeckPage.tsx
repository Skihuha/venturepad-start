import { useState } from "react";
import { useLocation } from "react-router-dom";
import { Stethoscope, Wand2, Zap, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import DeckReviewPage from "./DeckReviewPage";
import DeckBuildPage from "./DeckBuildPage";
import deckStudioVisual from "@/assets/deck-studio-visual.png";
import { HowToButton } from "@/components/ui/HowToButton";
const visualImg = deckStudioVisual;

type DeckTab = "architect" | "doctor";

const TAB_META = {
  architect: {
    icon: Wand2,
    color: "text-purple-500",
    bg: "bg-purple-500/10",
    label: "Deck Architect",
    tagline: "Build a world-class pitch deck from scratch",
    description:
      "Start here if you don't have a deck yet — or need to rebuild yours from the ground up. Deck Architect uses your Founder DNA profile and a guided AI workflow to produces a complete, investor-ready deck structure in minutes. Choose your industry, stage, and raise size, and the AI generates every slide with the right narrative arc.",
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
      "Upload your current pitch deck as a PDF. Deck Doctor reads every slide the way a VC would — scoring your narrative, problem framing, market size, traction, and ask. It flags the exact slides killing your chances and gives you a specific rewrite for each one. Most founders discover 3–5 critical issues they didn't see.",
    achieves: [
      "Slide-by-slide pass / concern / fail verdict",
      "Investor reaction written in plain English — no jargon",
      "Concrete rewrites for every weak slide",
    ],
  },
};

export default function DeckPage() {
  const location = useLocation();
  const initial: DeckTab = location.pathname.includes("review") ? "doctor" : "architect";
  const [activeTab, setActiveTab] = useState<DeckTab>(initial);

  const meta = TAB_META[activeTab];
  const Icon = meta.icon;

  return (
    <div className="max-w-5xl mx-auto w-full flex flex-col space-y-6 animate-fade-in py-4 pb-12">

      {/* ── Agent description banner ── */}
      <div className="mb-6 rounded-[8px] border bg-gradient-to-br from-card to-muted/30 flex flex-col md:flex-row overflow-hidden shadow-sm">
        <div className="flex-1 p-6 space-y-4">
          <div className="flex items-start gap-4">
            <div className={cn("h-12 w-12 rounded-[8px] flex items-center justify-center shrink-0", meta.bg)}>
              <Icon className={cn("h-6 w-6", meta.color)} />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-sans text-2xl font-black">{meta.label}</h1>
                <span className="text-xs font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-400">Agent 1</span>
                <span className={cn("text-xs font-bold uppercase tracking-widest px-2 py-0.5 rounded-full", meta.bg, meta.color)}>AI Agent</span>
                <HowToButton agentId="deck" size="sm" />
              </div>
              <p className={cn("text-sm font-semibold mt-0.5", meta.color)}>{meta.tagline}</p>
            </div>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">{meta.description}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {meta.achieves.map((a, i) => (
              <div key={i} className="flex items-start gap-2 text-sm">
                <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                <span className="text-foreground/80 leading-snug">{a}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="hidden md:flex w-[35%] bg-[#F5F5F0] border-l border-border/50 items-center justify-center p-4 relative overflow-hidden group">
          <div className="absolute inset-0 bg-gradient-to-br from-white/20 to-transparent pointer-events-none z-10" />
          <img 
            src={visualImg} 
            alt="Agent Visual" 
            className="w-full h-full object-contain filter drop-shadow-none group-hover:scale-105 transition-transform duration-700 mix-blend-multiply" 
          />
        </div>
      </div>

      {/* ── Tab switcher ── */}
      <div className="flex items-center gap-1 p-1 bg-muted rounded-[8px] w-fit mb-6 shrink-0">
        {(["architect", "doctor"] as DeckTab[]).map((tab) => {
          const t = TAB_META[tab];
          const TIcon = t.icon;
          return (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={cn(
                "flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold transition-all duration-150",
                activeTab === tab
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <TIcon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ── Page content ── */}
      <div className="flex-1 min-h-0">
        {activeTab === "doctor" ? <DeckReviewPage /> : <DeckBuildPage />}
      </div>
    </div>
  );
}
