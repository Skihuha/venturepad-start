// ── Investor Home › Your list: saved, pipeline and hidden companies ─────────
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { usd } from "@/lib/market-explorer";
import { companyHref } from "@/lib/profile-links";
import { marksApi, MARK_LABEL, type Mark } from "@/lib/company-marks";
import { useMarks } from "./RowActions";

const TABS: Mark[] = ["pipeline", "saved", "not_fit"];

export function YourList() {
  const { list } = useMarks();
  const [tab, setTab] = useState<Mark>("pipeline");
  const qc = useQueryClient();
  const undo = useMutation({ mutationFn: (slug: string) => marksApi.set(slug, "none"), onSuccess: () => qc.invalidateQueries({ queryKey: ["company-marks"] }) });
  if (!list?.length) return null;
  const rows = list.filter((m) => m.mark === tab).slice(0, 20);
  return (
    <section className="space-y-3" aria-labelledby="your-list-h" data-testid="your-list">
      <h2 id="your-list-h" className="text-lg font-semibold">Your list</h2>
      <Card className="p-0 overflow-hidden">
        <div className="flex gap-1 p-2 border-b overflow-x-auto" role="tablist">
          {TABS.map((t) => {
            const n = list.filter((m) => m.mark === t).length;
            return (
              <button key={t} role="tab" aria-selected={tab === t} type="button" onClick={() => setTab(t)}
                className={`min-h-10 shrink-0 rounded-full px-3 text-sm font-medium ${tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                {MARK_LABEL[t]} ({n})
              </button>
            );
          })}
        </div>
        {rows.length ? (
          <ul className="divide-y">
            {rows.map((m) => (
              <li key={m.slug} className="flex items-center justify-between gap-2 px-4 py-2">
                <Link to={companyHref(m.slug)} className="min-h-10 min-w-0 flex flex-col justify-center hover:underline">
                  <span className="font-medium truncate">{m.name}</span>
                  <span className="text-sm text-muted-foreground truncate">
                    {m.last_round ? [m.last_round.stage, usd(m.last_round.amount_usd), m.last_round.date?.slice(0, 7)].filter(Boolean).join(" · ") : m.one_liner ?? "No round in our records"}
                  </span>
                </Link>
                <button type="button" className="min-h-10 shrink-0 px-2 text-sm text-primary hover:underline" disabled={undo.isPending} onClick={() => undo.mutate(m.slug)}>
                  {tab === "not_fit" ? "Show again" : "Remove"}
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="px-4 py-3 text-sm text-muted-foreground">Nothing here yet.</p>}
      </Card>
    </section>
  );
}
