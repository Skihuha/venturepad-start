// ── Shared bits for the founder's vault screens ──────────────────────────────
import { BarChart2, Building2, FileSpreadsheet, FileText, Film, FolderOpen, Globe, Image as ImageIcon, Link2, Presentation, ShieldCheck, TrendingUp, Users, AlertCircle, Loader2, CheckCircle2, Package } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { isStale, type VaultDoc } from "@/lib/vault-api";
import type { Heat } from "@/lib/dataroom-metrics";

export const SECTIONS = [
  { key: "overview",   label: "Company Overview", icon: Building2 },
  { key: "financials", label: "Financials",       icon: BarChart2 },
  { key: "legal",      label: "Legal",            icon: ShieldCheck },
  { key: "team",       label: "Team",             icon: Users },
  { key: "product",    label: "Product",          icon: Package },
  { key: "market",     label: "Market",           icon: Globe },
  { key: "traction",   label: "Traction",         icon: TrendingUp },
  { key: "other",      label: "Other",            icon: FolderOpen },
] as const;

export const docTitle = (d: Pick<VaultDoc, "display_name" | "filename">) => d.display_name || d.filename;

export function DocIcon({ doc, className = "h-5 w-5" }: { doc: Pick<VaultDoc, "kind" | "file_type">; className?: string }) {
  switch (doc.kind) {
    case "link": return <Link2 className={cn(className, "text-sky-400")} />;
    case "sheet": return <FileSpreadsheet className={cn(className, "text-green-400")} />;
    case "slides": return <Presentation className={cn(className, "text-orange-400")} />;
    case "video": return <Film className={cn(className, "text-blue-400")} />;
    case "image": return <ImageIcon className={cn(className, "text-amber-400")} />;
    case "pdf": return <FileText className={cn(className, "text-red-400")} />;
    default: return <FileText className={cn(className, "text-muted-foreground")} />;
  }
}

export function fmtBytes(b: number) {
  if (!b) return "";
  if (b < 1048576) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1048576).toFixed(1)} MB`;
}

export function fmtDate(iso?: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function timeAgo(iso?: string | null) {
  if (!iso) return "never";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return fmtDate(iso);
}

export function docMeta(d: VaultDoc) {
  const bits: string[] = [];
  if (d.kind === "link") { try { bits.push(new URL(d.external_url || "").hostname.replace(/^www\./, "")); } catch { bits.push("Link"); } }
  else if (d.page_count && d.render_status === "ready" && d.kind !== "sheet") bits.push(`${d.page_count} pages`);
  else if (d.kind === "sheet" && d.sheet_meta) bits.push(`${d.sheet_meta.length} sheet${d.sheet_meta.length === 1 ? "" : "s"}`);
  if (d.file_size) bits.push(fmtBytes(d.file_size));
  if (d.version > 1) bits.push(`v${d.version}`);
  bits.push(fmtDate(d.updated_at || d.created_at));
  return bits.join(" · ");
}

/** How investors will see this document, in founder language. */
export function RenderBadge({ doc }: { doc: VaultDoc }) {
  if (doc.kind === "link") return null;
  if (doc.render_status === "processing" && isStale(doc)) {
    return <Badge variant="outline" className="text-[10px] gap-1 border-red-500/40 text-red-400" title="Preparing stopped before it finished (the page was closed or the phone locked). Use Prepare again.">
      <AlertCircle className="h-2.5 w-2.5" /> Preparing stopped
    </Badge>;
  }
  if (doc.render_status === "processing") return <Badge variant="outline" className="text-[10px] gap-1"><Loader2 className="h-2.5 w-2.5 animate-spin" /> Preparing</Badge>;
  if (doc.render_status === "failed") return <Badge variant="outline" className="text-[10px] gap-1 border-red-500/40 text-red-400"><AlertCircle className="h-2.5 w-2.5" /> Couldn't prepare</Badge>;
  if (doc.render_status === "unsupported" && (doc.kind === "slides" || doc.kind === "doc")) {
    return <Badge variant="outline" className="text-[10px] gap-1 border-amber-500/40 text-amber-500" title="Export to PDF so investors can read it in the browser and you get page analytics.">
      <AlertCircle className="h-2.5 w-2.5" /> Download only: upload as PDF
    </Badge>;
  }
  if (doc.render_status === "ready" && (doc.low_text_pages ?? 0) > 0 && doc.ocr_status !== "done") {
    return <Badge variant="outline" className="text-[10px] gap-1 border-amber-500/40 text-amber-500"
      title="These pages are images (scanned). Investors can't search them and AI can't read them until the text is read.">
      <AlertCircle className="h-2.5 w-2.5" /> {doc.low_text_pages} page{doc.low_text_pages === 1 ? "" : "s"} without text
    </Badge>;
  }
  if (doc.render_status === "ready" && (doc.kind === "pdf" || doc.kind === "sheet" || ((doc.kind === "slides" || doc.kind === "doc") && doc.page_count > 0))) {
    return <Badge variant="outline" className="text-[10px] gap-1 border-emerald-500/40 text-emerald-500"><CheckCircle2 className="h-2.5 w-2.5" /> Ready to share</Badge>;
  }
  return null;
}

export const HEAT_STYLES: Record<Heat["label"], string> = {
  Hot: "border-red-500/40 text-red-500 bg-red-500/5",
  Warm: "border-orange-500/40 text-orange-500 bg-orange-500/5",
  Cool: "border-sky-500/40 text-sky-500 bg-sky-500/5",
  Cold: "border-slate-500/40 text-slate-400",
  "Not opened": "border-border text-muted-foreground",
};

export function HeatBadge({ heat }: { heat: Heat }) {
  return (
    <Badge variant="outline" className={cn("text-[10px] font-semibold", HEAT_STYLES[heat.label])} title={heat.reasons.join(" · ") || undefined}>
      {heat.label}{heat.score ? ` · ${heat.score}` : ""}
    </Badge>
  );
}

export function ToggleRow({ label, hint, checked, onChange, disabled }: {
  label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean;
}) {
  return (
    <label className={cn("flex items-start justify-between gap-3 py-2 cursor-pointer", disabled && "opacity-50 cursor-not-allowed")}>
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-[11px] text-muted-foreground leading-snug">{hint}</span>}
      </span>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} className="mt-0.5 shrink-0" />
    </label>
  );
}

export function EmptyState({ icon: Icon, title, body, children }: {
  icon: typeof FolderOpen; title: string; body?: string; children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center border-2 border-dashed border-border/50 rounded-xl">
      <Icon className="h-10 w-10 text-muted-foreground/40 mb-3" />
      <p className="font-medium">{title}</p>
      {body && <p className="text-xs text-muted-foreground mt-1 max-w-sm">{body}</p>}
      {children && <div className="mt-4 flex flex-wrap gap-2 justify-center">{children}</div>}
    </div>
  );
}

export const errMsg = (e: unknown, fallback = "Something went wrong. Please try again.") =>
  e instanceof Error && e.message ? e.message : fallback;
