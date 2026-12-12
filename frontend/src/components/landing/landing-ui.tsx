// Shared bits for the homepage sections.
export const CTA_PRIMARY = "inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-xl font-black text-base text-black bg-accent hover:bg-accent/90 active:scale-[0.98] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
export const CTA_SECONDARY = "inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-xl font-bold text-base border-2 border-border/70 bg-background/60 hover:bg-secondary/60 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function SectionHead({ kicker, title, sub, id }: { kicker: string; title: string; sub?: string; id?: string }) {
  return (
    <div className="space-y-3 mb-8 md:mb-12">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">{kicker}</p>
      <h2 id={id} className="text-3xl md:text-5xl font-extrabold tracking-tight leading-[1.1]">{title}</h2>
      {sub && <p className="text-muted-foreground md:text-lg max-w-2xl">{sub}</p>}
    </div>
  );
}

/** One section rhythm for the whole page (V5): tighter on phones. */
export const SECTION = "scroll-mt-20 px-4 md:px-6 py-12 md:py-20";
/** Alternate strictly: plain, tinted, plain, tinted (V2). */
export const TINTED = "bg-secondary/25 border-y border-border/40";
