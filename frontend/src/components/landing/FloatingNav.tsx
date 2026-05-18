import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface NavItem {
  id: string;
  label: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: "hero",        label: "Start"     },
  { id: "about",       label: "About"     },
  { id: "features",    label: "Features"  },
  { id: "journey",     label: "Journey"   },
  { id: "cta",         label: "Close"     },
];

export default function FloatingNav() {
  const [active, setActive] = useState("hero");
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Show after scrolling past hero
    const onScroll = () => setVisible(window.scrollY > 200);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const observers: IntersectionObserver[] = [];

    NAV_ITEMS.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (!el) return;
      const obs = new IntersectionObserver(
        ([entry]) => { if (entry.isIntersecting) setActive(id); },
        { rootMargin: "-40% 0px -40% 0px", threshold: 0 }
      );
      obs.observe(el);
      observers.push(obs);
    });

    return () => observers.forEach(o => o.disconnect());
  }, []);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.nav
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 20 }}
          transition={{ duration: 0.4, ease: "easeOut" }}
          aria-label="Section navigation"
          className="fixed right-6 top-1/2 -translate-y-1/2 z-[200] flex flex-col items-end gap-3 max-md:hidden"
        >
          {NAV_ITEMS.map(({ id, label }) => {
            const isActive = active === id;
            return (
              <button
                key={id}
                onClick={() => scrollTo(id)}
                aria-label={`Jump to ${label}`}
                className="group flex items-center gap-3 outline-none"
              >
                {/* Label tooltip */}
                <span
                  className={`text-[10px] font-black uppercase tracking-[0.2em] transition-all duration-300 ${
                    isActive ? "text-accent opacity-100" : "text-white/30 opacity-0 group-hover:opacity-100"
                  }`}
                >
                  {label}
                </span>
                {/* Dot */}
                <motion.span
                  animate={{
                    width:  isActive ? 28 : 6,
                    height: isActive ? 6  : 6,
                    backgroundColor: isActive ? "#F5C518" : "rgba(255,255,255,0.25)",
                    boxShadow: isActive ? "0 0 12px rgba(245,197,24,0.6)" : "none",
                  }}
                  transition={{ duration: 0.3, ease: "easeOut" }}
                  className="rounded-full block"
                />
              </button>
            );
          })}
        </motion.nav>
      )}
    </AnimatePresence>
  );
}
