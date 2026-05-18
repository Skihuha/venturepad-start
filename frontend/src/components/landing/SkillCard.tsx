import { ElementType } from "react";
import { motion, AnimationControls, TargetAndTransition } from "framer-motion";

export interface SkillCardData {
  name: string;
  role: string;
  icon: ElementType;
  desc: string;
  details: string;
  gradient: string;
}

interface SkillCardProps {
  card: SkillCardData;
  index: number;
  total: number;
  /** 0 = active, negative = behind/waiting, positive = already exited */
  state: "active" | "behind" | "exited";
  /** 0..1 progress within this card's own scroll segment */
  segmentProgress: number;
}

// Pre-compute variants to avoid per-frame recalculation
const VARIANTS: Record<string, TargetAndTransition> = {
  behind:  { rotateX: 8,  rotateY: -4, scale: 0.88, opacity: 0,   z: -120, filter: "blur(4px)" },
  active:  { rotateX: 0,  rotateY: 0,  scale: 1,    opacity: 1,   z: 0,    filter: "blur(0px)" },
  exited:  { rotateX: -8, rotateY: 4,  scale: 0.92, opacity: 0,   z: 120,  filter: "blur(8px)" },
};

export default function SkillCard({ card, index, total, state }: SkillCardProps) {
  const Icon = card.icon;
  // Z-index: active card on top, cards behind get lower indices so active overlaps correctly
  const zIndex = state === "active" ? 30 : state === "behind" ? index : total - index;

  return (
    <motion.div
      animate={VARIANTS[state]}
      initial={VARIANTS["behind"]}
      transition={{
        duration: 0.65,
        ease: [0.25, 0.46, 0.45, 0.94],
        // Each property can have its own timing
        opacity: { duration: 0.45 },
        filter:  { duration: 0.45 },
      }}
      style={{
        position: "absolute",
        inset: 0,
        zIndex,
        transformStyle: "preserve-3d",
        willChange: "transform, opacity",
        transformOrigin: "center center",
      }}
      aria-hidden={state !== "active"}
    >
      <div
        className="w-full h-full rounded-[2.5rem] overflow-hidden border border-white/8"
        style={{
          background: `linear-gradient(135deg, ${card.gradient})`,
          boxShadow: state === "active"
            ? "0 40px 80px rgba(0,0,0,0.5), 0 0 0 1px rgba(245,197,24,0.15), inset 0 1px 0 rgba(255,255,255,0.08)"
            : "0 20px 40px rgba(0,0,0,0.3)",
        }}
      >
        {/* Top bar: step indicator */}
        <div className="flex items-center justify-between px-10 pt-10 pb-0">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-[8px] bg-white/10 backdrop-blur-sm flex items-center justify-center">
              <Icon className="h-6 w-6 text-accent" />
            </div>
            <div>
              <p className="text-[9px] font-black text-accent/80 uppercase tracking-[0.25em]">{card.role}</p>
              <h3 className="text-xl font-black text-white leading-tight">{card.name}</h3>
            </div>
          </div>
          {/* Step counter */}
          <span className="text-[10px] font-black text-white/20 tabular-nums">
            {String(index + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
          </span>
        </div>

        {/* Body */}
        <div className="px-10 pt-8 pb-10 space-y-6">
          <p className="text-white/70 text-lg leading-relaxed">{card.desc}</p>

          {/* Divider */}
          <div className="w-full h-px bg-white/8" />

          {/* Deep insight */}
          <p className="text-accent/70 text-sm italic leading-relaxed">{card.details}</p>

          {/* Bottom row */}
          <div className="flex items-center justify-between pt-2">
            <div className="flex gap-1.5">
              {Array.from({ length: total }).map((_, dot) => (
                <span
                  key={dot}
                  className="block rounded-full transition-all duration-300"
                  style={{
                    width:  dot === index ? 20 : 6,
                    height: 6,
                    background: dot === index ? "#F5C518" : "rgba(255,255,255,0.15)",
                  }}
                />
              ))}
            </div>
            <span className="text-[9px] font-black uppercase tracking-[0.2em] text-white/25">
              ↓ scroll
            </span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
