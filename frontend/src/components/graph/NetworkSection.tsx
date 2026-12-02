// ── Network sections for investor and startup profiles ───────────────────────
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { Network, ExternalLink } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIsMobile } from "@/hooks/use-mobile";
import { graphApi, profilePath, INVESTOR_TYPE_SHORT, type GraphNode, type NodeType } from "@/lib/graph";
import { NetworkGraph } from "./NetworkGraph";
import { ConnectionList, TYPE_DOT } from "./ConnectionList";

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const ROLE_LABEL: Record<string, string> = { member: "Member", lead: "Lead", partner: "Partner", founder: "Founder", advisor: "Advisor", scout: "Scout", other: "Affiliated" };

function useNeighborhood(type: NodeType, id?: string) {
  return useQuery({
    queryKey: ["graph-neighborhood", type, id],
    queryFn: () => graphApi.neighborhood(type, id!, 2, 36),
    enabled: !!id,
    staleTime: 10 * 60_000,
  });
}

function GraphBlock({ type, id }: { type: NodeType; id?: string }) {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { data, isLoading, isError } = useNeighborhood(type, id);
  if (isLoading) return <div className="h-[360px] rounded-lg border bg-muted/40 animate-pulse" aria-label="Loading network" />;
  if (isError || !data || data.nodes.length <= 1) return null;
  const open = (n: GraphNode) => navigate(profilePath(n, n.type));
  return (
    <div className="space-y-2">
      <NetworkGraph data={data} height={isMobile ? 340 : 440} onSelect={(n) => (n.key === data.center ? undefined : open(n))} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {plural(data.totals.direct, type === "investor" ? "startup" : "investor")} directly ·{" "}
          {plural(data.totals.second, type === "investor" ? "co-investor" : "related startup")} one step away
          {data.nodes.length - 1 < data.totals.direct + data.totals.second ? " · showing the most connected" : ""}
        </span>
        <Link to={`/market-intelligence/graph?${type === "investor" ? "investor" : "company"}=${id}`} className="font-semibold text-primary hover:underline">
          Open in Graph Explorer →
        </Link>
      </div>
    </div>
  );
}

export function InvestorNetworkSection({ investorId }: { investorId?: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["investor-network", investorId],
    queryFn: () => graphApi.investorNetwork(investorId!),
    enabled: !!investorId,
    staleTime: 10 * 60_000,
  });
  const co = data?.co_investors ?? [];
  const pf = data?.portfolio ?? [];
  const aff = data?.affiliations ?? [];
  return (
    <Card className="p-5 space-y-4" aria-labelledby="network-h">
      <h2 id="network-h" className="font-semibold flex items-center gap-2"><Network className="h-4 w-4" /> Network</h2>
      <GraphBlock type="investor" id={investorId} />
      {isLoading ? <div className="h-24 rounded bg-muted/40 animate-pulse" /> : (
        <Tabs defaultValue="co">
          <TabsList className="w-full sm:w-auto overflow-x-auto justify-start">
            <TabsTrigger value="co">Co-investors ({co.length})</TabsTrigger>
            <TabsTrigger value="pf">Portfolio ({pf.length})</TabsTrigger>
            {aff.length > 0 && <TabsTrigger value="aff">Affiliations ({aff.length})</TabsTrigger>}
          </TabsList>
          <TabsContent value="co" className="mt-3">
            <ConnectionList
              empty="No co-investors on record yet."
              items={co.map((c) => ({
                key: c.id, href: profilePath({ slug: c.slug }, "investor"), name: c.name,
                dot: c.kind === "person" ? TYPE_DOT.angel : TYPE_DOT.investor,
                sub: c.kind === "person" ? "Angel" : INVESTOR_TYPE_SHORT[c.type] ?? "Investor",
                meta: <>{plural(Number(c.shared_companies), "startup")} together{c.shared_rounds ? <><br />{plural(Number(c.shared_rounds), "round")}</> : null}</>,
              }))}
            />
          </TabsContent>
          <TabsContent value="pf" className="mt-3">
            <ConnectionList
              empty="No portfolio on record yet."
              items={pf.map((p) => ({
                key: p.id, href: profilePath({ slug: p.slug, id: p.id }, "company"), name: p.name, dot: TYPE_DOT.company,
                sub: [p.sectors?.slice(0, 2).join(", "), p.countries?.slice(0, 2).join(", ")].filter(Boolean).join(" · ") || undefined,
                meta: <EvidenceChip label={p.label} url={p.source_url} />,
              }))}
            />
          </TabsContent>
          {aff.length > 0 && (
            <TabsContent value="aff" className="mt-3">
              <ConnectionList
                empty="No affiliations on record."
                items={aff.map((a) => ({
                  key: `${a.id}-${a.role}`, href: profilePath({ slug: a.slug }, "investor"), name: a.name,
                  dot: a.direction === "has_member" ? TYPE_DOT.angel : TYPE_DOT.investor,
                  sub: a.direction === "member_of" ? `${ROLE_LABEL[a.role] ?? a.role} at this organisation` : `${ROLE_LABEL[a.role] ?? a.role} of this network`,
                }))}
              />
            </TabsContent>
          )}
        </Tabs>
      )}
    </Card>
  );
}

export function CompanyNetworkSection({ companyId }: { companyId?: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["company-network", companyId],
    queryFn: () => graphApi.companyNetwork(companyId!),
    enabled: !!companyId,
    staleTime: 10 * 60_000,
  });
  const inv = data?.investors ?? [];
  const sim = data?.similar_companies ?? [];
  return (
    <Card className="p-5 space-y-4" aria-labelledby="cnetwork-h">
      <h2 id="cnetwork-h" className="font-semibold flex items-center gap-2"><Network className="h-4 w-4" /> Network</h2>
      <GraphBlock type="company" id={companyId} />
      {isLoading ? <div className="h-24 rounded bg-muted/40 animate-pulse" /> : (
        <Tabs defaultValue="inv">
          <TabsList className="w-full sm:w-auto overflow-x-auto justify-start">
            <TabsTrigger value="inv">Investors ({inv.length})</TabsTrigger>
            <TabsTrigger value="sim">Same investors ({sim.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="inv" className="mt-3">
            <ConnectionList
              empty="No investors on record yet."
              items={inv.map((i) => ({
                key: i.id, href: profilePath({ slug: i.slug }, "investor"), name: i.name,
                dot: i.kind === "person" ? TYPE_DOT.angel : TYPE_DOT.investor,
                sub: i.kind === "person" ? "Angel" : INVESTOR_TYPE_SHORT[i.type] ?? "Investor",
                meta: <EvidenceChip label={i.label} url={i.source_url} />,
              }))}
            />
          </TabsContent>
          <TabsContent value="sim" className="mt-3">
            <p className="text-xs text-muted-foreground mb-2">Startups backed by the same investors, most overlap first.</p>
            <ConnectionList
              empty="No other startups share an investor with this one yet."
              items={sim.map((s) => ({
                key: s.id, href: profilePath({ slug: s.slug, id: s.id }, "company"), name: s.name, dot: TYPE_DOT.company,
                meta: <>{plural(Number(s.shared_investors), "shared investor")}</>,
              }))}
            />
          </TabsContent>
        </Tabs>
      )}
    </Card>
  );
}

function EvidenceChip({ label, url }: { label: string; url: string | null }) {
  const chip = <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium">{label}{url && <ExternalLink className="h-3 w-3" />}</span>;
  // The row itself is a link to the profile; the source opens on its own.
  return url ? (
    <span role="link" tabIndex={0} title="Open source" className="cursor-pointer"
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); window.open(url, "_blank", "noopener,noreferrer"); }}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); window.open(url, "_blank", "noopener,noreferrer"); } }}>
      {chip}
    </span>
  ) : chip;
}
