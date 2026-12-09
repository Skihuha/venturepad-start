import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { useVisibility } from "@/components/investor/FounderInvestorCards";

// "Let matching investors find me": verified investors whose thesis fits see an
// anonymous card (sector, stage, country, raise, VenturePrep scores) in their deal
// flow and can ask for an intro; nothing identifying is shared unless the founder
// accepts. Opted-in founders are also counted in the investors' Market Signals.
export function InvestorVisibilityCard() {
  const { v, loading, save } = useVisibility();
  return (
    <Card className="p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-medium text-sm">Let matching investors find me</p>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
            Verified investors whose thesis fits you see an anonymous card — sector, stage, country, how much you're raising and your VenturePrep scores.
            They can ask for an intro; your name, company and email are shared only if you accept. Off by default.
          </p>
        </div>
        <Switch
          checked={!!v?.on}
          disabled={loading || save.isPending || !v}
          onCheckedChange={(next) => save.mutate(next, {
            onSuccess: () => toast.success(next ? "Matching investors can now see your anonymous card." : "Investors can no longer see you."),
            onError: (e) => toast.error((e as Error)?.message || "Couldn't save"),
          })}
          aria-label="Let matching investors find me"
          className="shrink-0 mt-1"
        />
      </div>
    </Card>
  );
}
