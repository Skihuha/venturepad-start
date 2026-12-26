// ── PageHeader: the one page title ───────────────────────────────────────────
// Every signed-in page opens the same way: title, one optional line, and the
// page's actions on the right of the same row. Pass `tool` on a founder tool
// (lib/tools.ts) and founders also get what a use costs, the labelled sample
// and Ask MyGee, so no page builds its own intro.
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { AskGButton } from "@/components/g/GGuidePanel";
import { GContextualHelp } from "@/components/g/GContextualHelp";
import CreditCostBadge from "@/components/credits/CreditCostBadge";
import { G_GUIDE } from "@/content/g-copy";
import { TOOLS, type ToolSlug } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";

export function PageHeader({ title, description, actions, tool, className }: {
  /** Defaults to the tool's name. */
  title?: ReactNode;
  /** One line. Defaults to the tool's own; null leaves it out. */
  description?: ReactNode | null;
  actions?: ReactNode;
  tool?: ToolSlug;
  className?: string;
}) {
  const founder = useAuthStore((s) => s.user?.role) === "founder";
  const info = tool ? TOOLS.find((t) => t.slug === tool) : undefined;
  const helped = founder ? info : undefined;
  const guide = helped && G_GUIDE[helped.slug];
  const line = description === undefined ? info?.oneLine : description;
  return (
    <header className={cn("space-y-3", className)} data-testid="page-header">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-[16rem] space-y-1">
          <h1 className="text-2xl font-semibold leading-tight tracking-tight">{title ?? info?.name}</h1>
          {line && <p className="max-w-[70ch] text-sm leading-relaxed text-muted-foreground">{line}</p>}
          {helped && (helped.feature || helped.sample) && (
            <div className="flex flex-wrap items-center gap-x-4 text-xs">
              {helped.feature && <CreditCostBadge feature={helped.feature} />}
              {helped.sample && (
                <Link to={`/tools/${helped.slug}#sample`} className="inline-flex min-h-[40px] items-center font-medium text-primary underline-offset-4 hover:underline sm:min-h-[32px]">
                  See a sample
                </Link>
              )}
            </div>
          )}
        </div>
        {(actions || guide) && (
          <div className="flex flex-wrap items-center gap-2">
            {actions}
            {guide && <AskGButton guide={guide} />}
          </div>
        )}
      </div>
      {helped && <GContextualHelp slug={helped.slug} />}
    </header>
  );
}
