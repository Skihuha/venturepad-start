// ── Founder side of the investor link ────────────────────────────────────────
// InvestorOptIn: "Let matching investors see you", with exactly what they'd see.
// IntroRequests: investors asking to meet you; accept shares your name, startup and email.
import { safeUrl } from "@/lib/safe-url";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, CheckCircle2, Eye, Linkedin, Loader2, Users } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { investorHref } from "@/lib/profile-links";
import { dealflow } from "@/lib/investor-dealflow";

interface Visible { on: boolean; sector: string | null; stage: string | null; country: string | null; readiness: number | null; raise: number | null }

/** null when signed out (guests taking Founder DNA see nothing). */
export async function readVisibility(): Promise<Visible | null> {
  const { data: { session } } = await supabase.auth.getSession();
  const none = { on: false, sector: null, stage: null, country: null, readiness: null, raise: null };
  if (!session) return null;
  const { data } = await supabase.from("founder_profiles").select("visible_to_investors, sector, stage, country, readiness_score, target_raise_usd").eq("user_id", session.user.id).maybeSingle();
  if (!data) return none;
  return { on: !!data.visible_to_investors, sector: data.sector, stage: data.stage, country: data.country, readiness: data.readiness_score == null ? null : Math.round(Number(data.readiness_score)), raise: data.target_raise_usd ? Number(data.target_raise_usd) : null };
}

export async function writeVisibility(on: boolean) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in first");
  const uid = session.user.id;
  const { data: row } = await supabase.from("founder_profiles").select("id").eq("user_id", uid).maybeSingle();
  const { error } = row
    ? await supabase.from("founder_profiles").update({ visible_to_investors: on }).eq("id", row.id)
    : await supabase.from("founder_profiles").insert({ user_id: uid, visible_to_investors: on });
  if (error) throw error;
}

export function useVisibility() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["investor-visibility"], queryFn: readVisibility, staleTime: 60_000 });
  const save = useMutation({
    mutationFn: writeVisibility,
    onMutate: (next) => qc.setQueryData(["investor-visibility"], (v: Visible | null | undefined) => v && { ...v, on: next }),
    onError: () => qc.invalidateQueries({ queryKey: ["investor-visibility"] }),
  });
  return { v: q.data, loading: q.isLoading, save };
}

/** Shown after a Founder DNA report and a deck review (and on Home when there's no answer yet). */
export function InvestorOptIn({ className, context }: { className?: string; context?: "dna" | "deck" }) {
  const { toast } = useToast();
  const { v, loading, save } = useVisibility();
  const [preview, setPreview] = useState(false);
  if (loading || !v) return null;
  const toggle = (on: boolean) => save.mutate(on, {
    onSuccess: () => toast({ title: on ? "Matching investors can now see your anonymous card" : "Investors can no longer see you" }),
    onError: (e) => toast({ title: (e as Error).message || "Couldn't save", variant: "destructive" }),
  });
  return (
    <Card className={cn("p-5 space-y-3", className)} data-testid="investor-optin">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-semibold flex items-center gap-2"><Users className="h-4 w-4 text-primary" /> Let matching investors find you</p>
          <p className="text-sm text-muted-foreground mt-1">
            {context === "deck" ? "Your deck review just counted. " : context === "dna" ? "Your Founder DNA just counted. " : ""}
            Verified investors whose thesis fits you see an anonymous card — no name, no company, no quotes. They can ask for an intro; nothing is shared unless you accept.
          </p>
        </div>
        <Switch checked={v.on} disabled={save.isPending} onCheckedChange={toggle} aria-label="Let matching investors see me" className="shrink-0 mt-1" />
      </div>
      <button type="button" className="text-sm text-primary hover:underline inline-flex items-center gap-1 min-h-[40px]" onClick={() => setPreview(!preview)}>
        <Eye className="h-4 w-4" /> {preview ? "Hide" : "See"} exactly what they'd see
      </button>
      {preview && (
        <div className="rounded-lg border p-3 text-sm space-y-1 bg-muted/30" data-testid="investor-optin-preview">
          <p className="font-medium">{v.sector || "Sector not stated"}</p>
          <p className="text-muted-foreground">{[v.stage, v.country, v.raise ? `raising $${Math.round(v.raise / 1000)}k` : null].filter(Boolean).join(" · ") || "Stage and country not stated"}</p>
          <p className="text-xs text-muted-foreground">Plus your scores from VenturePrep (readiness{v.readiness != null ? ` ${v.readiness}/100` : ""}, Founder DNA checklist, deck, best practice meeting) and which checklist items you've shown — never your answers or name.</p>
        </div>
      )}
    </Card>
  );
}

/** Home: investors asking to meet you. Hidden when there are none. */
/** "pending": waiting for an answer. "answered": the last five already answered. */
export function IntroRequests({ show }: { show: "pending" | "answered" }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["intro-requests"], queryFn: dealflow.incoming, staleTime: 60_000 });
  const [reply, setReply] = useState<Record<string, string>>({});
  const answer = useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) => dealflow.respond(id, accept, reply[id]),
    onSuccess: (_r, { accept }) => { toast({ title: accept ? "Accepted — they now have your name and email" : "Declined. They won't see who you are." }); qc.invalidateQueries({ queryKey: ["intro-requests"] }); },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });
  const pending = (data ?? []).filter((r) => r.status === "pending");
  const done = (data ?? []).filter((r) => r.status !== "pending").slice(0, 5);
  if (show === "answered") return done.length ? (
    <div className="mb-5">
      <h3 className="text-sm font-medium">Investors who asked to meet you</h3>
      <ul className="mt-1 space-y-1 text-sm text-muted-foreground">
        {done.map((r) => <li key={r.id}>{r.investor.firm || r.investor.name}: {r.status === "accepted" ? "you accepted" : "you declined"}</li>)}
      </ul>
    </div>
  ) : null;
  if (!pending.length) return null;
  return (
    <Card className="p-5 space-y-3" id="intros" data-testid="intro-requests">
      <h2 className="font-semibold flex items-center gap-2"><Users className="h-4 w-4 text-primary" /> Investors asking to meet you</h2>
      {pending.map((r) => (
        <div key={r.id} className="rounded-lg border p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium">{r.investor.name ?? "An investor"}{r.investor.firm ? ` · ${r.investor.firm}` : ""}</p>
            {r.investor.verified && <Badge variant="secondary" className="gap-1 text-xs"><BadgeCheck className="h-3.5 w-3.5" /> Verified investor</Badge>}
          </div>
          {r.investor.title && <p className="text-xs text-muted-foreground">{r.investor.title}</p>}
          <p className="text-sm italic">“{r.note}”</p>
          <div className="flex flex-wrap gap-3 text-xs">
            {r.investor.fund_slug && <Link to={investorHref(r.investor.fund_slug)} className="text-primary hover:underline min-h-[32px] inline-flex items-center">Their fund's record</Link>}
            {r.investor.linkedin && <a href={safeUrl(r.investor.linkedin)} target="_blank" rel="noreferrer" className="text-primary hover:underline inline-flex items-center gap-1 min-h-[32px]"><Linkedin className="h-3.5 w-3.5" /> LinkedIn</a>}
          </div>
          <Textarea rows={2} maxLength={800} placeholder="Optional reply (e.g. a good time to talk, or your deck link)" value={reply[r.id] ?? ""} onChange={(e) => setReply({ ...reply, [r.id]: e.target.value })} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className="min-h-[40px] gap-1" disabled={answer.isPending} onClick={() => answer.mutate({ id: r.id, accept: true })}>
              {answer.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Accept — share my name and email
            </Button>
            <Button size="sm" variant="outline" className="min-h-[40px]" disabled={answer.isPending} onClick={() => answer.mutate({ id: r.id, accept: false })}>Decline</Button>
          </div>
        </div>
      ))}
    </Card>
  );
}
