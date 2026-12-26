// ── /guides (public) ─────────────────────────────────────────────────────────
import { Link } from "react-router-dom";
import { AnswerHead, NextStep, Wrap } from "@/components/public/blocks";
import { GUIDES } from "@/lib/guides-index";

export default function GuidesPage() {
  return (
    <Wrap testid="guides">
      <AnswerHead title="Fundraising guides for African founders" answer="Straight answers to what founders ask before a raise. The checklists are the ones our own tools use." />
      <ul className="space-y-3">
        {GUIDES.map((g) => <li key={g.slug}><Link to={`/guides/${g.slug}`} className="block rounded-xl border border-border p-4 hover:border-accent/50"><h2 className="font-semibold">{g.title}</h2><p className="text-sm text-muted-foreground mt-1">{g.description}</p></Link></li>)}
      </ul>
      <NextStep line="Ready to find investors?" />
    </Wrap>
  );
}
