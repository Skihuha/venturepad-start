import { motion, AnimatePresence } from "framer-motion";
import { MousePointer2, Compass } from "@/components/icons";
import { useEffect, useState } from "react";

interface GhostCursorTourProps {
  active: boolean;
  targetLayout: "sidebar" | "pill";
}

export function GhostCursorTour({ active, targetLayout }: GhostCursorTourProps) {
  const [step, setStep] = useState(0);

  // Animation sequence:
  // 0: Start at center
  // 1: Move to Sidebar area (left)
  // 2: Move to Pill area (bottom)
  // 3: Return to center / Finish

  useEffect(() => {
    if (!active) return;

    const sequence = async () => {
      setStep(1);
      await new Promise(r => setTimeout(r, 2000));
      setStep(2);
      await new Promise(r => setTimeout(r, 2000));
      setStep(3);
    };

    sequence();
  }, [active]);

  if (!active) return null;

  const positions = {
    0: { x: "50vw", y: "50vh", scale: 1, opacity: 0 },
    1: { x: "10vw", y: "50vh", scale: 1.2, opacity: 1 }, // Simulating sidebar check
    2: { x: "50vw", y: "85vh", scale: 1.2, opacity: 1 }, // Simulating pill check
    3: { x: "50vw", y: "50vh", scale: 0.8, opacity: 0 },
  };

  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-[9999] pointer-events-none"
        initial={positions[0]}
        animate={positions[step as keyof typeof positions]}
        transition={{ 
          duration: 1.5, 
          ease: "easeInOut",
          opacity: { duration: 0.5 }
        }}
      >
        <div className="relative">
          {/* Ghost Cursor */}
          <div className="flex flex-col items-center">
            <div className="relative">
               <MousePointer2 className="h-8 w-8 text-white fill-black stroke-2 drop-shadow-[0_0_10px_rgba(245,197,24,0.8)]" />
               <motion.div 
                 className="absolute -top-1 -right-1"
                 animate={{ scale: [1, 1.5, 1], opacity: [0.5, 1, 0.5] }}
                 transition={{ repeat: Infinity, duration: 1.5 }}
               >
                 <Compass className="h-4 w-4 text-accent" />
               </motion.div>
            </div>
            
            {/* Context Label linked to the cursor */}
            <motion.div 
               initial={{ opacity: 0, y: 10 }}
               animate={{ opacity: 1, y: 0 }}
               className="mt-4 px-4 py-2 bg-black/90 backdrop-blur-md rounded-full border border-accent/40 shadow-none text-white text-[10px] font-black uppercase tracking-widest whitespace-nowrap"
            >
               {step === 1 ? "Checking Sidebar System..." : step === 2 ? "Syncing Focus Bar..." : "Ready to Launch"}
            </motion.div>
          </div>

          {/* Trail Effect */}
          <motion.div 
            className="absolute top-4 left-4 h-20 w-20 bg-accent/20 rounded-full blur-3xl -z-10"
            animate={{ scale: [1, 2, 1] }}
            transition={{ repeat: Infinity, duration: 2 }}
          />
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
