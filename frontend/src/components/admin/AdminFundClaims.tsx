// ── Admin › Investor applications: fund claims and the investor data drive ──
// An investor who claims a fund listing from a different email domain waits here.
// The data drive reads investors' own sites for missing cheque sizes, stages,
// apply pages and public emails (it also runs nightly).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2 } from "@/components/icons";
import { toast } from "sonner";
import { dealflow } from "@/lib/investor-dealflow";
import { investorAgent } from "@/lib/investor-agent";

export function AdminFundClaims() {
  const qc = useQueryClient();
  const { data: claims, isLoading } = useQuery({ queryKey: ["admin-fund-claims"], queryFn: dealflow.claims });
  const decide = useMutation({
    mutationFn: ({ id, ok }: { id: string; ok: boolean }) => dealflow.decideClaim(id, ok),
    onSuccess: (_d, v) => { toast.success(v.ok ? "Claim approved" : "Claim declined"); qc.invalidateQueries({ queryKey: ["admin-fund-claims"] }); },
    onError: (e) => toast.error((e as Error)?.message || "Something went wrong"),
  });
  const drive = useMutation({
    mutationFn: () => investorAgent.dataDrive(20),
    onSuccess: (r) => toast.success(`Read ${r.read} of ${r.queued} investor sites; filled facts for ${r.filled}${r.failed ? `, ${r.failed} failed` : ""}.`),
    onError: (e) => toast.error((e as Error)?.message || "Something went wrong"),
  });

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-medium text-sm">Investor data drive</p>
            <p className="text-xs text-muted-foreground">Reads up to 20 investor sites for missing cheque sizes, stages, apply pages and public emails. Runs nightly too.</p>
          </div>
          <Button size="sm" className="min-h-10" disabled={drive.isPending} onClick={() => drive.mutate()}>
            {drive.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Run now
          </Button>
        </div>
      </Card>
      <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Fund claims waiting</p>
      {isLoading ? <Loader2 className="h-5 w-5 animate-spin text-primary" />
        : !claims?.length ? <p className="text-sm text-muted-foreground">No fund claims waiting. Claims from the fund's own email domain are approved automatically.</p>
        : claims.map((c) => (
          <Card key={c.user_id} className="p-4 space-y-2">
            <p className="text-sm"><span className="font-medium">{c.name || "Unnamed investor"}</span>{c.firm ? ` · ${c.firm}` : ""}{c.email ? ` · ${c.email}` : ""}</p>
            <p className="text-xs text-muted-foreground">
              Claims <span className="font-medium text-foreground">{c.fund?.name ?? "a listing that no longer exists"}</span>
              {c.fund?.website ? ` (${c.fund.website})` : ""}{c.website ? ` · their site: ${c.website}` : ""}
            </p>
            <div className="flex gap-2">
              <Button size="sm" className="min-h-10" disabled={decide.isPending} onClick={() => decide.mutate({ id: c.user_id, ok: true })}>Approve</Button>
              <Button size="sm" variant="outline" className="min-h-10" disabled={decide.isPending} onClick={() => decide.mutate({ id: c.user_id, ok: false })}>Decline</Button>
            </div>
          </Card>
        ))}
    </div>
  );
}
