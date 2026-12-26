// ── Shared pieces of the public answer pages ─────────────────────────────────
import { Link } from "react-router-dom";
import { ArrowRight, ExternalLink } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LoadError } from "@/components/layout/LoadError";
import { useMatchHref } from "@/lib/match-start";
import { shownDate } from "@/lib/public-pages";

export const Wrap = ({ children, testid }: { children: React.ReactNode; testid: string }) =>
  <div className="max-w-3xl mx-auto w-full py-4 space-y-10" data-testid={testid}>{children}</div>;

/** The question, then the answer in two sentences, then when the facts last changed. */
export function AnswerHead({ title, answer, updated }: { title: string; answer: React.ReactNode; updated?: string }) {
  return (
    <header className="space-y-3">
      <h1 className="text-3xl md:text-4xl font-semibold leading-tight">{title}</h1>
      <p className="text-lg leading-relaxed">{answer}</p>
      {updated && <p className="text-sm text-muted-foreground">Updated <time dateTime={updated}>{shownDate(updated)}</time>. <Link to="/methodology" className="underline inline-flex min-h-10 items-center">How we collect it</Link></p>}
    </header>
  );
}
export const Article = ({ url, children }: { url: string; children: React.ReactNode }) =>
  <a href={url} target="_blank" rel="noopener noreferrer" className="underline inline-flex min-h-10 items-center gap-1">{children}<ExternalLink className="h-3.5 w-3.5 shrink-0" /></a>;

/** One next step: who funds startups like mine. */
export function NextStep({ line, label = "See who funds startups like mine", to }: { line: string; label?: string; to?: string }) {
  const match = useMatchHref();
  return (
    <Card className="p-5 space-y-3">
      <p className="font-semibold">{line}</p>
      <Button asChild className="h-auto min-h-11 whitespace-normal"><Link to={to ?? match}>{label} <ArrowRight className="h-4 w-4 ml-1 shrink-0" /></Link></Button>
    </Card>
  );
}
export function Loading({ error, retry }: { error: unknown; retry: () => void }) {
  return error ? <LoadError what="this page" onRetry={retry} saved={false} /> : <p className="py-10 text-muted-foreground">Loading…</p>;
}
export function Gone() {
  return (
    <Wrap testid="public-gone">
      <h1 className="text-2xl font-semibold">We don't have enough rounds for this page</h1>
      <p className="text-muted-foreground">We only publish a page when there are enough published rounds to be useful.</p>
      <Button asChild className="h-11"><Link to="/investors">See the pages we have</Link></Button>
    </Wrap>
  );
}
