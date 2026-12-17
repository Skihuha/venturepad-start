// ── Menu layout previews (Account settings) ──────────────────────────────────
// Small CSS-only mockups of the pill and sidebar menus, so the layout choice in
// settings isn't made blind. Moved here from the retired first-run layout wizard.
import { cn } from "@/lib/utils";

export function PillNavPreview({ active }: { active: boolean }) {
  return (
    <div className={cn(
      "relative h-[72px] rounded-[8px] border overflow-hidden transition-colors",
      active ? "border-accent/40 bg-accent/5" : "border-border bg-muted/30"
    )}>
      {/* mock content lines */}
      <div className="absolute top-2.5 left-2.5 right-2.5 space-y-1">
        <div className="h-1.5 w-3/5 rounded-full bg-foreground/10" />
        <div className="h-1.5 w-2/5 rounded-full bg-foreground/10" />
      </div>
      {/* floating pill bar */}
      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1 px-1.5 py-1 rounded-full bg-foreground/90 shadow-sm">
        <div className="h-2.5 w-2.5 rounded-full bg-accent" />
        <div className="h-2.5 w-2.5 rounded-full bg-background/40" />
        <div className="h-2.5 w-2.5 rounded-full bg-background/40" />
        <div className="h-2.5 w-2.5 rounded-full bg-background/40" />
      </div>
    </div>
  );
}

export function SidebarNavPreview({ active }: { active: boolean }) {
  return (
    <div className={cn(
      "relative h-[72px] rounded-[8px] border overflow-hidden flex transition-colors",
      active ? "border-accent/40 bg-accent/5" : "border-border bg-muted/30"
    )}>
      {/* vertical bar */}
      <div className="w-6 shrink-0 border-r border-border/60 bg-foreground/[0.04] flex flex-col items-center gap-1.5 py-2.5">
        <div className="h-2 w-2 rounded-sm bg-accent" />
        <div className="h-2 w-2 rounded-sm bg-foreground/15" />
        <div className="h-2 w-2 rounded-sm bg-foreground/15" />
      </div>
      {/* mock content lines */}
      <div className="flex-1 p-2.5 space-y-1">
        <div className="h-1.5 w-4/5 rounded-full bg-foreground/10" />
        <div className="h-1.5 w-3/5 rounded-full bg-foreground/10" />
        <div className="h-1.5 w-2/5 rounded-full bg-foreground/10" />
      </div>
    </div>
  );
}

