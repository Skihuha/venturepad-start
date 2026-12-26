// ── A closed row on Home: title, one line of what's inside, opens below ──────
import type { ReactNode } from "react";
import { ChevronDown } from "@/components/icons";
import { cn } from "@/lib/utils";

export function HomeRow({ id, title, note, open, onToggle, children }: { id: string; title: string; note?: ReactNode; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="scroll-mt-20" id={`row-${id}`}>
      <h2>
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={`home-${id}`} data-testid={`home-open-${id}`}
          className="flex min-h-14 w-full items-center gap-3 rounded-md px-2 text-left hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="shrink-0 text-sm font-semibold">{title}</span>
          <span className="min-w-0 flex-1 truncate text-right text-sm text-muted-foreground">{note}</span>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
      </h2>
      <div id={`home-${id}`} hidden={!open} className="px-2 pb-6 pt-1">{open && children}</div>
    </div>
  );
}
