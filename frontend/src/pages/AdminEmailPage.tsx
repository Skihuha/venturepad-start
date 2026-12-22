// ── Admin: email health ──────────────────────────────────────────────────────
// Is email set up (Resend key, sender, verified domain)? A test send to yourself,
// the welcome catch-up for accounts that never got one, and the log of every email
// with its error. Data: send-email (status/test/missed/catch_up), admin_email_log().
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, XCircle } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { emailLog, emailStatus, emailTest, welcomeCatchUp, welcomeMissed, type EmailLogRow } from "@/lib/email";

const PAGE = 20;

function Check({ ok, label, detail }: { ok: boolean; label: string; detail?: string | null }) {
  return (
    <li className="flex items-start gap-3 py-2">
      {ok ? <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" /> : <XCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />}
      <span className="text-sm"><b>{label}</b>{detail ? <span className="block text-muted-foreground break-words">{detail}</span> : null}</span>
    </li>
  );
}

export default function AdminEmailPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ["email-status"], queryFn: emailStatus, retry: false });
  const missed = useQuery({ queryKey: ["email-missed"], queryFn: welcomeMissed, retry: false });
  const log = useQuery({ queryKey: ["email-log"], queryFn: () => emailLog(300), retry: false });
  const [busy, setBusy] = useState<"test" | "catch" | null>(null);
  const [filter, setFilter] = useState<"all" | "failed">("all");
  const [page, setPage] = useState(0);

  const rows = useMemo(() => (log.data ?? []).filter((r) => filter === "all" || r.status === "failed"), [log.data, filter]);
  const counts = useMemo(() => {
    const since = Date.now() - 7 * 86_400_000;
    const week = (log.data ?? []).filter((r) => Date.parse(r.created_at) >= since);
    return { sent: week.filter((r) => r.status === "sent").length, failed: week.filter((r) => r.status === "failed").length };
  }, [log.data]);
  const lastError = (log.data ?? []).find((r) => r.status === "failed")?.error ?? null;

  const test = async () => {
    setBusy("test");
    try {
      const r = await emailTest();
      toast(r.status === "sent" ? { title: `Test sent to ${r.to}`, description: `From ${r.from}. Check your inbox and spam folder.` } : { title: "Test failed", description: r.reason, variant: "destructive" });
    } catch (e) { toast({ title: "Test failed", description: (e as Error).message, variant: "destructive" }); }
    finally { setBusy(null); qc.invalidateQueries({ queryKey: ["email-log"] }); }
  };
  const catchUp = async () => {
    setBusy("catch");
    try {
      const r = await welcomeCatchUp();
      toast({ title: `Welcome emails: ${r.sent} sent, ${r.failed} failed`, description: r.errors[0] ?? (r.left ? `${r.left} still to go (40 a day, to stay inside Resend's free plan).` : "Everyone has one now."), variant: r.failed && !r.sent ? "destructive" : undefined });
    } catch (e) { toast({ title: "Couldn't send", description: (e as Error).message, variant: "destructive" }); }
    finally { setBusy(null); qc.invalidateQueries(); }
  };

  const s = status.data;
  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-5" data-testid="admin-email">
      <div>
        <h1 className="text-2xl font-black tracking-tight">Email</h1>
        <p className="text-sm text-muted-foreground">Whether email can go out, and every email the app sent or tried to send.</p>
      </div>

      <Card className="p-4 sm:p-6">
        <h2 className="font-bold mb-1">Set-up</h2>
        {status.isLoading && <Loader2 className="h-5 w-5 animate-spin" />}
        {status.error && <p className="text-sm text-destructive">{(status.error as Error).message}</p>}
        {s && (
          <ul className="divide-y">
            <Check ok={s.resend_key} label="Resend API key" detail={s.resend_key ? "Set" : "RESEND_API_KEY is missing in Supabase → Edge Functions → Secrets. Nothing can be sent."} />
            <Check ok={!s.using_sandbox} label="Sender address"
              detail={s.using_sandbox ? `EMAIL_FROM isn't set, so emails go from ${s.sandbox_from}, which Resend only delivers to the Resend account owner. Set EMAIL_FROM (e.g. hello@yourdomain) in Supabase secrets.` : `${s.from_name} <${s.email_from}>`} />
            <Check ok={s.using_sandbox ? false : s.from_domain_verified} label="Sender domain verified in Resend"
              detail={s.domains_error ? `Couldn't read domains: ${s.domains_error}` : s.domains.length ? s.domains.map((d) => `${d.name}: ${d.status}`).join(" · ") : "No domains added in Resend yet. Add your domain in Resend → Domains and the DNS records it gives you."} />
            <Check ok={!!s.site_url} label="Links point to" detail={s.site_url} />
          </ul>
        )}
        <div className="flex flex-wrap gap-2 mt-3">
          <Button className="min-h-[44px]" disabled={busy !== null} onClick={test}>{busy === "test" && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Send me a test email</Button>
          <Button variant="outline" className="min-h-[44px]" onClick={() => qc.invalidateQueries()}>Check again</Button>
        </div>
      </Card>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Card className="p-4"><div className="text-2xl font-black">{counts.sent}</div><div className="text-xs text-muted-foreground">sent, last 7 days</div></Card>
        <Card className="p-4"><div className={cn("text-2xl font-black", counts.failed && "text-red-600")}>{counts.failed}</div><div className="text-xs text-muted-foreground">failed, last 7 days</div></Card>
        <Card className="p-4 col-span-2 sm:col-span-1"><div className="text-2xl font-black">{missed.data ? `${missed.data.missed}${missed.data.capped ? "+" : ""}` : "—"}</div><div className="text-xs text-muted-foreground">accounts with no welcome email</div></Card>
      </div>
      {lastError && <p className="text-sm text-destructive bg-red-50 dark:bg-red-950/30 rounded-md p-3 break-words"><b>Last error:</b> {lastError}</p>}

      {!!missed.data?.missed && (
        <Card className="p-4 sm:p-6 space-y-2">
          <h2 className="font-bold">Welcome emails nobody got</h2>
          <p className="text-sm text-muted-foreground">New sign-ups get theirs automatically within 10 minutes. These {missed.data.missed} accounts signed up before that, or their email failed. Send it to up to 40 at a time (Resend's free plan allows 100 emails a day). Send a test first to check it arrives.</p>
          <Button variant="outline" className="min-h-[44px]" disabled={busy !== null} onClick={catchUp}>{busy === "catch" && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Send the welcome email to them</Button>
        </Card>
      )}

      <Card className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h2 className="font-bold">Log</h2>
          <div className="flex gap-1">
            {(["all", "failed"] as const).map((f) => (
              <Button key={f} size="sm" variant={filter === f ? "default" : "ghost"} className="min-h-[40px]" onClick={() => { setFilter(f); setPage(0); }}>{f === "all" ? "All" : "Failed"}</Button>
            ))}
          </div>
        </div>
        {log.isLoading && <Loader2 className="h-5 w-5 animate-spin" />}
        {log.error && <p className="text-sm text-destructive">{(log.error as Error).message}</p>}
        {log.data && !rows.length && <p className="text-sm text-muted-foreground">Nothing yet.</p>}
        <ul className="divide-y">
          {rows.slice(page * PAGE, page * PAGE + PAGE).map((r: EmailLogRow, i) => (
            <li key={`${r.created_at}-${i}`} className="py-2 text-sm">
              <div className="flex flex-wrap items-center gap-x-2">
                <span className={cn("font-bold", r.status === "failed" ? "text-red-600" : r.status === "sent" ? "text-emerald-700" : "text-muted-foreground")}>{r.status}</span>
                <span className="font-medium">{r.template}</span>
                <span className="text-muted-foreground break-all">{r.recipient}</span>
                <span className="text-xs text-muted-foreground ml-auto">{new Date(r.created_at).toLocaleString()}</span>
              </div>
              {r.subject && <div className="text-muted-foreground truncate">{r.subject}</div>}
              {r.error && <div className="text-destructive break-words">{r.error}</div>}
            </li>
          ))}
        </ul>
        {rows.length > PAGE && (
          <div className="flex justify-between mt-3">
            <Button variant="outline" size="sm" className="min-h-[40px]" disabled={page === 0} onClick={() => setPage(page - 1)}>Newer</Button>
            <span className="text-xs text-muted-foreground self-center">{page * PAGE + 1}–{Math.min(rows.length, page * PAGE + PAGE)} of {rows.length}</span>
            <Button variant="outline" size="sm" className="min-h-[40px]" disabled={(page + 1) * PAGE >= rows.length} onClick={() => setPage(page + 1)}>Older</Button>
          </div>
        )}
      </Card>
    </div>
  );
}
