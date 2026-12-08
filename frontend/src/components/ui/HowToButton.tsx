/**
 * HowToButton — a small "How to use this agent" button that links to the
 * guide page anchored to the specific agent section.
 * 
 * Usage:
 *   <HowToButton agentId="agent0" />
 *   <HowToButton agentId="deck" />
 *   <HowToButton agentId="simulation" />
 *   <HowToButton agentId="pitch" />
 *   <HowToButton agentId="diy" />
 */
import { useNavigate } from "react-router-dom";
import { BookOpen } from "@/components/icons";
import { cn } from "@/lib/utils";

interface HowToButtonProps {
  agentId: string;
  className?: string;
  size?: "sm" | "md";
}

export function HowToButton({ agentId, className, size = "md" }: HowToButtonProps) {
  const navigate = useNavigate();

  return (
    <button
      onClick={() => navigate(`/guide?agent=${agentId}`)}
      className={cn(
        "inline-flex items-center gap-2 font-bold border border-dashed rounded-[8px] transition-all",
        "border-primary/30 text-primary/70 hover:text-primary hover:border-primary hover:bg-primary/5",
        size === "sm"
          ? "text-[11px] px-3 py-1.5"
          : "text-xs px-4 py-2",
        className
      )}
      title="Open step-by-step guide for this agent"
    >
      <BookOpen className={size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5"} />
      How to use this agent
    </button>
  );
}
