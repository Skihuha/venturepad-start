// ── /guides/:slug (public): the words live in lib/guides.ts ──────────────────
import { Link, Navigate, useParams } from "react-router-dom";
import { AnswerHead, NextStep, Wrap } from "@/components/public/blocks";
import { GUIDES, guideBySlug } from "@/lib/guides";
import { shownDate } from "@/lib/public-pages";

export default function GuidePage() {
  const g = guideBySlug(useParams().slug);
  if (!g) return <Navigate to="/guides" replace />;
  return (
    <Wrap testid="guide">
      <Link to="/guides" className="text-sm underline inline-flex min-h-10 items-center">All guides</Link>
      <AnswerHead title={g.title} answer={g.answer} />
      <p className="text-sm text-muted-foreground">By VenturePrep. Updated <time dateTime={g.updated}>{shownDate(g.updated)}</time>.</p>
      {g.sections.map((s) => {
        const List = s.ordered ? "ol" : "ul";
        return (
          <section key={s.heading} className="space-y-3">
            <h2 className="text-xl font-semibold">{s.heading}</h2>
            {s.text?.map((p) => <p key={p} className="leading-relaxed">{p}</p>)}
            {s.list && <List className={`${s.ordered ? "list-decimal" : "list-disc"} pl-5 space-y-2 leading-relaxed`}>{s.list.map((l) => <li key={l}>{l}</li>)}</List>}
            {s.links && <ul>{s.links.map((l) => <li key={l.to}><Link to={l.to} className="underline inline-flex min-h-10 items-center">{l.label}</Link></li>)}</ul>}
          </section>
        );
      })}
      <NextStep line="Next step" label={g.next.label} to={g.next.to} />
      <nav aria-label="Other guides" className="space-y-2"><h2 className="text-xl font-semibold">Other guides</h2>
        <ul>{GUIDES.filter((x) => x.slug !== g.slug).map((x) => <li key={x.slug}><Link to={`/guides/${x.slug}`} className="underline inline-flex min-h-10 items-center">{x.title}</Link></li>)}</ul></nav>
    </Wrap>
  );
}
