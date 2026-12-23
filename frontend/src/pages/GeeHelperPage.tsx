// ── Application helper: MyGee on the website ───────────────────────────────────
// Paste the questions from an application form; MyGee drafts each answer from the
// founder's own Vault (same API, free uses and saved answers as the Chrome extension).
// Nothing is submitted anywhere: the founder copies each answer into the form.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Check, Copy, FileText, Loader2, Save, Vault } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { geeWeb, GeeWebError, limitsIn, splitQuestions, type GeeDraft, type GeeSuggestion } from "@/lib/gee-web";
import { humanDetail, isNetworkError, NETWORK_MESSAGE } from "@/lib/human-error";
import { trackEvent } from "@/lib/funnel";

const PAGE = 20;
type Row = { q: string; suggestion?: GeeSuggestion; draft?: GeeDraft; text?: string; busy?: boolean; error?: string; saved?: boolean; copied?: boolean };

function message(e: unknown): string {
  if (e instanceof GeeWebError) return e.status === 0 ? NETWORK_MESSAGE : humanDetail(e.message, e.status);
  if (isNetworkError(e)) return NETWORK_MESSAGE;
  return humanDetail("", 500);
}

export default function GeeHelperPage() {
  const [pasted, setPasted] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [shown, setShown] = useState(PAGE);
  const ent = useQuery({ queryKey: ["gee-web-ent"], queryFn: geeWeb.entitlements, staleTime: 30_000, retry: false });

  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function start() {
    const qs = splitQuestions(pasted);
    setRows(qs.map((q) => ({ q })));
    setShown(PAGE);
    // free: what's already in the Vault or saved answers, before any draft is written
    for (let i = 0; i < qs.length; i++) {
      geeWeb.suggest(qs[i]).then((s) => set(i, { suggestion: s })).catch(() => undefined);
    }
  }

  async function draft(i: number, reuse?: string) {
    const r = rows[i];
    set(i, { busy: true, error: undefined });
    try {
      const d = await geeWeb.draft(r.q, { reuse_memory_id: reuse, ...limitsIn(r.q) });
      set(i, { busy: false, draft: d, text: d.generated_answer ?? "" });
      trackEvent("gee_web_draft", { status: d.status, kind: d.kind ?? null });
      ent.refetch();
    } catch (e) {
      set(i, { busy: false, error: message(e) });
    }
  }

  async function save(i: number) {
    const r = rows[i];
    if (!r.text?.trim()) return;
    set(i, { busy: true, error: undefined });
    try {
      await geeWeb.save(r.q, r.text, r.draft?.answer_id);
      set(i, { busy: false, saved: true });
    } catch (e) {
      set(i, { busy: false, error: message(e) });
    }
  }

  async function copy(i: number) {
    try { await navigator.clipboard.writeText(rows[i].text ?? ""); set(i, { copied: true }); setTimeout(() => set(i, { copied: false }), 2000); } catch { /* clipboard blocked */ }
  }

  const e = ent.data;
  const left = e?.state === "free" ? e.free?.remaining : e?.state === "active" ? e.uses?.remaining : 0;

  return (
    <div className="max-w-3xl mx-auto w-full px-4 py-6 space-y-6" data-testid="gee-helper">
      <header className="space-y-2">
        <h1 className="text-2xl md:text-3xl font-bold">Application helper</h1>
        <p className="text-muted-foreground">Paste the questions from a grant or accelerator form. MyGee drafts each answer from your own Founder Vault, never from made-up facts. You check each one and copy it into the form yourself.</p>
        {e && (
          <p className="text-sm" data-testid="gee-helper-uses">
            {e.state === "free" || e.state === "active"
              ? <>MyGee answers left: <strong>{left}</strong>. Saved answers you reuse are free.</>
              : <span className="text-amber-700 dark:text-amber-300">{e.message}</span>}
            {" "}<Link to="/credits" className="underline">Packages</Link>
          </p>
        )}
        {ent.error && <p className="text-sm text-destructive">{message(ent.error)}</p>}
      </header>

      <Card className="p-4 space-y-3">
        <label htmlFor="gee-questions" className="font-medium">The form's questions, one per line</label>
        <Textarea id="gee-questions" rows={6} value={pasted} onChange={(ev) => setPasted(ev.target.value)}
          placeholder={"What problem does your startup solve? (max 200 words)\nHow much are you raising, and what for?\nDescribe your traction so far."} />
        <div className="flex flex-wrap gap-2 items-center">
          <Button className="h-11" onClick={start} disabled={splitQuestions(pasted).length === 0} data-testid="gee-helper-start">Find answers</Button>
          <Button asChild variant="outline" className="h-11 gap-1"><Link to="/project"><Vault className="h-4 w-4" /> Founder Vault</Link></Button>
          <span className="text-xs text-muted-foreground">Up to 30 questions. Limits like "200 words" are read from the question.</span>
        </div>
      </Card>

      {rows.slice(0, shown).map((r, i) => {
        const s = r.suggestion;
        return (
          <Card key={i} className="p-4 space-y-3" data-testid="gee-helper-row">
            <div className="font-medium flex gap-2"><FileText className="h-4 w-4 mt-1 shrink-0" />{r.q}</div>
            {s?.direct && !r.draft && (
              <p className="text-sm">From your Vault: <strong>{s.direct.values[0].value}</strong> <span className="text-muted-foreground">({s.direct.values[0].from})</span></p>
            )}
            {s?.saved && !r.draft && (
              <div className="text-sm rounded-md border p-3 space-y-2 bg-emerald-500/5">
                <div className="flex items-center gap-2"><Badge variant="outline">Saved answer</Badge><span className="text-muted-foreground">for "{s.saved.question}"</span></div>
                <p className="line-clamp-3 whitespace-pre-wrap">{s.saved.answer}</p>
                <Button size="sm" variant="outline" className="h-10" disabled={r.busy} onClick={() => draft(i, s.saved!.id)}>Use it (free if it still fits)</Button>
              </div>
            )}
            {s && !s.can_draft && !r.draft && (
              <p className="text-sm text-muted-foreground">Your Vault doesn't cover this yet{s.missing.length ? `: ${s.missing.slice(0, 3).join(", ")}` : ""}. Add it in Founder Vault, or answer this one yourself.</p>
            )}
            {!r.draft && (
              <Button className="h-10" disabled={r.busy || (s ? !s.can_draft : false)} onClick={() => draft(i)} data-testid="gee-helper-draft">
                {r.busy ? <><Loader2 className="h-4 w-4 animate-spin mr-1" /> Writing…</> : "Draft with MyGee"}
              </Button>
            )}
            {r.draft?.status === "insufficient_information" && <p className="text-sm text-muted-foreground">{r.draft.message}</p>}
            {r.draft?.status === "ready" && (
              <div className="space-y-2">
                {r.draft.kind === "reused" && <Badge variant="outline" className="border-emerald-500/50">Your saved answer, no use charged</Badge>}
                <Textarea rows={6} value={r.text} onChange={(ev) => set(i, { text: ev.target.value, saved: false })} aria-label="Answer" />
                <p className="text-xs text-muted-foreground">
                  {Array.from(r.text ?? "").length} characters · {(r.text ?? "").trim().split(/\s+/).filter(Boolean).length} words
                  {r.draft.character_limit ? ` · limit ${r.draft.character_limit} characters` : ""}{r.draft.word_limit ? ` · limit ${r.draft.word_limit} words` : ""}
                </p>
                {!!r.draft.missing_information?.length && (
                  <p className="text-sm text-amber-700 dark:text-amber-300">Fill in the [brackets]: {r.draft.missing_information.map((m) => (typeof m === "string" ? m : m.label)).slice(0, 3).join("; ")}</p>
                )}
                {!!r.draft.verification_warnings?.length && (
                  <p className="text-sm text-amber-700 dark:text-amber-300">Check before using: {r.draft.verification_warnings.map((w) => (typeof w === "string" ? w : w.message ?? w.sentence ?? "")).filter(Boolean).slice(0, 2).join(" ")}</p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" className="h-10 gap-1" onClick={() => copy(i)}>{r.copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{r.copied ? "Copied" : "Copy"}</Button>
                  <Button variant="outline" className="h-10 gap-1" disabled={r.busy || r.saved} onClick={() => save(i)}><Save className="h-4 w-4" />{r.saved ? "Saved for next time" : "Save for next time"}</Button>
                </div>
              </div>
            )}
            {r.error && <p className="text-sm text-destructive">{r.error}</p>}
          </Card>
        );
      })}
      {rows.length > shown && (
        <Button variant="outline" className="w-full h-11" onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, rows.length - shown)} more</Button>
      )}
    </div>
  );
}
