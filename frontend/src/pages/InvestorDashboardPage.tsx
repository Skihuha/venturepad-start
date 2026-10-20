import { useQuery } from "@tanstack/react-query";
import { Landmark, Clock, CheckCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { apiClient } from "@/lib/api-client";

// Minimal landing spot for verified/pending investor accounts. The real deal-flow
// experience (founder matching, watchlist, intro requests) is a separate,
// deliberately-scoped follow-up — this just gives signup somewhere real to land.
export default function InvestorDashboardPage() {
  const { data: profile, isLoading } = useQuery({
    queryKey: ["investorProfile"],
    queryFn: () => apiClient.get<any>("/investor/profile"),
  });
  const { data: appStatus } = useQuery({
    queryKey: ["investorApplicationStatus"],
    queryFn: () => apiClient.get<any>("/investor/application-status"),
  });

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-fade-in">
      <div>
        <h1 className="font-sans text-2xl lg:text-3xl font-bold flex items-center gap-2">
          <Landmark className="h-6 w-6 text-primary" /> Investor Command Center
        </h1>
        <p className="text-muted-foreground mt-1">
          {profile?.firm_name ? `${profile.firm_name}${profile.title ? ` · ${profile.title}` : ""}` : "Welcome"}
        </p>
      </div>

      {appStatus?.status === "pending" && (
        <Card className="p-5 border-brand-500/30 bg-brand-500/5 flex items-start gap-3">
          <Clock className="h-5 w-5 text-brand-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-sm">Your application is under review</p>
            <p className="text-sm text-muted-foreground mt-1">
              We couldn't auto-match your firm to our investor directory, so an admin is reviewing your application. You'll get an email once it's decided.
            </p>
          </div>
        </Card>
      )}

      {profile?.verified && (
        <Card className="p-5 border-green-500/30 bg-green-500/5 flex items-start gap-3">
          <CheckCircle className="h-5 w-5 text-green-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-sm">Verified investor account</p>
            <p className="text-sm text-muted-foreground mt-1">Your account is verified.</p>
          </div>
        </Card>
      )}

      <Card className="p-8 text-center border-dashed">
        <Landmark className="h-10 w-10 text-muted-foreground/50 mx-auto mb-3" />
        <h3 className="font-semibold text-lg mb-1">Deal flow is coming soon</h3>
        <p className="text-muted-foreground text-sm max-w-md mx-auto">
          Founder matching based on your thesis, a watchlist, and intro requests are on the way.
          Your firm and thesis details are already saved.
        </p>
      </Card>

      {!isLoading && profile && (
        <Card className="p-5 space-y-3">
          <h3 className="font-semibold text-sm">Your Thesis</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide">Sectors</p>
              <p>{profile.target_sectors?.length ? profile.target_sectors.join(", ") : "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide">Stages</p>
              <p>{profile.target_stages?.length ? profile.target_stages.join(", ") : "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide">Geographies</p>
              <p>{profile.target_geographies?.length ? profile.target_geographies.join(", ") : "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide">Check Size</p>
              <p>
                {profile.check_size_min_usd || profile.check_size_max_usd
                  ? `$${(profile.check_size_min_usd ?? 0).toLocaleString()} – $${(profile.check_size_max_usd ?? 0).toLocaleString()}`
                  : "—"}
              </p>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
