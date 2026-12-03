// /simulation/reports      — every saved investor-meeting debrief
// /simulation/reports/:id  — one debrief, same view as right after the meeting
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Target } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { simRoom, SimError } from "@/lib/sim-room";
import SimulationDebrief from "./simulation/SimulationDebrief";
import SimReportsList from "@/components/simulation/SimReportsList";

function OneReport({ id }: { id: string }) {
  const navigate = useNavigate();
  const { data, isLoading, error } = useQuery({ queryKey: ["simReport", id], queryFn: () => simRoom.report(id), retry: 1, staleTime: Infinity });
  if (isLoading) return <div className="min-h-[50vh] flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (error || !data) {
    const msg = error instanceof SimError && error.code === "legacy"
      ? "This meeting was run on the old simulator, which didn't save a debrief in this format."
      : error instanceof SimError ? error.message : "Couldn't load this report.";
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-4">
        <p className="text-lg font-semibold">Report not available</p>
        <p className="text-sm text-muted-foreground">{msg}</p>
        <Button variant="outline" onClick={() => navigate("/simulation/reports")}>All meeting reports</Button>
      </div>
    );
  }
  return (
    <div>
      <div className="max-w-4xl mx-auto pt-4">
        <Link to="/simulation/reports" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> All meeting reports
        </Link>
      </div>
      <SimulationDebrief report={data} onReset={() => navigate("/simulation")} />
    </div>
  );
}

export default function SimulationReportsPage() {
  const { id } = useParams();
  if (id) return <OneReport id={id} />;
  return (
    <div className="max-w-3xl mx-auto w-full space-y-5 py-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">Investor meeting reports</h1>
          <p className="text-sm text-muted-foreground">Every simulator meeting's debrief: score, the investor's memo, and what to prepare next.</p>
        </div>
        <Button asChild className="gap-2"><Link to="/simulation"><Target className="h-4 w-4" /> New meeting</Link></Button>
      </div>
      <Card className="p-4 sm:p-5"><SimReportsList limit={50} /></Card>
    </div>
  );
}
