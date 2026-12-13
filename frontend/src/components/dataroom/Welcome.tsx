// ── Data room welcome cover and folders ──────────────────────────────────────
// The first thing an investor sees is a short welcome, not a wall of files: who
// the company is, what it's raising, what's inside. Inside, every folder starts
// closed; "Start here" holds the deck, and each folder opens on tap.
import { useState } from "react";
import {
  BarChart2, ChevronDown, Check, FolderOpen, Globe, Package, Presentation, Scale, TrendingUp, Users,
} from "@/components/icons";
import { cn } from "@/lib/utils";
import type { Cover, Room, RoomFile } from "@/lib/dataroom";

// ── Folder looks ──────────────────────────────────────────────────────────────
const FOLDER_ICONS: Array<[RegExp, typeof FolderOpen]> = [
  [/pitch|overview|deck|one[- ]?pager|summary/i, Presentation],
  [/traction|customer|metric|kpi|growth/i, TrendingUp],
  [/financ|model|revenue|money|budget/i, BarChart2],
  [/team|founder|people|hiring/i, Users],
  [/product|tech|demo/i, Package],
  [/market|competit|industry/i, Globe],
  [/legal|company|corporate|incorporation|cap ?table|contract/i, Scale],
];
export function folderIcon(name: string) {
  return FOLDER_ICONS.find(([re]) => re.test(name))?.[1] ?? FolderOpen;
}
export const isPitchFolder = (name: string) => /pitch|overview|deck|one[- ]?pager|summary/i.test(name);
export const isTractionFolder = (name: string) => /traction|customer|metric|kpi|growth/i.test(name);

/** "Raising USD 500k · SAFE · Cap $5M · Closes 31 Mar" from the founder's round card. */
export function roundBits(round: Room["round"]): string[] {
  if (!round) return [];
  const bits: string[] = [];
  if (round.amount) {
    const cur = round.currency?.trim();
    const amt = round.amount.trim();
    bits.push(`Raising ${cur && !/^[^\d\s]/.test(amt) && !amt.toUpperCase().includes(cur.toUpperCase()) ? `${cur} ${amt}` : amt}`);
  }
  if (round.instrument) bits.push(round.instrument);
  if (round.valuation) bits.push(`Valuation ${round.valuation}`);
  if (round.committed) bits.push(`${round.committed} committed`);
  if (round.close_date) bits.push(`Closes ${round.close_date}`);
  return bits;
}

/** Brand colour as a soft tint (falls back to the app's primary). */
export const tint = (accent: string | null, alpha = "1f") => (accent ? `${accent}${alpha}` : undefined);

/** Icon tile in the brand colour that stays readable on light and dark screens, whatever the colour. */
export const tileStyle = (accent: string | null): React.CSSProperties | undefined =>
  accent ? { background: `${accent}33`, boxShadow: `inset 0 0 0 1px ${accent}66` } : undefined;

// ── The cover ────────────────────────────────────────────────────────────────
export function CoverHero({ cover, name, title, logoUrl, accent, investorName }: {
  cover: Cover; name: string; title: string; logoUrl: string | null; accent: string | null; investorName?: string | null;
}) {
  const bits = roundBits(cover.round);
  const initial = (name || title || "?").trim().charAt(0).toUpperCase();
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        {logoUrl ? (
          <img src={logoUrl} alt="" className="h-14 w-14 rounded-2xl object-contain bg-white p-1.5 border border-border/60 shrink-0" />
        ) : (
          <div className="h-14 w-14 rounded-2xl flex items-center justify-center text-2xl font-black shrink-0 text-white"
            style={{ background: accent ?? "hsl(var(--primary))" }} aria-hidden>{initial}</div>
        )}
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Data room</p>
          <h1 className="text-2xl sm:text-3xl font-black leading-tight break-words">{name || title}</h1>
          {name && title && title.toLowerCase() !== name.toLowerCase() && <p className="text-sm text-muted-foreground truncate">{title}</p>}
        </div>
      </div>

      {cover.video && <WelcomeVideo video={cover.video} />}

      <div className="space-y-2">
        {investorName && <p className="text-sm font-semibold">Hi {investorName.split(" ")[0]},</p>}
        <p className="text-base leading-relaxed whitespace-pre-line">{cover.welcome}</p>
        {cover.description && <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">{cover.description}</p>}
      </div>

      {bits.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {bits.map((b, i) => (
            <span key={b} className={cn("text-sm rounded-full px-3 py-1.5 border", i === 0 ? "font-bold" : "text-muted-foreground")}
              style={i === 0 && accent ? { borderColor: accent, background: tint(accent, "14") } : undefined}>{b}</span>
          ))}
        </div>
      )}

      {cover.folders.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">What's inside</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {cover.folders.map((f) => {
              const Icon = folderIcon(f.name);
              return (
                <div key={f.name} className="flex items-center gap-3 rounded-xl border border-border/60 px-3 py-2.5 min-h-[48px]">
                  <span className={cn("h-8 w-8 rounded-lg flex items-center justify-center shrink-0", accent ? "text-foreground/80" : "bg-primary/10 text-primary")}
                    style={tileStyle(accent)}><Icon className="h-4 w-4" /></span>
                  <span className="text-sm font-medium truncate flex-1">{f.name}</span>
                  <span className="text-xs text-muted-foreground">{f.count}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function WelcomeVideo({ video }: { video: NonNullable<Cover["video"]> }) {
  if (video.embed_url) {
    return (
      <div className="aspect-video w-full overflow-hidden rounded-2xl border border-border/60 bg-black">
        <iframe src={video.embed_url} title="A word from the founder" className="h-full w-full" loading="lazy"
          allow="encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      </div>
    );
  }
  if (!video.url) return null;
  return (
    <video src={video.url} controls playsInline preload="metadata" className="w-full rounded-2xl border border-border/60 bg-black aspect-video">
      {video.type && <source src={video.url} type={video.type} />}
    </video>
  );
}

// ── Folders that open on tap ─────────────────────────────────────────────────
export function FolderRow({ name, files, accent, open, onToggle, newCount, extra, children }: {
  name: string; files: RoomFile[]; accent: string | null; open: boolean; onToggle: () => void;
  newCount: number; extra?: number; children: React.ReactNode;
}) {
  const [touched, setTouched] = useState(open);
  const Icon = folderIcon(name);
  const count = files.length + (extra ?? 0);
  const peek = files.slice(0, 3).map((f) => f.display_name || f.filename).join(" · ");
  const id = `folder-${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
  return (
    <div className={cn("rounded-2xl border bg-card transition-colors", open ? "border-border shadow-sm" : "border-border/60")}>
      <button type="button" aria-expanded={open} aria-controls={id}
        onClick={() => { setTouched(true); onToggle(); }}
        className="w-full flex items-center gap-3 px-4 py-3 min-h-[64px] text-left rounded-2xl hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
        <span className={cn("h-10 w-10 rounded-xl flex items-center justify-center shrink-0", accent ? "text-foreground/80" : "bg-primary/10 text-primary")}
          style={tileStyle(accent)}><Icon className="h-5 w-5" /></span>
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-2">
            <span className="font-semibold truncate">{name}</span>
            {newCount > 0 && <span className="text-xs font-semibold rounded-full px-2 py-0.5 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">{newCount} new</span>}
          </span>
          {!open && peek && <span className="block text-xs text-muted-foreground truncate mt-0.5">{peek}</span>}
        </span>
        <span className="text-xs text-muted-foreground shrink-0">{count}<span className="hidden sm:inline"> {count === 1 ? "item" : "items"}</span></span>
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground shrink-0 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      <div id={id} className={cn("grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="overflow-hidden">
          {(open || touched) && <div className="px-3 pb-3 pt-1 space-y-2">{children}</div>}
        </div>
      </div>
    </div>
  );
}

/** Tick on files this investor already opened; "Updated" when a new version arrived since. */
export function SeenMark({ status, isNew }: { status: "opened" | "updated" | null; isNew: boolean }) {
  if (isNew) return <span className="text-xs font-semibold rounded-full px-2 py-0.5 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">New</span>;
  if (status === "updated") return <span className="text-xs font-semibold rounded-full px-2 py-0.5 bg-sky-500/15 text-sky-600 dark:text-sky-400 shrink-0">Updated</span>;
  if (status === "opened") {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground shrink-0" title="You've opened this">
        <Check className="h-3.5 w-3.5 text-emerald-500" /> Opened
      </span>
    );
  }
  return null;
}

