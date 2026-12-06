// ── Negotiation practice: the investor defends their terms; you make your asks ──
import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { DEAL_COSTS, DealError, dealRoom, type Ask, type Practice, type PracticeDebrief, type PracticeMessage } from "@/lib/deal-room";

type Props = { dealId: string; asks: Ask[]; investor: string; onError: (e: DealError) => void };

export function PracticeCall({ dealId, asks, investor, onError }: Props) {
  const [p, setP] = useState<Practice | null>(null);
  const [messages, setMessages] = useState<PracticeMessage[]>([]);
  const [debrief, setDebrief] = useState<PracticeDebrief | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<"" | "start" | "turn" | "end">("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest" }); }, [messages.length]);

  const run = async (kind: "start" | "turn" | "end", fn: () => Promise<void>) => {
    setBusy(kind);
    try { await fn(); } catch (e) { onError(e instanceof DealError ? e : new DealError((e as Error).message, "unavailable")); } finally { setBusy(""); }
  };
  const start = () => run("start", async () => {
    const r = await dealRoom.practiceStart(dealId, asks);
    setP(r); setMessages(r.messages); setDebrief(null);
  });
  const send = () => {
    const text = draft.trim();
    if (!text || !p) return;
    setMessages((m) => [...m, { role: "founder", content: text }]);
    setDraft("");
    run("turn", async () => {
      try {
        const r = await dealRoom.practiceTurn(p.id, text);
        setMessages(r.messages);
      } catch (e) {
        setMessages((m) => m.slice(0, -1)); setDraft(text); // let them resend
        throw e;
      }
    });
  };
  const end = () => p && run("end", async () => {
    const r = await dealRoom.practiceEnd(p.id);
    setDebrief(r.debrief); setMessages(r.messages);
  });

  if (!p) {
    return (
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">
          Practise the call before you have it. {investor || "The investor"} will defend each term with their real reasons and only give ground for a good argument or a fair trade.
          {asks.length ? <> You'll raise: <b className="text-foreground">{asks.map((a) => a.title).join(", ")}</b>.</> : " Tick the asks above first."}
        </p>
        <Button type="button" variant="outline" disabled={!asks.length || busy === "start"} onClick={start}>
          {busy === "start" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Mic className="h-4 w-4 mr-1" />}Start the practice call
        </Button>
        <span className="ml-2 text-[11px] text-muted-foreground">{DEAL_COSTS.practice} credits</span>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="max-h-80 overflow-y-auto space-y-2 rounded-lg bg-secondary/20 p-3" aria-live="polite">
        {messages.map((m, n) => (
          <div key={n} className={cn("flex", m.role === "founder" ? "justify-end" : "justify-start")}>
            <div className={cn("max-w-[85%] rounded-xl px-3 py-2 text-xs", m.role === "founder" ? "bg-primary text-primary-foreground" : "bg-card border")}>
              {m.role === "investor" && <div className="text-[10px] font-black text-muted-foreground mb-0.5">{p.investor}</div>}
              {m.content}
              {m.conceded && <div className="mt-1 text-[10px] font-black text-emerald-600">✓ Gave ground on: {m.conceded}</div>}
            </div>
          </div>
        ))}
        {busy === "turn" && <div className="text-[11px] text-muted-foreground"><Loader2 className="h-3 w-3 inline animate-spin mr-1" />{p.investor} is thinking…</div>}
        <div ref={endRef} />
      </div>

      {!debrief ? (
        <div className="space-y-2">
          <div className="flex gap-2">
            <Textarea aria-label="Your reply" rows={2} value={draft} disabled={!!busy} placeholder="Make your case…"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
            <Button type="button" size="icon" aria-label="Send" disabled={!draft.trim() || !!busy} onClick={send}><Send className="h-4 w-4" /></Button>
          </div>
          <Button type="button" variant="outline" size="sm" disabled={!!busy || !messages.some((m) => m.role === "founder")} onClick={end}>
            {busy === "end" && <Loader2 className="h-4 w-4 animate-spin mr-1" />}End the call and get feedback
          </Button>
        </div>
      ) : (
        <Card className="p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-black">How you negotiated</h4>
            <span className="text-lg font-black">{debrief.score}/10</span>
          </div>
          {debrief.agreed.length > 0 && <p><b>They agreed to:</b> {debrief.agreed.join("; ")}</p>}
          {debrief.went_well.length > 0 && <div><b>What went well</b><ul className="list-disc pl-4">{debrief.went_well.map((x) => <li key={x}>{x}</li>)}</ul></div>}
          {debrief.improve.length > 0 && <div><b>Do better next time</b><ul className="list-disc pl-4">{debrief.improve.map((x) => <li key={x}>{x}</li>)}</ul></div>}
          {debrief.next_line && <p className="rounded-md bg-primary/5 border border-primary/15 px-2 py-1.5"><b>Try saying:</b> “{debrief.next_line}”</p>}
          <Button type="button" variant="outline" size="sm" onClick={start} disabled={!!busy}>Practise again ({DEAL_COSTS.practice} credits)</Button>
        </Card>
      )}
    </div>
  );
}
