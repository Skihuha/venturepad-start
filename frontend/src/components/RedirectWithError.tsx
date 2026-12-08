// ── "Not found" without a dead end ───────────────────────────────────────────
// Shows a small 404 message, then takes the user to the closest page that
// exists (with an error toast saying what happened). Used by the catch-all route
// and by pages whose record no longer exists (e.g. an old profile link).
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Compass } from "@/components/icons";
import { Button } from "@/components/ui/button";

export function RedirectWithError({ title, detail, to, toLabel, seconds = 3 }: {
  title: string;          // e.g. "Page not found"
  detail?: string;        // e.g. "/dashbord doesn't exist"
  to: string;             // where to go
  toLabel: string;        // e.g. "Dashboard"
  seconds?: number;
}) {
  const navigate = useNavigate();
  const [left, setLeft] = useState(seconds);

  useEffect(() => {
    const go = () => {
      toast.error(`404 · ${title}`, { description: `${detail ? detail + " · " : ""}Taken you to ${toLabel}.` });
      navigate(to, { replace: true });
    };
    if (left <= 0) { go(); return; }
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left, navigate, to, toLabel, title, detail]);

  return (
    <div className="min-h-[60vh] grid place-items-center px-4" role="alert">
      <div className="max-w-md w-full rounded-xl border bg-card p-6 text-center shadow-sm">
        <Compass className="h-8 w-8 mx-auto text-muted-foreground" aria-hidden />
        <p className="mt-3 text-xs font-bold tracking-widest text-muted-foreground">ERROR 404</p>
        <h1 className="mt-1 text-xl font-bold">{title}</h1>
        {detail && <p className="mt-1 text-sm text-muted-foreground break-words">{detail}</p>}
        <p className="mt-4 text-sm">Taking you to <span className="font-semibold">{toLabel}</span> in {Math.max(left, 0)}s…</p>
        <Button className="mt-4" size="sm" onClick={() => setLeft(0)}>Go now</Button>
      </div>
    </div>
  );
}
