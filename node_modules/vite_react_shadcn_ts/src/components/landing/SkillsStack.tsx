import { useRef, useState } from "react";
import { useScroll, useMotionValueEvent } from "framer-motion";
import SkillCard, { SkillCardData } from "./SkillCard";
import { Brain, Sparkles, MonitorCheck, Target, UserCheck, Building2 } from "lucide-react";

const CARDS: SkillCardData[] = [
  {
    name: "Agent 0",
    role: "Readiness Coach",
    icon: Brain,
    desc: "Map your founder DNA and baseline readiness in 15 minutes. No generic questions — only hard-to-fake scenarios.",
    details: "Agent 0 uses high-dimensional vector analysis to compare your logic against 400+ successful African seed rounds.",
    gradient: "rgba(18,18,18,0.95) 0%, rgba(30,28,20,0.98) 100%",
  },
  {
    name: "Deck Architect",
    role: "Narrative Hub",
    icon: Sparkles,
    desc: "Transform your financials into investor-grade story blocks that speak the language of professional LPs.",
    details: "Our architect doesn't just design — it restructures your models into master-class narrative arcs that defend every dollar.",
    gradient: "rgba(22,18,8,0.97) 0%, rgba(30,24,10,0.99) 100%",
  },
  {
    name: "Pitch Analysis",
    role: "Aesthetic Defense",
    icon: MonitorCheck,
    desc: "Millisecond-level voice and pace feedback on your delivery from first word to final ask.",
    details: "Real-time energy tracking identifies where your pitch loses momentum, helping you nail the perfect 3-minute delivery.",
    gradient: "rgba(10,18,20,0.97) 0%, rgba(14,24,27,0.99) 100%",
  },
  {
    name: "Investor Simulation",
    role: "Boardroom Prep",
    icon: Target,
    desc: "Step into the hot seat. Practice defending your metrics in a live adversarial chat simulation.",
    details: "Choose between 'Supportive Partner' or 'Aggressive LP' modes to pressure-test your defense before the real meeting.",
    gradient: "rgba(16,10,18,0.97) 0%, rgba(22,14,24,0.99) 100%",
  },
  {
    name: "Advisor Review",
    role: "Partner Review",
    icon: UserCheck,
    desc: "Strategic peer review from seasoned VCs — a final human-in-the-loop verification layer for your materials.",
    details: "Our community of advisors provides real scrutiny on your AI-generated pitch, deck, and financial narratives.",
    gradient: "rgba(8,16,14,0.97) 0%, rgba(12,22,18,0.99) 100%",
  },
  {
    name: "Investor Matching",
    role: "Market Scraper",
    icon: Building2,
    desc: "Stop guessing which funds to approach. We match you with real, physically active capital in Africa.",
    details: "We identify the LPs and Partners actively deploying in your sector and geography right now — no cold outreach.",
    gradient: "rgba(16,14,8,0.97) 0%, rgba(22,20,10,0.99) 100%",
  },
];

// Total height = CARDS.length * vh-per-card, clamped reasonably
const VH_PER_CARD = 100; // 1 screen-height per card

export default function SkillsStack() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"],
  });

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    // Map 0..1 to 0..CARDS.length-1
    const raw = latest * CARDS.length;
    const idx = Math.min(Math.floor(raw), CARDS.length - 1);
    setActiveIndex(idx);
  });

  const totalVh = CARDS.length * VH_PER_CARD;

  return (
    <div
      ref={containerRef}
      style={{ height: `${totalVh}vh` }}
      className="relative"
    >
      {/* Sticky viewport: this is what the user *sees* */}
      <div
        className="sticky top-0 flex items-center justify-center overflow-hidden"
        style={{ height: "100dvh" }}
      >
        {/* Perspective wrapper */}
        <div
          className="relative w-full max-w-2xl mx-auto px-6"
          style={{ perspective: 1200, perspectiveOrigin: "50% 40%" }}
        >
          {/* Card stack — all cards absolutely stacked */}
          <div
            className="relative"
            style={{
              height: "clamp(340px, 55vh, 460px)",
              transformStyle: "preserve-3d",
            }}
          >
            {CARDS.map((card, i) => {
              const segStart = i / CARDS.length;
              const segEnd = (i + 1) / CARDS.length;
              const raw = scrollYProgress.get() * CARDS.length;
              const segmentProgress = Math.max(0, Math.min(1, (raw - i)));

              let state: "active" | "behind" | "exited";
              if (i === activeIndex)      state = "active";
              else if (i < activeIndex)   state = "exited";
              else                        state = "behind";

              return (
                <SkillCard
                  key={card.name}
                  card={card}
                  index={i}
                  total={CARDS.length}
                  state={state}
                  segmentProgress={segmentProgress}
                />
              );
            })}
          </div>

          {/* Progress label below card */}
          <div className="mt-8 flex items-center justify-center gap-4">
            <span className="text-[10px] font-black uppercase tracking-[0.3em] text-white/30">
              {CARDS[activeIndex].name}
            </span>
            <div className="flex-1 max-w-[120px] h-[2px] bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-accent transition-all duration-300"
                style={{ width: `${((activeIndex + 1) / CARDS.length) * 100}%` }}
              />
            </div>
            <span className="text-[10px] font-black uppercase tracking-[0.3em] text-white/30">
              {activeIndex + 1}/{CARDS.length}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
