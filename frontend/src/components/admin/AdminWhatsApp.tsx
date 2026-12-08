// ── Admin → WhatsApp: the channel's teaser posts ─────────────────────────────
// Route C (now): copy today's draft into the channel, then "Mark posted".
// Route A (once the gateway number is connected): "Send via gateway", then auto-send.
import { useEffect, useState } from "react";
import { CheckCircle2, Copy, ExternalLink, Loader2, MessageCircle, Pause, Play, RefreshCw, Send, SkipForward, FileEdit } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { waAdmin, type WaPost, type WaState } from "@/lib/this-week";

const STATUS: Record<WaPost["status"], { label: string; cls: string }> = {
  draft: { label: "Ready to post", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  sent: { label: "Sent by gateway", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  posted_manually: { label: "Posted by hand", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  skipped: { label: "Skipped", cls: "bg-muted text-muted-foreground" },
  failed: { label: "Failed", cls: "bg-destructive/15 text-destructive" },
};

/** WhatsApp formatting (*bold*, _italic_) shown roughly as it will look. */
function WaPreview({ text }: { text: string }) {
  const html = text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!))
    .replace(/\*([^*\n]+)\*/g, "<b>$1</b>").replace(/(^|\s)_([^_\n]+)_/g, "$1<i>$2</i>")
    .replace(/(https?:\/\/\S+)/g, '<span class="text-sky-600 underline">$1</span>');
  return <div className="rounded-lg bg-[#e7ffdb] dark:bg-[#005c4b] text-[#111b21] dark:text-[#e9edef] p-3 text-sm whitespace-pre-wrap leading-relaxed shadow-sm max-w-md" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function AdminWhatsApp() {
  const [st, setSt] = useState<WaState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [edit, setEdit] = useState<Record<string, string>>({});

  const load = () => waAdmin<WaState>({ action: "state" }).then(setSt).catch((e) => toast.error(e.message));
  useEffect(() => { load(); }, []);

  const act = async (key: string, body: Record<string, unknown>, ok: string) => {
    setBusy(key);
    try { await waAdmin(body); toast.success(ok); await load(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  const copy = async (p: WaPost) => {
    try { await navigator.clipboard.writeText(edit[p.id] ?? p.body); toast.success("Copied — paste it into the channel"); } catch { toast.error("Copy failed — select the text and copy it"); }
  };

  if (!st) return <Card className="p-6 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin inline mr-2" />Loading…</Card>;
  const s = st.settings;
  const drafts = st.posts.filter((p) => p.status === "draft" || p.status === "failed");
  const history = st.posts.filter((p) => p.status !== "draft" && p.status !== "failed");

  return (
    <div className="space-y-6" data-testid="admin-whatsapp">
      <Card className="p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold flex items-center gap-2"><MessageCircle className="h-5 w-5" /> WhatsApp channel</h2>
            <p className="text-sm text-muted-foreground">Posts are drafted Mon, Wed and Fri at 07:30 Nairobi from open funding calls and upcoming events. Links go to the public <a className="underline" href="/this-week" target="_blank" rel="noreferrer">This week</a> page.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {s?.channel_url && <Button asChild size="sm" variant="outline" className="gap-1"><a href={s.channel_url} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /> Open channel</a></Button>}
            <Button size="sm" className="gap-1" disabled={busy === "compose"} onClick={() => act("compose", { action: "compose_now" }, "Draft ready")} data-testid="wa-compose">
              {busy === "compose" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileEdit className="h-4 w-4" />} Draft today's post
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm border-t pt-3">
          <span>Gateway: {st.gateway_ready ? <Badge className="bg-emerald-600">connected</Badge> : <Badge variant="outline">not set up — copy posts by hand</Badge>}</span>
          <span className="flex items-center gap-2">Auto-send:
            <Button size="sm" variant={s?.autosend ? "default" : "outline"} disabled={!st.gateway_ready || busy === "auto"} data-testid="wa-autosend"
              onClick={() => act("auto", { action: "settings", autosend: !s?.autosend }, s?.autosend ? "Auto-send off" : "Auto-send on")}>{s?.autosend ? "On" : "Off"}</Button>
          </span>
          <Button size="sm" variant="ghost" className="gap-1" disabled={busy === "pause"} onClick={() => act("pause", { action: "settings", paused: !s?.paused }, s?.paused ? "Resumed" : "Paused")}>
            {s?.paused ? <><Play className="h-4 w-4" /> Resume posts</> : <><Pause className="h-4 w-4" /> Pause all posts</>}
          </Button>
          {s?.paused && <Badge variant="destructive">Paused</Badge>}
        </div>
      </Card>

      {drafts.length === 0 && <Card className="p-5 text-sm text-muted-foreground">No post waiting. {st.today_slot ? "Today's will be drafted at 07:30." : "Next post: Monday, Wednesday or Friday."}</Card>}

      {drafts.map((p) => (
        <Card key={p.id} className="p-5 space-y-4" data-testid="wa-draft">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2"><span className="font-semibold">{p.slot}</span><Badge className={cn("border-0", STATUS[p.status].cls)}>{STATUS[p.status].label}</Badge></div>
            <span className="text-xs text-muted-foreground">{p.items.map((i) => i.title).join(" · ")}</span>
          </div>
          {p.error && <p className="text-sm text-destructive">{p.error}</p>}
          <div className="grid md:grid-cols-2 gap-4">
            <Textarea rows={14} className="font-mono text-xs" value={edit[p.id] ?? p.body} onChange={(e) => setEdit({ ...edit, [p.id]: e.target.value })} data-testid="wa-body" />
            <WaPreview text={edit[p.id] ?? p.body} />
          </div>
          <div className="flex flex-wrap gap-2">
            {p.status === "draft" && <>
              <Button size="sm" className="gap-1" onClick={() => copy(p)} data-testid="wa-copy"><Copy className="h-4 w-4" /> Copy</Button>
              {edit[p.id] != null && edit[p.id] !== p.body && (
                <Button size="sm" variant="outline" disabled={busy === `save-${p.id}`} onClick={() => act(`save-${p.id}`, { action: "update", id: p.id, body: edit[p.id] }, "Saved")}>Save edits</Button>
              )}
              <Button size="sm" variant="outline" className="gap-1" disabled={busy === `posted-${p.id}`} onClick={() => act(`posted-${p.id}`, { action: "mark_posted", id: p.id }, "Marked as posted")} data-testid="wa-mark-posted"><CheckCircle2 className="h-4 w-4" /> I posted it</Button>
              {st.gateway_ready && <Button size="sm" variant="outline" className="gap-1" disabled={busy === `send-${p.id}`} onClick={() => act(`send-${p.id}`, { action: "send_now", id: p.id }, "Posted to the channel")}>{busy === `send-${p.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send via gateway</Button>}
              <Button size="sm" variant="ghost" className="gap-1" onClick={() => act(`skip-${p.id}`, { action: "skip", id: p.id }, "Skipped")}><SkipForward className="h-4 w-4" /> Skip</Button>
            </>}
            {p.status === "failed" && <>
              <Button size="sm" className="gap-1" onClick={() => copy(p)}><Copy className="h-4 w-4" /> Copy</Button>
              <Button size="sm" variant="outline" onClick={() => act(`posted-${p.id}`, { action: "mark_posted", id: p.id }, "Marked as posted")}>I posted it</Button>
              <Button size="sm" variant="outline" className="gap-1" onClick={() => act(`retry-${p.id}`, { action: "retry", id: p.id }, "Back to draft")}><RefreshCw className="h-4 w-4" /> Retry</Button>
            </>}
          </div>
        </Card>
      ))}

      {history.length > 0 && (
        <Card className="p-5">
          <h3 className="font-semibold mb-2">Past posts</h3>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-muted-foreground"><th className="py-1">Slot</th><th>Items</th><th>Status</th><th className="text-right">Clicks</th></tr></thead>
            <tbody>
              {history.map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="py-1.5 whitespace-nowrap">{p.slot}</td>
                  <td className="text-muted-foreground truncate max-w-xs">{p.items.map((i) => i.title).join(" · ")}</td>
                  <td><Badge className={cn("border-0 text-xs", STATUS[p.status].cls)}>{STATUS[p.status].label}</Badge></td>
                  <td className="text-right font-medium">{p.clicks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
