import { useSearchParams } from "react-router-dom";
import { Mic, Video, AudioWaveform, MessageSquare, Activity, Flame, Scale } from "@/components/icons";
import pitchAnalysisVisual from "@/assets/pitch-analysis-visual.png";
const visualImg = pitchAnalysisVisual;
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { HowToButton } from "@/components/ui/HowToButton";
import VoicePage from "./VoicePage";
import VideoPage from "./VideoPage";

// ── Main Page ───────────────────────────────────────────────────────────────
// Pitch Master is the single hub for voice and video pitch coaching — the
// tabs below embed the real VoicePage/VideoPage components directly rather
// than duplicating their recording/analysis logic, so there's one
// implementation to maintain and the video tab automatically respects
// VideoPage's Coming Soon gate instead of running its own live video capture.
export default function PitchAnalysisPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") === "video" ? "video" : "voice";

  return (
    <div className="max-w-5xl mx-auto w-full space-y-6 animate-fade-in py-2 pb-12">

      {/* ── Agent header ── */}
      <div className="rounded-[8px] border bg-gradient-to-br from-card to-muted/30 flex flex-col md:flex-row overflow-hidden shadow-sm">
        <div className="flex-1 p-4 sm:p-6 space-y-4">
          <div className="flex items-start gap-3 sm:gap-4">
            <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-[8px] bg-brand-500/10 flex items-center justify-center shrink-0">
              <AudioWaveform className="h-5 w-5 sm:h-6 sm:w-6 text-brand-500" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-sans text-xl sm:text-2xl font-black">Pitch Master</h1>
                <span className="text-[10px] sm:text-xs font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-brand-500/10 text-brand-400">Agent 3</span>
                <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest px-2 py-0.5 rounded-full bg-brand-500/10 text-brand-500">Coach</span>
                <HowToButton agentId="pitch" size="sm" />
              </div>
              <p className="text-xs sm:text-sm font-semibold mt-0.5 text-brand-600 dark:text-brand-400">
                Real-time voice & video feedback — pitch to a simulated investor who catches everything
              </p>
            </div>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">
            Record your pitch and get scored on delivery, content coherence, and argument quality. Beyond pacing and filler words — the brutal check layer flags unsupported claims, logic gaps, and missing proof points your investor will catch. Video mode adds eye contact and body language.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            {[
              { icon: Activity, label: "Pacing Score", color: "text-brand-500" },
              { icon: MessageSquare, label: "Filler Words", color: "text-rose-500" },
              { icon: Scale, label: "Argument Quality", color: "text-blue-500" },
              { icon: Flame, label: "Brutal Check", color: "text-rose-500" },
            ].map(item => (
              <div key={item.label} className="flex items-center gap-2 text-sm">
                <item.icon className={cn("h-4 w-4 shrink-0", item.color)} />
                <span className="text-foreground/80">{item.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="hidden md:flex w-[35%] bg-[#F5F5F0] border-l border-border/50 items-center justify-center p-4 relative overflow-hidden group">
          <div className="absolute inset-0 bg-gradient-to-br from-white/20 to-transparent pointer-events-none z-10" />
          <img
            src={visualImg}
            alt="Pitch Analysis Visual"
            className="w-full h-full object-contain filter drop-shadow-none group-hover:scale-105 transition-transform duration-700 mix-blend-multiply"
          />
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(v) => setSearchParams(v === "voice" ? {} : { tab: v }, { replace: true })}
        className="w-full"
      >
        <TabsList className="w-full grid grid-cols-2 mb-2">
          <TabsTrigger value="voice" className="gap-2">
            <Mic className="h-4 w-4" /> Voice Analysis
          </TabsTrigger>
          <TabsTrigger value="video" className="gap-2">
            <Video className="h-4 w-4" /> Video Analysis
          </TabsTrigger>
        </TabsList>
        <TabsContent value="voice">
          <VoicePage embedded />
        </TabsContent>
        <TabsContent value="video">
          <VideoPage />
        </TabsContent>
      </Tabs>
    </div>
  );
}
