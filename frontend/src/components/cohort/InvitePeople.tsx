// ── Invites: paste a list, see what each line did, copy a link when email fails ──
// Used in the portal (People) and by VenturePrep admins setting a cohort up.
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cohortCall, type CohortRole, errorText, fmtDay, type Invite, type Member, parseInvites, type People, ROLE_NAME } from "@/lib/cohort";

type Result = { email: string; ok: boolean; why?: string | null; emailed?: boolean; url?: string };
export function CopyLink({ url }: { url: string }) {
  const { toast } = useToast();
  return <Button variant="outline" size="sm" className="h-10 gap-1.5" onClick={() => navigator.clipboard.writeText(url).then(() => toast({ title: "Link copied. It works only for that email address." }), () => window.prompt("Copy this link", url))}><Copy className="h-4 w-4" />Copy link</Button>;
}

export function InviteBox({ cohortId, onlyStaff = false }: { cohortId: string; onlyStaff?: boolean }) {
  const qc = useQueryClient();
  const [role, setRole] = useState<CohortRole>(onlyStaff ? "admin" : "founder");
  const [text, setText] = useState(""), [email, setEmail] = useState(""), [name, setName] = useState("");
  const [out, setOut] = useState<Result[]>([]);
  const rows = role === "founder" ? parseInvites(text) : email.trim() ? [{ email: email.trim(), name: name.trim(), startup: "" }] : [];
  const bad = role === "founder" ? rows.filter((r) => !r.email.includes("@") || !r.startup) : [];
  const send = useMutation({
    mutationFn: () => cohortCall<{ results: Result[] }>("invite", { cohort_id: cohortId, rows: rows.map((r) => ({ ...r, role })) }),
    onSuccess: ({ results }) => { setOut(results); if (results.every((r) => r.ok)) { setText(""); setEmail(""); setName(""); } void qc.invalidateQueries({ queryKey: ["cohort"] }); void qc.invalidateQueries({ queryKey: ["admin-cohorts"] }); },
  });
  return (
    <Card className="space-y-3 p-4" data-testid="cohort-invite">
      <div role="group" aria-label="Who to invite" className="flex flex-wrap gap-2">{((onlyStaff ? ["admin", "mentor"] : ["founder", "mentor", "admin"]) as CohortRole[]).map((r) => <Button key={r} size="sm" className="h-10" variant={role === r ? "default" : "outline"} aria-pressed={role === r} onClick={() => { setRole(r); setOut([]); }}>{r === "founder" ? "Founders" : ROLE_NAME[r]}</Button>)}</div>
      {role === "founder" ? <div><Label htmlFor={`inv-${cohortId}`}>One founder per line: email, startup, name</Label><Textarea id={`inv-${cohortId}`} rows={5} value={text} placeholder={"amina@example.com, PesaFlow, Amina Yusuf"} onChange={(e) => setText(e.target.value)} className="mt-1 text-base md:text-sm" />
        <p className="mt-1 text-xs text-muted-foreground">Paste straight from a spreadsheet. Co-founders: give them the same startup name. {rows.length > 0 && (bad.length ? `${bad.length} of ${rows.length} lines need an email and a startup.` : `${rows.length} ready to invite.`)}</p></div>
        : <div className="grid gap-3 sm:grid-cols-2"><div><Label htmlFor={`inv-e-${cohortId}`}>Email</Label><Input id={`inv-e-${cohortId}`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 h-11" /></div><div><Label htmlFor={`inv-n-${cohortId}`}>Name</Label><Input id={`inv-n-${cohortId}`} value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-11" /></div>
          <p className="text-xs text-muted-foreground sm:col-span-2">{role === "admin" ? "Runs the programme: invites people, plans sessions, sees what founders share, answers them." : "Sees only the startups you assign to them, and only what those founders share."}</p></div>}
      <Button className="h-11" disabled={!rows.length || bad.length > 0 || send.isPending} onClick={() => send.mutate()}>{send.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{rows.length > 1 ? `Send ${rows.length} invites` : "Send the invite"}</Button>
      {send.error && <p role="alert" className="text-sm text-destructive">{errorText(send.error)}</p>}
      {out.length > 0 && <ul role="status" className="divide-y divide-border/50 text-sm">{out.map((r, i) => <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2"><span className="min-w-0 break-all"><b>{r.email}</b> <span className="text-muted-foreground">{!r.ok ? r.why : r.emailed ? "Invited" : "Invite made, but the email didn't go. Send them the link yourself."}</span></span>{r.url && <CopyLink url={r.url} />}</li>)}</ul>}
    </Card>
  );
}

export function InviteList({ invites }: { invites: Invite[] }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [links, setLinks] = useState<Record<string, string>>({});
  const act = useMutation({
    mutationFn: (x: { id: string; action: "invite_again" | "invite_cancel" }) => cohortCall<{ emailed?: boolean; url?: string }>(x.action, { invite_id: x.id }),
    onSuccess: (r, x) => { if (r.url) setLinks((l) => ({ ...l, [x.id]: r.url! })); toast({ title: x.action === "invite_cancel" ? "Invite cancelled" : r.emailed ? "Sent again. The old link stops working." : "The email didn't go. Copy the link and send it yourself.", variant: x.action === "invite_again" && !r.emailed ? "destructive" : undefined }); void qc.invalidateQueries({ queryKey: ["cohort"] }); },
    onError: (e) => toast({ title: errorText(e), variant: "destructive" }),
  });
  return (
    <Card className="divide-y divide-border/50 px-4">{invites.map((i) => (
      <div key={i.id} className="flex flex-wrap items-center gap-2 py-2" data-testid="cohort-invite-row"><div className="min-w-0 flex-1 basis-56"><p className="break-all text-sm font-semibold">{i.name ? `${i.name} · ` : ""}{i.email}</p>
        <p className={i.error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>{ROLE_NAME[i.role]}{i.startup ? `, ${i.startup}` : ""} · {i.error ? "The email didn't go. Check the address, or copy the link." : i.expired ? "Expired" : i.sent_at ? `Sent ${fmtDay(i.sent_at)}${i.send_count > 1 ? ` (${i.send_count} times)` : ""}` : "Not sent"}</p></div>
        {links[i.id] && <CopyLink url={links[i.id]} />}
        <Button variant="outline" className="h-10" disabled={act.isPending} onClick={() => act.mutate({ id: i.id, action: "invite_again" })}>Send again</Button><Button variant="ghost" className="h-10" disabled={act.isPending} aria-label={`Cancel the invite to ${i.email}`} onClick={() => act.mutate({ id: i.id, action: "invite_cancel" })}>Cancel</Button></div>))}</Card>
  );
}

export function MemberList({ p }: { p: People }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [who, setWho] = useState<Member | null>(null), [shown, setShown] = useState(20);
  const rm = useMutation({ mutationFn: (m: Member) => cohortCall("remove", { cohort_id: p.cohort.id, user_id: m.id }), onSuccess: () => { setWho(null); toast({ title: "Removed from the cohort" }); void qc.invalidateQueries({ queryKey: ["cohort"] }); }, onError: (e) => toast({ title: errorText(e), variant: "destructive" }) });
  return (
    <><Card className="divide-y divide-border/50 px-4">{p.members.slice(0, shown).map((m) => (
      <div key={m.id} className="flex flex-wrap items-center gap-2 py-2"><div className="min-w-0 flex-1 basis-56"><p className="text-sm font-semibold">{m.name ?? m.email}</p><p className="break-words text-xs text-muted-foreground">{ROLE_NAME[m.role]}{m.startup ? `, ${m.startup}` : m.role === "mentor" ? `, ${m.startups.length} ${m.startups.length === 1 ? "startup" : "startups"}` : ""} · {m.email} · joined {fmtDay(m.joined_at)}</p></div>
        {p.can_edit && <Button variant="ghost" className="h-10" aria-label={`Remove ${m.name ?? m.email}`} onClick={() => setWho(m)}>Remove</Button>}</div>))}</Card>
      {p.members.length > shown && <Button variant="outline" className="mt-2 h-11 w-full" onClick={() => setShown(shown + 20)}>Show 20 more</Button>}
      <Dialog open={!!who} onOpenChange={(o) => { if (!o) setWho(null); }}><DialogContent><DialogHeader><DialogTitle>Remove {who?.name ?? who?.email}?</DialogTitle><DialogDescription>{who?.role === "founder" ? "The programme stops seeing their work and the package it paid for ends, unless a co-founder is still in. Their account and work stay theirs." : "They can no longer open this programme."}</DialogDescription></DialogHeader>
        <DialogFooter className="gap-2"><Button variant="outline" className="h-11" onClick={() => setWho(null)}>Keep</Button><Button variant="destructive" className="h-11" disabled={rm.isPending} onClick={() => who && rm.mutate(who)}>Remove</Button></DialogFooter></DialogContent></Dialog></>
  );
}
