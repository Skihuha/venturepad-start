// ── Market › Deals: save a search, ask us, your saved searches and questions ──
// Saved searches email new matching rounds daily or weekly (market-alerts). Questions
// are answered by a person (Admin › Data quality › Questions); the answer arrives by
// email and here, and the asker says whether it helped and whether they'd pay for it.
// Both are free while we find out whether the product is worth paying for.
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { ResponsiveModal } from "@/components/ui/responsive-modal";
import { Bell, MessageCircle, Trash2 } from "@/components/icons";
import { explorer, describe, paramsWithFilters, type Filters, type MarketQuestion, type MyAlert } from "@/lib/market-explorer";
import { trackEvent } from "@/lib/funnel";

const errText = (e: unknown) => (e instanceof Error && !/PGRST|violates|JWT|syntax|relation/.test(e.message) ? e.message : "That didn't work. Try again.");
const KIND_LABEL: Record<MyAlert["kind"], string> = { search: "Search", sector: "Sector", country: "Country", investor: "Investor", company: "Company" };

export function SaveSearchDialog({ open, onOpenChange, f, name }: { open: boolean; onOpenChange: (o: boolean) => void; f: Filters; name: string }) {
  const qc = useQueryClient();
  const [label, setLabel] = useState(name);
  const [frequency, setFrequency] = useState<"daily" | "weekly">("weekly");
  const save = useMutation({
    mutationFn: () => explorer.saveSearch(f, label.trim() || name, frequency),
    onSuccess: () => {
      trackEvent("market_save", { frequency });
      qc.invalidateQueries({ queryKey: ["market-my-alerts"] }); qc.invalidateQueries({ queryKey: ["data-alerts"] });
      toast.success(frequency === "daily" ? "Saved. We'll email you the day a new round matches." : "Saved. You'll get one email a week when new rounds match.");
      onOpenChange(false);
    },
    onError: (e) => toast.error(errText(e)),
  });
  return (
    <ResponsiveModal open={open} onOpenChange={(o) => { if (o) setLabel(name); onOpenChange(o); }} title="Save this search"
      description="We'll email you new rounds that match. Nothing is sent when there's nothing new."
      footer={<Button className="w-full h-11" disabled={save.isPending} onClick={() => save.mutate()} data-testid="save-search-confirm">Save search</Button>}>
      <div className="space-y-3 pb-2">
        <label className="block text-sm font-medium">Name
          <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={200} className="h-10 mt-1" />
        </label>
        <div role="radiogroup" aria-label="How often" className="grid grid-cols-2 gap-2">
          {(["weekly", "daily"] as const).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={frequency === v} onClick={() => setFrequency(v)}
              className={`min-h-11 rounded-md border px-3 text-sm text-left ${frequency === v ? "border-primary bg-primary/5 font-semibold" : ""}`}>
              {v === "weekly" ? "Once a week" : "The day it happens"}
            </button>
          ))}
        </div>
      </div>
    </ResponsiveModal>
  );
}

export function AskDialog({ open, onOpenChange, f }: { open: boolean; onOpenChange: (o: boolean) => void; f: Filters }) {
  const qc = useQueryClient();
  const [question, setQuestion] = useState("");
  const [why, setWhy] = useState("");
  const ask = useMutation({
    mutationFn: () => explorer.ask(question.trim(), why.trim(), f),
    onSuccess: () => {
      trackEvent("market_ask", {});
      qc.invalidateQueries({ queryKey: ["market-questions"] });
      toast.success("Sent. A person on our team will answer, usually within two working days.");
      setQuestion(""); setWhy(""); onOpenChange(false);
    },
    onError: (e) => toast.error(errText(e)),
  });
  return (
    <ResponsiveModal open={open} onOpenChange={onOpenChange} title="Ask us a question about the market"
      description="Something the filters can't answer? A person on our team digs into the data and replies by email and here. Free while we test this."
      footer={<Button className="w-full h-11" disabled={question.trim().length < 10 || ask.isPending} onClick={() => ask.mutate()} data-testid="ask-send">Send question</Button>}>
      <div className="space-y-3 pb-2">
        <label className="block text-sm font-medium">Your question
          <Textarea value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={2000} rows={4} className="mt-1"
            placeholder="e.g. Which funds led seed rounds in Nigerian fintech in 2025, and did they come back for the Series A?" />
        </label>
        <label className="block text-sm font-medium">What will you decide with it? <span className="font-normal text-muted-foreground">(optional)</span>
          <Textarea value={why} onChange={(e) => setWhy(e.target.value)} maxLength={1000} rows={2} className="mt-1" placeholder="e.g. Picking co-investors for a round we're leading" />
        </label>
        <p className="text-xs text-muted-foreground">We attach the filters you're using now, so we start from the same rounds you're looking at.</p>
      </div>
    </ResponsiveModal>
  );
}

function SavedSearches() {
  const qc = useQueryClient();
  const [, setParams] = useSearchParams();
  const { data } = useQuery({ queryKey: ["market-my-alerts"], queryFn: explorer.myAlerts, staleTime: 60_000 });
  const del = useMutation({
    mutationFn: (id: string) => explorer.removeAlert(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["market-my-alerts"] }); qc.invalidateQueries({ queryKey: ["data-alerts"] }); toast.success("Removed"); },
    onError: (e) => toast.error(errText(e)),
  });
  const rows = data?.rows ?? [];
  const open = (a: MyAlert) => {
    if (a.kind === "search" && a.filters) setParams((p) => { const n = paramsWithFilters(p, a.filters!); n.set("tab", "deals"); n.delete("round"); return n; });
  };
  return (
    <div className="space-y-2">
      <h3 className="font-semibold flex items-center gap-2"><Bell className="h-4 w-4" /> Saved searches and follows <span className="text-sm font-normal text-muted-foreground">({rows.length} of {data?.limit ?? "…"})</span></h3>
      {rows.length === 0
        ? <p className="text-sm text-muted-foreground">Nothing saved yet. Set filters above and press "Save search", or follow an investor or company from its page.</p>
        : (
          <ul className="divide-y text-sm">
            {rows.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 min-h-11">
                <button type="button" className="text-left min-w-0 flex-1 disabled:cursor-default" disabled={a.kind !== "search"} onClick={() => open(a)}>
                  <Badge variant="outline" className="mr-2">{KIND_LABEL[a.kind]}</Badge>
                  <span className={a.kind === "search" ? "underline" : ""}>{a.label}</span>
                  <span className="text-muted-foreground"> · {a.frequency === "weekly" ? "weekly" : "daily"}{a.lead_only ? " · when it leads" : ""}</span>
                </button>
                <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0" onClick={() => del.mutate(a.id)} aria-label={`Remove ${a.label}`}><Trash2 className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

function QuestionItem({ q }: { q: MarketQuestion }) {
  const qc = useQueryClient();
  const [useful, setUseful] = useState<boolean | null>(q.useful);
  const [pay, setPay] = useState<MarketQuestion["would_pay"]>(q.would_pay);
  const [note, setNote] = useState("");
  const send = useMutation({
    mutationFn: () => explorer.feedback(q.id, useful!, pay, note.trim()),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["market-questions"] }); toast.success("Thank you. This tells us what to build next."); },
    onError: (e) => toast.error(errText(e)),
  });
  const answered = q.status === "answered";
  const rated = q.useful !== null;
  return (
    <li className="py-3 space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={answered ? "default" : "outline"}>{answered ? "Answered" : q.status === "closed" ? "Closed" : "Waiting for us"}</Badge>
        <span className="text-xs text-muted-foreground">{q.created_at.slice(0, 10)}</span>
      </div>
      <p className="font-medium">{q.question}</p>
      {q.answer && <div className="rounded-md bg-muted/50 p-3 whitespace-pre-wrap">{q.answer}
        {q.answer_link && <div className="mt-2">{q.answer_link.startsWith("/") ? <Link to={q.answer_link} className="underline">Open the rounds behind this</Link> : <a href={q.answer_link} target="_blank" rel="noopener noreferrer" className="underline">Open the link</a>}</div>}
      </div>}
      {answered && !rated && (
        <div className="space-y-2 rounded-md border p-3">
          <p className="font-medium">Did this answer help?</p>
          <div className="flex gap-2">
            {[true, false].map((v) => (
              <Button key={String(v)} variant={useful === v ? "default" : "outline"} className="h-10" onClick={() => setUseful(v)}>{v ? "Yes" : "Not really"}</Button>
            ))}
          </div>
          <p className="font-medium">Would you pay for answers like this?</p>
          <div className="flex gap-2 flex-wrap">
            {(["yes", "maybe", "no"] as const).map((v) => (
              <Button key={v} variant={pay === v ? "default" : "outline"} className="h-10" onClick={() => setPay(v)}>{v === "yes" ? "Yes" : v === "maybe" ? "Maybe" : "No"}</Button>
            ))}
          </div>
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Anything we missed? (optional)" className="h-10" />
          <Button className="h-10" disabled={useful === null || send.isPending} onClick={() => send.mutate()}>Send</Button>
        </div>
      )}
      {rated && <p className="text-xs text-muted-foreground">You said: {q.useful ? "helpful" : "not helpful"}{q.would_pay ? ` · would pay: ${q.would_pay}` : ""}</p>}
    </li>
  );
}

function MyQuestions({ onAsk }: { onAsk: () => void }) {
  const { data: qs = [] } = useQuery({ queryKey: ["market-questions"], queryFn: explorer.myQuestions, staleTime: 60_000 });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold flex items-center gap-2"><MessageCircle className="h-4 w-4" /> Your questions to us</h3>
        <Button variant="outline" className="h-10" onClick={onAsk}>Ask a question</Button>
      </div>
      {qs.length === 0
        ? <p className="text-sm text-muted-foreground">Ask anything the filters can't show, like who co-invests with a fund, or what a typical seed round in Ghana looks like. A person answers.</p>
        : <ul className="divide-y">{qs.map((q) => <QuestionItem key={q.id} q={q} />)}</ul>}
    </div>
  );
}

/** Below the list: what you saved and what you asked. */
export function ExplorerYours({ f }: { f: Filters }) {
  const [ask, setAsk] = useState(false);
  return (
    <Card className="p-4 space-y-6" id="alerts" data-testid="explorer-yours">
      <SavedSearches />
      <MyQuestions onAsk={() => setAsk(true)} />
      <AskDialog open={ask} onOpenChange={setAsk} f={f} />
    </Card>
  );
}

