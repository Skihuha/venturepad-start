// ── Portal › People: invites and everyone in the cohort (programme admins) ───
import { useQuery } from "@tanstack/react-query";
import { InviteBox, InviteList, MemberList } from "@/components/cohort/InvitePeople";
import { Empty, Loading, Section } from "@/components/cohort/Parts";
import { LoadError } from "@/components/layout/LoadError";
import { cohortCall, type Overview, type People } from "@/lib/cohort";

export function PeoplePage({ v }: { v: Overview }) {
  const { data: p, error, refetch } = useQuery({ queryKey: ["cohort", "people", v.cohort.id], queryFn: () => cohortCall<People>("people", { cohort_id: v.cohort.id }) });
  if (error) return <LoadError what="the people in this cohort" onRetry={() => void refetch()} />;
  if (!p) return <Loading what="the people in this cohort" />;
  const running = v.cohort.status === "draft" || v.cohort.status === "live";
  return (
    <div className="space-y-7"><h1 className="sr-only">People</h1>
      {p.can_edit && running && <Section id="invite" title="Invite people" aside={<span className="text-sm text-muted-foreground">{v.group.startups} of {v.cohort.max_startups} places used</span>}><InviteBox cohortId={v.cohort.id} /></Section>}
      {p.invites.length > 0 && <Section id="waiting" title={`Waiting to join (${p.invites.length})`}><InviteList invites={p.invites} /></Section>}
      <Section id="members" title={`In the cohort (${p.members.length})`}>{p.members.length ? <MemberList p={p} /> : <Empty>Nobody has joined yet.</Empty>}</Section>
    </div>
  );
}
