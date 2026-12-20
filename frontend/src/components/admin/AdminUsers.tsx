// ── Admin › All users ───────────────────────────────────────────────────────
// From the admin-users Edge Function (auth accounts + roles), 20 per page,
// with Suspend / Unsuspend. Every suspend is written to the change log.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, ShieldCheck } from "@/components/icons";
import { humanDetail } from "@/lib/human-error";
import { useToast } from "@/hooks/use-toast";
import { useAuthStore } from "@/stores/auth-store";

interface AdminUser {
  id: string; email: string | null; full_name: string | null; roles: string[];
  created_at: string; last_sign_in_at: string | null; suspended: boolean; two_step: boolean;
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("admin-users", { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let msg = error.message;
    try { msg = (await ctx?.json?.())?.error ?? msg; } catch { /* keep */ }
    throw new Error(humanDetail(msg, ctx?.status ?? 500));
  }
  return data as T;
}

const day = (s: string | null) => (s ? new Date(s).toLocaleDateString() : "—");

export function AdminUsers() {
  const [page, setPage] = useState(1);
  const me = useAuthStore((s) => s.user?.id);
  const qc = useQueryClient();
  const { toast } = useToast();
  const [confirming, setConfirming] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-users", page],
    queryFn: () => call<{ users: AdminUser[]; has_more: boolean }>({ action: "list", page }),
  });

  const toggle = useMutation({
    mutationFn: (u: AdminUser) => call({ action: u.suspended ? "unsuspend" : "suspend", user_id: u.id }),
    onSuccess: (_d, u) => {
      setConfirming(null);
      toast({ title: u.suspended ? "Account restored" : "Account suspended", description: u.email ?? undefined });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e: Error) => toast({ title: "That didn't work", description: e.message, variant: "destructive" }),
  });

  if (isLoading) return <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  if (error) return <Card className="p-8 text-center text-sm text-destructive">{(error as Error).message}</Card>;
  const users = data?.users ?? [];

  return (
    <div className="space-y-4">
    <TestInvestors />
    <Card className="overflow-hidden">
      {!users.length ? (
        <p className="p-8 text-center text-muted-foreground">No users on this page.</p>
      ) : (
        <ul className="divide-y divide-border">
          {users.map((u) => (
            <li key={u.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
              <div className="min-w-0">
                <p className="font-medium truncate">{u.full_name || u.email || "No name"}</p>
                <p className="text-sm text-muted-foreground truncate">{u.email ?? "No email"}</p>
                <div className="flex flex-wrap gap-1.5 mt-1.5 text-xs">
                  {(u.roles.length ? u.roles : ["no role"]).map((r) => <Badge key={r} variant="secondary">{r}</Badge>)}
                  {u.suspended && <Badge variant="destructive">Suspended</Badge>}
                  {u.two_step && <Badge variant="outline" className="gap-1"><ShieldCheck className="h-3 w-3" />Two-step</Badge>}
                  <span className="text-muted-foreground">Joined {day(u.created_at)} · Last sign-in {day(u.last_sign_in_at)}</span>
                </div>
              </div>
              {u.id !== me && (confirming === u.id ? (
                <div className="flex gap-2 shrink-0">
                  <Button size="sm" className="h-10" variant={u.suspended ? "default" : "destructive"}
                    disabled={toggle.isPending} onClick={() => toggle.mutate(u)}>
                    {toggle.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                    {u.suspended ? "Yes, restore" : "Yes, suspend"}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-10" onClick={() => setConfirming(null)}>Cancel</Button>
                </div>
              ) : (
                <Button size="sm" variant="outline" className="h-10 shrink-0" onClick={() => setConfirming(u.id)}>
                  {u.suspended ? "Unsuspend" : "Suspend"}
                </Button>
              ))}
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center justify-between border-t p-3">
        <Button variant="outline" className="h-10" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
        <span className="text-sm text-muted-foreground">Page {page}</span>
        <Button variant="outline" className="h-10" disabled={!data?.has_more} onClick={() => setPage((p) => p + 1)}>Next</Button>
      </div>
    </Card>
    </div>
  );
}

// ── Test investor accounts: one per type, to check investor Home ─────────────
const TEST_TYPES = ["VC", "Angel", "DFI", "Family Office", "Accelerator", "Corporate", "Impact fund"];
interface TestAccount { user_id: string; email: string; type: string; created_at: string; last_sign_in_at: string | null }

function TestInvestors() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [type, setType] = useState("VC");
  const [password, setPassword] = useState("");
  const { data: list } = useQuery({
    queryKey: ["admin-test-accounts"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_test_accounts" as never);
      if (error) throw new Error(humanDetail(error.message, 500));
      return (data as unknown as TestAccount[]) ?? [];
    },
  });
  const make = useMutation({
    mutationFn: () => call<{ email: string; type: string }>({ action: "test_investor", email, type, password }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["admin-test-accounts"] });
      toast({ title: `Test ${r.type} investor ready`, description: `Sign in as ${r.email} with the password you set.` });
      setEmail(""); setPassword("");
    },
    onError: (e: Error) => toast({ title: "Couldn't make it", description: e.message, variant: "destructive" }),
  });
  return (
    <Card className="p-4 space-y-3" data-testid="test-investors">
      <div>
        <h2 className="font-semibold">Test investor accounts</h2>
        <p className="text-sm text-muted-foreground">
          One verified investor per type, with a ready-made thesis, to check what each type sees on Home. Use a new email address
          (for example your own with +vc before the @) and a password of at least 10 characters, then sign in on the login page with
          them. Making it again with the same email sets a new password. Test accounts are left out of analytics and can't contact
          founders or claim a fund.
        </p>
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you+vc@example.com" aria-label="Email for the test account"
          className="min-h-10 flex-1 rounded-md border border-input bg-background px-3 text-sm" />
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (10+ characters)" aria-label="Password for the test account"
          autoComplete="new-password" className="min-h-10 flex-1 rounded-md border border-input bg-background px-3 text-sm" />
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Investor type" className="min-h-10 rounded-md border border-input bg-background px-3 text-sm">
          {TEST_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <Button className="min-h-10" disabled={make.isPending || !email.includes("@") || password.length < 10} onClick={() => make.mutate()}>
          {make.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Make test investor
        </Button>
      </div>
      {!!list?.length && (
        <ul className="divide-y text-sm">
          {list.map((a) => (
            <li key={a.user_id} className="py-2 flex flex-wrap justify-between gap-2">
              <span className="font-medium">{a.type}</span>
              <span className="text-muted-foreground break-all">{a.email}</span>
              <span className="text-muted-foreground">{a.last_sign_in_at ? `last signed in ${day(a.last_sign_in_at)}` : "not signed in yet"}</span>
              <SetTestPassword userId={a.user_id} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function SetTestPassword({ userId }: { userId: string }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState("");
  const save = useMutation({
    mutationFn: () => call<{ ok: boolean }>({ action: "test_password", user_id: userId, password: pw }),
    onSuccess: () => { toast({ title: "Password set" }); setPw(""); setOpen(false); },
    onError: (e: Error) => toast({ title: "Couldn't set it", description: e.message, variant: "destructive" }),
  });
  if (!open) return <button type="button" className="min-h-10 text-sm text-primary hover:underline" onClick={() => setOpen(true)}>Set password</button>;
  return (
    <span className="flex w-full gap-2">
      <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password (10+ characters)" aria-label="New password"
        autoComplete="new-password" className="min-h-10 flex-1 rounded-md border border-input bg-background px-3 text-sm" />
      <Button className="min-h-10" disabled={save.isPending || pw.length < 10} onClick={() => save.mutate()}>Save</Button>
    </span>
  );
}
