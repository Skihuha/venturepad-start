import * as React from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BentoGridShowcase } from "@/components/ui/bento-product-features";
import { Brain, Stethoscope, Target, ArrowRight, Wrench, Wand2, AudioWaveform, Users, Sparkles, CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";

const InvestorSimulationCard = () => (
  <Card className="flex h-full flex-col bg-card/50 backdrop-blur-sm border-border/40 hover:border-emerald-400/40 transition-all">
    <CardHeader>
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-[8px] bg-emerald-500/10 border border-emerald-500/20">
        <Target className="h-6 w-6 text-emerald-400" />
      </div>
      <CardTitle>Pitch Simulator</CardTitle>
      <CardDescription className="mt-2 text-sm leading-relaxed">
        Our AI investor personas — built from real investor behaviour — ask the questions that break most founders. Pressure-test your pitch and defend your numbers before you step into the room.
      </CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      <div className="p-4 rounded-[8px] bg-secondary/40 border border-border/30 rounded-tl-sm relative">
        <span className="absolute -top-2 left-3 bg-secondary px-2 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Marcus · TLcom (Brutal)</span>
        <p className="text-[12px] text-foreground/90 leading-relaxed italic mt-1">"Your CAC is ₦18,000 but your LTV is ₦22,000. That's a 1.2x ratio. I'm not funding a company with 12-month payback at this stage — talk me out of it."</p>
      </div>
      <div className="space-y-3 pt-2">
        <div className="flex justify-between items-center text-xs">
          <span className="font-bold">Objections Defended</span>
          <span className="text-emerald-400 font-black">5/7</span>
        </div>
        <div className="flex justify-between items-center text-xs">
          <span className="font-bold">Stage-Calibrated Difficulty</span>
          <Badge variant="outline" className="text-[9px] bg-background border-border/40">Seed - Series A</Badge>
        </div>
        <div className="flex justify-between items-center text-xs">
          <span className="font-bold">Real-time Score</span>
          <span className="text-amber-400 font-black">74/100</span>
        </div>
      </div>
    </CardContent>
    <CardFooter className="mt-auto">
      <Button asChild variant="outline" className="w-full justify-between border-border/40 hover:text-emerald-400 hover:border-emerald-400/30">
        <Link to="/simulation">Run Simulation <ArrowRight className="h-4 w-4" /></Link>
      </Button>
    </CardFooter>
  </Card>
);

const DeckDoctorCard = () => (
  <Card className="h-full bg-card/50 backdrop-blur-sm border-border/40 hover:border-blue-400/40 transition-all">
    <CardContent className="flex h-full flex-col justify-between p-6">
      <div className="flex items-start justify-between mb-4">
        <div>
          <CardTitle className="text-base font-bold">Deck Doctor</CardTitle>
          <CardDescription>AI slide-by-slide critique</CardDescription>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-blue-500/10 border border-blue-500/20">
          <Stethoscope className="h-5 w-5 text-blue-400" />
        </div>
      </div>
      <div className="space-y-3">
        <div className="p-3 rounded-[6px] bg-emerald-500/10 border border-emerald-500/20">
          <p className="text-xs font-bold text-emerald-400 mb-1">Problem Slide</p>
          <p className="text-[11px] text-muted-foreground">Strong, specific and personal. Keep.</p>
        </div>
        <div className="p-3 rounded-[6px] bg-rose-500/10 border border-rose-500/20">
          <p className="text-xs font-bold text-rose-400 mb-1">Market Size</p>
          <p className="text-[11px] text-muted-foreground">TAM is top-down. No bottom-up defense.</p>
        </div>
      </div>
      <Button asChild variant="ghost" className="w-full justify-between mt-4 border border-border/40 hover:text-blue-400">
        <Link to="/deck/review">Analyse Deck <ArrowRight className="h-4 w-4" /></Link>
      </Button>
    </CardContent>
  </Card>
);

const ToolboxOverviewCard = () => (
  <Card className="relative h-full w-full overflow-hidden border-border/40 bg-accent/5 hover:border-amber-400/40 transition-all">
    <div
      className="absolute inset-0 opacity-20"
      style={{
        backgroundImage: "radial-gradient(hsl(var(--accent)) 1px, transparent 1px)",
        backgroundSize: "16px 16px",
      }}
    />
    <CardContent className="relative z-10 flex h-full flex-col items-center justify-center p-6 text-center">
      <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-[8px] bg-amber-500/10 border border-amber-500/20">
        <Wrench className="h-5 w-5 text-amber-500" />
      </div>
      <span className="text-4xl font-black text-accent drop-shadow-sm">7+ Tools</span>
      <span className="text-sm font-bold text-foreground mt-2">Founder Toolbox</span>
      <span className="text-[10px] text-muted-foreground uppercase tracking-wider mt-1">Ready for Scenarios</span>
    </CardContent>
  </Card>
);

const DIYKingCard = () => (
  <Card className="h-full bg-card/50 backdrop-blur-sm border-border/40 hover:border-amber-400/40 transition-all">
    <CardContent className="flex h-full flex-col justify-center p-6">
      <div className="flex items-center gap-3 mb-2">
        <Wand2 className="h-5 w-5 text-amber-400" />
        <CardTitle className="text-base font-bold">DIY King · Prompt Engine</CardTitle>
      </div>
      <CardDescription className="text-xs leading-relaxed text-muted-foreground">
        Deploy advanced custom system prompts locally. Access raw due diligence guides, grant models, and investor brief structures customized for African venture deals.
      </CardDescription>
    </CardContent>
  </Card>
);

const PitchAnalysisCard = () => (
  <Card className="h-full bg-card/50 backdrop-blur-sm border-border/40 hover:border-purple-400/40 transition-all">
    <CardContent className="flex h-full flex-col justify-center p-6">
      <div className="flex items-center gap-3 mb-2">
        <AudioWaveform className="h-5 w-5 text-purple-400" />
        <CardTitle className="text-base font-bold">A3 · Pitch Delivery Coach</CardTitle>
      </div>
      <CardDescription className="text-xs leading-relaxed text-muted-foreground">
        Analyze practice recordings instantly. Get transcripts, automatic filler word filters (objection trackers), delivery confidence scoring, and objection mapping.
      </CardDescription>
    </CardContent>
  </Card>
);

const AdvisorNetworkCard = () => (
  <Card className="h-full bg-card/50 backdrop-blur-sm border-border/40 hover:border-sky-400/40 transition-all">
    <CardContent className="flex flex-col md:flex-row items-start justify-between gap-6 p-6">
      <div className="flex-1 space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-sky-500/10 flex items-center justify-center border border-sky-500/20">
              <Users className="h-4 w-4 text-sky-400" />
            </div>
            <CardTitle className="text-xl font-bold">Exited Founders & Partner-Led Office Hours</CardTitle>
          </div>
          <CardDescription className="max-w-2xl text-xs sm:text-sm leading-relaxed text-muted-foreground">
            Stop guessing your narrative. Book 1-on-1 AMAs with exited African founders who raised over $150M in venture capital. Our elite network reviews your pitch simulator logs, pressure-tests your financial assumptions, and unlocks direct warm intros to GPs at TLcom, Norrsken, and Novastar once you achieve a pitch score of 80+.
          </CardDescription>
        </div>
        
        {/* Visual checkmarks to hook founders */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <div className="flex items-center gap-2 text-xs">
            <CheckCircle2 className="h-4 w-4 text-sky-400 shrink-0" />
            <span className="font-semibold text-foreground/90">Exited Tech Operators</span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <Sparkles className="h-4 w-4 text-sky-400 shrink-0" />
            <span className="font-semibold text-foreground/90">Direct Partner Intros</span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <Wrench className="h-4 w-4 text-sky-400 shrink-0" />
            <span className="font-semibold text-foreground/90">Sanity-Check Models</span>
          </div>
        </div>
      </div>
      
      <div className="flex items-center gap-2 mt-2 md:mt-4 w-full md:w-auto shrink-0 self-center">
        <Button asChild className="w-full md:w-auto bg-sky-500/10 text-sky-400 hover:bg-sky-500/20 border border-sky-500/20 py-5 px-6 rounded-lg active:scale-95 transition-transform" style={{ boxShadow: "0 0 15px rgba(56, 189, 248, 0.1)" }}>
          <Link to="/advisors" className="font-black text-xs">Book Office Hours →</Link>
        </Button>
      </div>
    </CardContent>
  </Card>
);

export default function LandingFeaturesBento() {
  return (
    <div className="w-full max-w-6xl mx-auto">
      <div className="mb-12 text-center space-y-4">
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-[0.2em] border border-border/40 text-muted-foreground bg-secondary/30">
          Platform Features
        </div>
        <h2 className="text-4xl md:text-5xl font-sans font-black tracking-tight">
          Everything you need to close the round
        </h2>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
          AI-powered tools built specifically for African capital markets.
        </p>
      </div>

      <BentoGridShowcase
        integration={<InvestorSimulationCard />}
        trackers={<DeckDoctorCard />}
        statistic={<ToolboxOverviewCard />}
        focus={<DIYKingCard />}
        productivity={<PitchAnalysisCard />}
        shortcuts={<AdvisorNetworkCard />}
      />
    </div>
  );
}
