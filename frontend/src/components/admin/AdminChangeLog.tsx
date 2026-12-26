// ── Admin › Audit: who changed what ─────────────────────────────────────────
// Rows come from admin_audit_log, filled by database triggers (audit_change):
// every admin change, and every change to roles, payments, passes and settings.
// Nobody can edit or delete them.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "@/components/icons";
import { humanDetail } from "@/lib/human-error";

const PAGE = 20;

interface AuditRow {
  id: string; admin_id: string | null; action: string; target: string | null; table_name: string | null;
  details: { changed?: Record<string, unknown> } | null; by_admin: boolean; created_at: string;
}

function show(v: unknown): string {
  if (v === null || v === undefined) return "—";
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 80 ? `${s.slice(0, 80)}…` : s;
}

export function AdminChangeLog() {
  const [page, setPage] = useState(0);
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-change-log", page],
    queryFn: async () => {
      const { data, error } = await supabase.from("admin_audit_log" as never).select("*")
        .order("created_at", { ascending: false }).range(page * PAGE, page * PAGE + PAGE);
      if (error) throw error;
      const rows = (data ?? []) as unknown as AuditRow[];
      const ids = [...new Set(rows.map((r) => r.admin_id).filter(Boolean))] as string[];
      const names: Record<string, string> = {};
      if (ids.length) {
        const { data: ps } = await supabase.from("profiles").select("id, full_name, email").in("id", ids);
        for (const p of ps ?? []) names[p.id] = p.full_name || p.email || p.id.slice(0, 8);
      }
      return { rows: rows.slice(0, PAGE), more: rows.length > PAGE, names };
    },
  });

  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (error) return <p className="text-sm text-destructive py-6">{humanDetail((error as Error).message, 500)}</p>;
  const rows = data?.rows ?? [];
  return (
    <Card className="p-4 sm:p-6 space-y-4" data-testid="admin-change-log">
      <div>
        <h3 className="font-semibold text-lg">Change log</h3>
        <p className="text-sm text-muted-foreground">Every admin change, and every change to roles, payments, packages and settings. Entries can't be edited or deleted.</p>
      </div>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">No changes recorded yet.</p> : (
        <ul className="divide-y text-sm">
          {rows.map((r) => (
            <li key={r.id} className="py-3 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={r.by_admin ? "default" : "secondary"}>{r.by_admin ? "Admin" : "System"}</Badge>
                <span className="font-medium">{r.action}</span>
                <span className="text-muted-foreground">{new Date(r.created_at).toLocaleString()}</span>
              </div>
              <p className="text-muted-foreground break-all">
                {r.admin_id ? (data?.names[r.admin_id] ?? r.admin_id.slice(0, 8)) : "Automatic"} · {r.target ?? ""}
              </p>
              {r.details?.changed && Object.keys(r.details.changed).length > 0 && (
                <ul className="text-xs font-mono space-y-0.5 break-all">
                  {Object.entries(r.details.changed).slice(0, 8).map(([k, v]) => (
                    <li key={k}>{k}: {Array.isArray(v) && r.action.startsWith("update") ? `${show(v[0])} → ${show(v[1])}` : show(v)}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-between">
        <Button variant="outline" className="min-h-[40px]" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Newer</Button>
        <Button variant="outline" className="min-h-[40px]" disabled={!data?.more} onClick={() => setPage((p) => p + 1)}>Older</Button>
      </div>
    </Card>
  );
}
