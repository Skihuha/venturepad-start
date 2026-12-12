// ── Live numbers, straight from the database ("—" while unknown) ─────────────
export function LiveBand({ counts }: { counts: { v: string; l: string }[] }) {
  return (
    <section className="px-4 md:px-6 py-8 md:py-10 border-b border-border/40" aria-label="VenturePrep today">
      <dl className="max-w-4xl mx-auto grid grid-cols-3 gap-3 text-center" data-testid="live-counts">
        {counts.map((s) => (
          <div key={s.l} className="min-w-0">
            <dt className="sr-only">{s.l}</dt>
            <dd className="font-display text-3xl sm:text-4xl md:text-5xl font-extrabold [font-variant-numeric:tabular-nums]">{s.v}</dd>
            <dd className="mt-1 text-xs sm:text-sm leading-tight text-muted-foreground">{s.l}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
