// ── "What should I do now?": turn reading activity into a follow-up ──────────
// The drafted message never mentions tracking (no "I saw you read page 7"): the
// page insight is a tip for the founder only.
import { useState } from "react";
import { ArrowRight, CalendarCheck, CheckCheck, Copy, Mail, MessageCircle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { recordFollowUp, type LinkStats, type Room, type Share, type VaultDoc } from "@/lib/vault-api";
import type { Heat } from "@/lib/dataroom-metrics";
import { docTitle, errMsg, fmtDate, timeAgo } from "./common";
import { shareHeat, whoFor, type Activity } from "./LinksPanel";

type Kind = "nudge" | "team" | "hot" | "questions" | "revive";
export interface FollowUp { kind: Kind; headline: string; why: string; tip: string | null; message: string; urgent: boolean }

const DAY = 86_400_000;
const firstName = (s: Share) => (s.investor_name || "").trim().split(/\s+/)[0] || "";

function thing(share: Share, docs: VaultDoc[], rooms: Room[]) {
  if (share.room_id) return "the data room";
  const d = share.file_id ? docs.find((x) => x.id === share.file_id) : null;
  return d && /deck|pitch/i.test(docTitle(d)) ? "our deck" : d ? `"${docTitle(d)}"` : "our materials";
}

/** The one follow-up worth doing for this link now, or null. */
export function followUp(share: Share, heat: (Heat & { stats: LinkStats | null }) | null, docs: VaultDoc[], rooms: Room[], now = Date.now()): FollowUp | null {
  if (!share.is_active || share.purpose !== "investor" || share.parent_share_id) return null;
  const st = heat?.stats ?? null;
  const hi = firstName(share) ? `Hi ${firstName(share)}` : "Hi";
  const what = thing(share, docs, rooms);
  const last = st?.last_activity ? new Date(st.last_activity).getTime() : 0;
  const followed = share.followed_up_at ? new Date(share.followed_up_at).getTime() : 0;
  const top = st?.top_pages?.[0];
  const topDoc = top ? docs.find((d) => d.id === top.file_id) : null;
  const tip = top && top.ms > 20_000
    ? `They spent longest on ${topDoc ? `"${docTitle(topDoc)}" ` : ""}page ${top.page_no}. Be ready to go deeper there.`
    : null;

  if (!st || st.visits === 0) {
    const age = now - new Date(share.created_at).getTime();
    if (age < 3 * DAY || (followed && now - followed < 5 * DAY)) return null;
    return {
      kind: "nudge", urgent: false, tip: null,
      headline: "Not opened yet",
      why: `Sent ${fmtDate(share.created_at)}. A short nudge after 3–5 days is normal.`,
      message: `${hi}, just checking ${what} I sent on ${fmtDate(share.created_at)} reached you. Happy to send a two-minute summary if that's easier.`,
    };
  }
  if (followed >= last) return null; // nothing new since the last follow-up
  if (st.team_links > 0) {
    return {
      kind: "team", urgent: true, tip,
      headline: `Shared with ${st.team_links} colleague${st.team_links > 1 ? "s" : ""}: ask for a partner meeting`,
      why: "A deck moving inside a fund is one of the strongest signals you can get.",
      message: `${hi}, thanks for sharing ${what} with your team. Would it help to set up a call with them? I can walk everyone through it. What times work this week or next?`,
    };
  }
  if (st.open_questions > 0) {
    return {
      kind: "questions", urgent: true, tip,
      headline: `Answer ${st.open_questions === 1 ? "their question" : `their ${st.open_questions} questions`} first`,
      why: "A quick, specific answer is the best follow-up there is. Then suggest a call.",
      message: `${hi}, I've answered your question in the data room. Happy to go through it live too. Would a 20-minute call this week work?`,
    };
  }
  const daysSince = (now - last) / DAY;
  if (heat && (heat.label === "Hot" || heat.label === "Warm") && daysSince <= 7) {
    return {
      kind: "hot", urgent: heat.label === "Hot", tip,
      headline: heat.label === "Hot" ? "Follow up today" : "Good moment to follow up",
      why: heat.reasons.slice(0, 3).join(" · "),
      message: `${hi}, thanks for taking the time to look at ${what}. Would a 20-minute call this week help? I can walk you through anything you'd like to go deeper on.`,
    };
  }
  if (daysSince > 14) {
    return {
      kind: "revive", urgent: false, tip: null,
      headline: "Gone quiet: re-engage with news",
      why: `Last active ${timeAgo(st.last_activity)}. Lead with a new milestone, not "just checking in".`,
      message: `${hi}, a quick update since I sent ${what}: [your latest milestone]. Happy to share more if it's useful.`,
    };
  }
  return null;
}

export function FollowUpCard({ share, heat, docs, rooms, onChanged }: {
  share: Share; heat: (Heat & { stats: LinkStats | null }) | null; docs: VaultDoc[]; rooms: Room[]; onChanged: (s: Share) => void;
}) {
  const { toast } = useToast();
  const f = followUp(share, heat, docs, rooms);
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!f) {
    return share.followed_up_at ? <p className="text-xs text-muted-foreground flex items-center gap-1"><CheckCheck className="h-3.5 w-3.5" /> Followed up {timeAgo(share.followed_up_at)}. We'll suggest the next step when they're active again.</p> : null;
  }
  const message = text ?? f.message;
  const STAGE_NAMES: Record<string, string> = { outreach: "Outreach Sent", "first-call": "First Call" };
  const done = async (outcome: "sent" | "call") => {
    setBusy(true);
    try {
      const r = await recordFollowUp(share.id, outcome);
      onChanged({ ...share, followed_up_at: r.followed_up_at, crm_entry_id: r.crm_entry_id });
      toast({
        title: outcome === "call" ? "Call booked. Well done." : "Marked as followed up",
        description: r.crm_entry_id
          ? (r.stage_changed && r.stage_id ? `Moved to "${STAGE_NAMES[r.stage_id] ?? r.stage_id}" in your investor CRM.` : "Logged in your investor CRM.")
          : undefined,
      });
    } catch (e) { toast({ variant: "destructive", title: "Couldn't save", description: errMsg(e) }); }
    finally { setBusy(false); }
  };
  return (
    <Card className={cn("p-4 space-y-3", f.urgent ? "border-primary/40 bg-primary/[0.03]" : "")}>
      <div>
        <p className="text-sm font-semibold flex items-center gap-1.5"><Sparkles className="h-4 w-4 text-primary" /> Next step: {f.headline}</p>
        {f.why && <p className="text-xs text-muted-foreground mt-0.5">{f.why}</p>}
        {f.tip && <p className="text-xs mt-1"><b>For you:</b> {f.tip}</p>}
      </div>
      <Textarea rows={3} value={message} onChange={(e) => setText(e.target.value)} className="text-sm" />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" asChild>
          <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer"><MessageCircle className="h-3.5 w-3.5 mr-1" /> WhatsApp</a>
        </Button>
        <Button size="sm" variant="outline" asChild>
          <a href={`mailto:${share.investor_email ?? ""}?body=${encodeURIComponent(message)}`}><Mail className="h-3.5 w-3.5 mr-1" /> Email</a>
        </Button>
        <Button size="sm" variant="ghost" onClick={() => navigator.clipboard.writeText(message).then(() => toast({ title: "Copied" }))}><Copy className="h-3.5 w-3.5 mr-1" /> Copy</Button>
        <span className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" onClick={() => done("sent")} disabled={busy}><CheckCheck className="h-3.5 w-3.5 mr-1" /> I followed up</Button>
          <Button size="sm" onClick={() => done("call")} disabled={busy}><CalendarCheck className="h-3.5 w-3.5 mr-1" /> Call booked</Button>
        </span>
      </div>
    </Card>
  );
}

/** The few follow-ups that matter most right now, across all links (vault home). */
export function NextStepsList({ shares, activity, docs, rooms, onOpenLink }: {
  shares: Share[]; activity: Activity; docs: VaultDoc[]; rooms: Room[]; onOpenLink: (id: string) => void;
}) {
  const items = shares.map((s) => {
    const heat = shareHeat(s, activity);
    return { s, f: followUp(s, heat, docs, rooms), score: heat.score };
  }).filter((x): x is { s: Share; f: FollowUp; score: number } => !!x.f)
    .sort((a, b) => Number(b.f.urgent) - Number(a.f.urgent) || b.score - a.score).slice(0, 4);
  if (!items.length) return null;
  return (
    <Card className="p-4 space-y-2">
      <p className="text-sm font-semibold flex items-center gap-1.5"><Sparkles className="h-4 w-4 text-primary" /> Your next steps</p>
      {items.map(({ s, f }) => (
        <button key={s.id} onClick={() => onOpenLink(s.id)} className="w-full flex items-center gap-3 rounded-md p-2 text-left hover:bg-muted/50">
          <span className={cn("h-2 w-2 rounded-full shrink-0", f.urgent ? "bg-primary" : "bg-muted-foreground/40")} />
          <span className="flex-1 min-w-0">
            <span className="block text-sm truncate"><b>{whoFor(s)}</b>: {f.headline}</span>
            {f.why && <span className="block text-[11px] text-muted-foreground truncate">{f.why}</span>}
          </span>
          <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
        </button>
      ))}
    </Card>
  );
}
