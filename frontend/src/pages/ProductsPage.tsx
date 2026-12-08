import { Link } from "react-router-dom";
import { ArrowRight, Target, MonitorCheck, Sun, Moon, Building2, UserCheck, Dna, Layers, Presentation } from "@/components/icons";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { cn } from "@/lib/utils";
import { useState, useEffect, useRef } from "react";
import { useScroll, motion, useTransform, AnimatePresence } from "framer-motion";

function useTheme() {
  const [dark, setDark] = useState<boolean>(() => {
    const stored = localStorage.getItem("vp-theme");
    if (stored) return stored === "dark";
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  });
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("vp-theme", dark ? "dark" : "light");
  }, [dark]);
  return { dark, toggle: () => setDark(d => !d) };
}

export default function ProductsPage() {
  const { dark, toggle } = useTheme();
  const journeyRef = useRef<HTMLDivElement>(null);
  
  const journeySteps = [
    { 
       name: "Agent 0", 
       role: "Readiness Coach", 
       icon: Dna, 
       desc: "Start here. 15 minutes to map your founder DNA and baseline readiness. No generic questions, only hard-to-fake scenarios.",
       details: "Twelve questions about how you build and sell. Your answers are quoted back to you as evidence, so you see the founder an investor will see — and where they'll push."
    },
    { 
       name: "Deck Architect", 
       role: "Narrative Hub", 
       icon: Presentation, 
       desc: "The source of truth. Transform your financials into investor-grade story blocks.",
       details: "Our architect doesn't just design; it restructures your models into master-class narrative arcs that defend every dollar."
    },
    { 
       name: "Pitch Analysis", 
       role: "Aesthetic Defense", 
       icon: MonitorCheck, 
       desc: "Millisecond-level voice and pace feedback on your delivery.",
       details: "Real-time energy tracking identifies where your pitch loses momentum, helping you nail the perfect 3-minute delivery."
    },
    { 
       name: "Investor Simulation", 
       role: "Boardroom Prep", 
       icon: Target, 
       desc: "Step into the hot seat. Practice defending your metrics in a live chat sim.",
       details: "Choose between 'Supportive Partner' or 'Aggressive LP' to pressure-test your defense before the real meeting."
    },
    { 
       name: "Advisor Review", 
       role: "Partner Review", 
       icon: UserCheck, 
       desc: "Strategic peer review. Get eyes on your logic from seasoned VCs.",
       details: "Our community of advisors provides a final layer of human-in-the-loop verification on your AI-generated materials."
    },
    { 
       name: "Investor Matching", 
       role: "Market Scraper", 
       icon: Building2, 
       desc: "Matching you with real physical funds currently active in Africa.",
       details: "Stop guessing. We identify the LPs and Partners actively deploying in your sector and geography right now."
    },
  ];
  
  const { scrollYProgress } = useScroll({
    target: journeyRef,
    offset: ["start start", "end end"]
  });

  return (
    <div className="min-h-screen bg-background text-foreground font-sans overflow-x-hidden selection:bg-accent selection:text-black">
      {/* ── Nav ─────────────────────────────────────────────────────────── */}
      <nav className="fixed top-0 left-0 right-0 z-50 h-[80px] flex items-center justify-between px-6 md:px-12 border-b border-border/40 bg-background/60 backdrop-blur-xl">
        <Link to="/" className="hover:opacity-80 transition-opacity">
          <VenturePrepLogo size="md" />
        </Link>
        <div className="flex items-center gap-8 h-full">
          <Link to="/" className="text-sm font-bold text-muted-foreground hover:text-foreground transition-all max-md:hidden uppercase tracking-widest flex items-center h-full">Home</Link>
          <div className="flex items-center gap-3 h-full">
             <button onClick={toggle} className="h-10 w-10 rounded-[8px] flex items-center justify-center border border-border/60 text-muted-foreground hover:text-accent transition-all bg-secondary/30 shrink-0">
                {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
             </button>
             <Link to="/login" className="text-sm font-black px-6 py-3 rounded-[8px] text-black bg-accent hover:opacity-90 shadow-none shadow-gold/30 transition-all active:scale-95 whitespace-nowrap flex items-center justify-center">
                GET STARTED →
             </Link>
          </div>
        </div>
      </nav>

      {/* ── Hero ────────────────────────────────────────────────────────── */}
      <section className="relative pt-44 pb-16 px-6 md:px-12 flex flex-col items-center text-center">
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-[0.2em] border border-accent/40 text-accent bg-accent/5 mb-8">
           <Layers className="h-3 w-3" /> Solutions Ecosystem
        </div>
        <h1 className="font-sans font-black leading-tight tracking-tight mb-4 text-5xl md:text-8xl">
          Progressive <span className="gradient-gold">Intelligence.</span>
        </h1>
        <p className="text-xl md:text-2xl text-muted-foreground max-w-2xl leading-relaxed font-medium">
          Six specialized AI-driven modules designed to coordinate the perfect series A-to-Seed trajectory.
        </p>
      </section>

      {/* ── The Journey Section ─────────────────────────────────────────────── */}
      <section className="px-6 md:px-12 py-32 bg-black text-white relative">
        <div className="max-w-6xl mx-auto">
          <div ref={journeyRef} className="relative mt-24 mb-32 h-[700vh]">
             {/* Central Vertical Line */}
             <div className="absolute left-[30px] md:left-1/2 top-0 bottom-0 w-[2px] bg-white/10 -translate-x-1/2 z-0">
                <motion.div 
                   className="absolute top-0 left-1/2 -translate-x-1/2 w-4 h-4 md:w-6 md:h-6 bg-accent rounded-full shadow-[0_0_20px_rgba(245,197,24,0.5)]"
                   style={{
                     top: useTransform(scrollYProgress, [0, 1], ["0%", "100%"]),
                   }}
                />
             </div>
             
             <div className="space-y-64 relative z-10 py-32">
                {journeySteps.map((step, i) => {
                  const side = i % 2 === 0 ? "left" : "right";
                  return (
                    <motion.div 
                      key={i} 
                      initial={{ opacity: 0.1, filter: 'blur(4px)' }}
                      whileInView={{ opacity: 1, filter: 'blur(0px)' }}
                      viewport={{ margin: "-150px 0px" }}
                      transition={{ duration: 0.8 }}
                      className={cn(
                        "relative flex flex-col md:flex-row items-center gap-16 lg:gap-32 w-full", 
                        side === "right" ? "md:flex-row-reverse" : ""
                      )}
                    >
                      <div className="absolute left-[30px] md:left-1/2 top-[-1.5rem] md:top-1/2 -translate-y-1/2 -translate-x-1/2 z-20 h-14 w-14 md:h-20 md:w-20 rounded-full border-4 border-black bg-zinc-900 border-white/10 flex items-center justify-center font-black">
                         <step.icon className="h-6 w-6 md:h-8 md:w-8 text-accent" />
                      </div>

                      <div className="flex-1 w-full pl-24 md:pl-0 group">
                        <div className={cn(
                            "p-10 lg:p-16 rounded-[4rem] border border-white/5 transition-all duration-700 bg-white/5 backdrop-blur-2xl hover:border-accent/40 relative overflow-hidden cursor-pointer",
                            side === "left" ? "md:text-right" : "md:text-left"
                        )}>
                           <h3 className="text-3xl md:text-5xl font-black mb-2 text-white">{step.name}</h3>
                           <p className="text-[10px] font-black text-accent uppercase tracking-[0.3em] mb-8">{step.role}</p>
                           
                           <div className="relative h-24 sm:h-20 flex items-center">
                              {/* Summary Logic */}
                              <p className="text-white/60 text-lg md:text-xl leading-relaxed absolute inset-0 transition-all duration-500 group-hover:opacity-0 group-hover:translate-y-4 group-hover:blur-sm">
                                 {step.desc}
                              </p>
                              {/* Deep Dive Logic (On Hover) */}
                              <p className="text-accent/90 text-sm md:text-lg italic leading-relaxed absolute inset-0 opacity-0 -translate-y-4 blur-sm group-hover:opacity-100 group-hover:translate-y-0 group-hover:blur-0 transition-all duration-500">
                                 {step.details}
                              </p>
                           </div>

                           <div className="pt-10">
                              <Link to="/login" className="inline-flex items-center gap-3 text-sm font-black uppercase tracking-widest text-white hover:text-accent transition-colors">
                                 Access Module <ArrowRight className="h-4 w-4" />
                              </Link>
                           </div>
                        </div>
                      </div>
                      <div className="hidden md:block flex-1" />
                    </motion.div>
                  )
                })}
             </div>
          </div>
        </div>
      </section>

      {/* ── Footer ───────────────────────────────────────────────────────────── */}
      <footer className="px-6 md:px-12 py-32 text-center bg-background border-t border-border/40">
         <VenturePrepLogo size="md" className="mx-auto mb-12" />
         <p className="text-[10px] font-bold text-muted-foreground/40 uppercase tracking-widest">© {new Date().getFullYear()} VenturePrep Africa. High-conviction intelligence only.</p>
      </footer>
    </div>
  );
}