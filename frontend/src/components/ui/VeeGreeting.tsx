import React, { useState, useEffect } from "react";
import { X, MessageSquare, MessageCircle, HandWave } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface VeeGreetingProps {
  message: string;
  onClose?: () => void;
  className?: string;
  delay?: number;
}

export function VeeGreeting({ message, onClose, className, delay = 1000 }: VeeGreetingProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), delay);
    return () => clearTimeout(timer);
  }, [delay]);

  if (!visible) return null;

  return (
    <div className={cn(
      "fixed bottom-24 right-6 z-50 animate-in slide-in-from-right-10 fade-in duration-700",
      className
    )}>
      <div className="relative group">
        {/* Speech Bubble */}
        <div className="bg-card border-2 border-primary/20 shadow-none rounded-[8px] p-4 max-w-[280px] relative mb-4">
          <button 
            onClick={() => { setVisible(false); onClose?.(); }}
            className="absolute -top-2 -right-2 h-6 w-6 rounded-full bg-background border shadow-sm flex items-center justify-center hover:bg-muted transition-colors"
          >
            <X className="h-3 w-3" />
          </button>
          
          <div className="flex items-center gap-2 mb-2">
            <MessageCircle className="h-3.5 w-3.5 text-primary" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-primary">Message from Vee</span>
          </div>
          
          <p className="text-sm leading-relaxed text-foreground/90 font-medium italic">
            "{message}"
          </p>
          
          {/* Arrow */}
          <div className="absolute -bottom-2 right-8 w-4 h-4 bg-card border-r-2 border-b-2 border-primary/20 rotate-45" />
        </div>

        {/* Avatar Circle */}
        <div className="flex justify-end pr-4">
          <div className="h-14 w-14 rounded-full bg-primary p-0.5 shadow-none ring-4 ring-primary/10 group-hover:scale-110 transition-transform duration-300 cursor-pointer overflow-hidden">
            <div className="h-full w-full rounded-full bg-background flex items-center justify-center text-2xl">
              <HandWave className="h-7 w-7 text-primary" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
