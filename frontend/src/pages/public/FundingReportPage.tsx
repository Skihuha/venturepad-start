// ── /africa-funding/:period (public): one published monthly or quarterly report ──
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { ReportCard } from "@/components/public/ReportCard";
import { AnswerHead, Gone, Loading, NextStep, Wrap } from "@/components/public/blocks";
import { periodLabel } from "@/components/market-intel/MonthlyReports";
import { loadReports, reportSlug } from "@/lib/public-pages";
import { usd } from "@/lib/market-explorer";
import { reportSeo, useSeo } from "@/lib/seo";

export default function FundingReportPage() {
  const { period = "" } = useParams();
  const q = useQuery({ queryKey: ["public-reports", 36], queryFn: () => loadReports(36), staleTime: 60 * 60_000 });
  const r = q.data?.find((x) => reportSlug(x) === period);
  const label = r ? periodLabel(r.month, r.period) : "";
  useSeo(`/africa-funding/${period}`, r ? reportSeo(label, period, r.body.rounds) : null);
  if (!q.data) return <Loading error={q.error} retry={() => void q.refetch()} />;
  if (!r) return <Gone />;
  return (
    <Wrap testid="funding-report">
      <Link to="/africa-funding" className="text-sm underline inline-flex min-h-10 items-center">All African funding data</Link>
      <AnswerHead title={`African startup funding in ${label}`} updated={r.approved_at?.slice(0, 10)}
        answer={<>VenturePrep counted {r.body.rounds} published startup rounds in Africa in {label}{r.body.sized ? `, worth ${usd(r.body.usd)} across the ${r.body.sized} that gave an amount` : ""}.</>} />
      <ReportCard r={r} />
      <NextStep line="Raising in the next few months? See who is backing startups like yours." />
    </Wrap>
  );
}
