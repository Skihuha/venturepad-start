// ── "Not found" without a dead end ───────────────────────────────────────────
// Says what's missing and offers the closest page that exists, as a button. It used
// to move people on by itself after 3 seconds, too fast to read for many (WCAG 2.2.1).
// Used by the catch-all route and by pages whose record no longer exists.
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Compass } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { setPageTitle } from "@/lib/page-title";

export function RedirectWithError({ title, detail, to, toLabel }: {
  title: string;          // e.g. "Page not found"
  detail?: string;        // e.g. "/dashbord doesn't exist"
  to: string;             // where to go
  toLabel: string;        // e.g. "Dashboard"
}) {
  useEffect(() => setPageTitle(title), [title]);
  return (
    <div className="min-h-[60vh] grid place-items-center px-4">
      <div className="max-w-md w-full rounded-xl border bg-card p-6 text-center shadow-sm">
        <Compass className="h-8 w-8 mx-auto text-muted-foreground" aria-hidden />
        <p className="mt-3 text-xs font-bold tracking-widest text-muted-foreground">ERROR 404</p>
        <h1 className="mt-1 text-xl font-bold">{title}</h1>
        {detail && <p className="mt-1 text-sm text-muted-foreground break-words">{detail}</p>}
        <Button className="mt-5 h-11 px-6" asChild><Link to={to} replace>Go to {toLabel}</Link></Button>
      </div>
    </div>
  );
}
