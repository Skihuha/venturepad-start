// ── Investor questions inbox + reusable answer bank ──────────────────────────
import { useCallback, useEffect, useState } from "react";
import { BookOpen, CheckCircle2, EyeOff, Loader2, MessageSquare, Pencil, Plus, Trash2, User, CommentCheck, CommentEdit, FileText } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  addToBank, answerQuestion, approveDraft, deleteBank, listBank, listQuestions, setQuestionStatus, updateBank,
  type BankEntry, type Question, type Share, type VaultDoc,
} from "@/lib/vault-api";
import { EmptyState, docTitle, errMsg, timeAgo } from "./common";
import { whoFor } from "./LinksPanel";

export function QuestionsPanel({ shares, docs, focusShareId, onCount }: {
  shares: Share[]; docs: VaultDoc[]; focusShareId: string | null; onCount?: (open: number) => void;
}) {
  const [view, setView] = useState<"inbox" | "bank">("inbox");
  const [list, setList] = useState<Question[] | null>(null);
  const [filter, setFilter] = useState<"open" | "all">("open");
  const load = useCallback(() => listQuestions().then((q) => { setList(q); onCount?.(q.filter((x) => x.status === "open" || x.status === "ai_draft").length); }).catch(() => setList([])), [onCount]);
  useEffect(() => { void load(); }, [load]);

  const shareById = new Map(shares.map((s) => [s.id, s]));
  const docName = (id: string | null) => { const d = id ? docs.find((x) => x.id === id) : null; return d ? docTitle(d) : null; };
  const shown = (list ?? []).filter((q) => q.status !== "hidden" && (filter === "all" || q.status === "open" || q.status === "ai_draft" || q.status === "ai_answered"))
    .sort((a, b) => Number(b.share_id === focusShareId) - Number(a.share_id === focusShareId));

  return (
    <div className="space-y-4">
      <div className="flex gap-1">
        <Button size="sm" variant={view === "inbox" ? "default" : "ghost"} onClick={() => setView("inbox")}><MessageSquare className="h-3.5 w-3.5 mr-1" /> Questions</Button>
        <Button size="sm" variant={view === "bank" ? "default" : "ghost"} onClick={() => setView("bank")}><BookOpen className="h-3.5 w-3.5 mr-1" /> Answer bank</Button>
      </div>
      {view === "bank" ? <Bank /> : (
        <>
          <div className="flex items-center gap-2 text-xs">
            <button className={cn(filter === "open" ? "font-semibold" : "text-muted-foreground")} onClick={() => setFilter("open")}>Needs you</button>
            <span className="text-muted-foreground">·</span>
            <button className={cn(filter === "all" ? "font-semibold" : "text-muted-foreground")} onClick={() => setFilter("all")}>All</button>
          </div>
          {list === null ? <div className="py-10 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div>
            : shown.length === 0 ? <EmptyState icon={MessageSquare} title={filter === "open" ? "You're all caught up" : "No questions yet"}
              body="Investors can ask from inside any link with questions turned on. Every answer you save can be reused." />
            : shown.map((q) => <QuestionCard key={q.id} q={q} share={shareById.get(q.share_id)} docName={docName(q.file_id)} highlight={q.share_id === focusShareId} onDone={load} />)}
        </>
      )}
    </div>
  );
}

function QuestionCard({ q, share, docName, highlight, onDone }: { q: Question; share?: Share; docName: string | null; highlight: boolean; onDone: () => void }) {
  const { toast } = useToast();
  const [text, setText] = useState(q.status === "ai_answered" ? q.answer ?? "" : q.status === "ai_draft" ? q.draft_answer ?? "" : "");
  const [bank, setBank] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(q.status === "open" && q.kind !== "comment");
  const approve = async () => {
    setBusy(true);
    try { await approveDraft(q); toast({ title: "Approved", description: "The investor now sees the answer." }); onDone(); }
    catch (e) { toast({ variant: "destructive", title: "Couldn't approve", description: errMsg(e) }); }
    finally { setBusy(false); }
  };
  if (q.kind === "comment") {
    return (
      <Card className={cn("p-4 space-y-1", highlight && "border-primary/40")}>
        <p className="text-xs text-muted-foreground flex items-center gap-1">
          <MessageSquare className="h-3 w-3" /> Comment from {q.viewer_name || q.viewer_email || (share ? whoFor(share) : "your reviewer")} · {timeAgo(q.created_at)}
          {docName ? ` · ${docName}${q.page_no ? `, page ${q.page_no}` : ""}` : ""}
        </p>
        <p className="text-sm whitespace-pre-line">{q.body}</p>
        <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground" onClick={() => setQuestionStatus(q.id, "hidden").then(onDone)}>
          <CheckCircle2 className="h-3 w-3 mr-1" /> Done
        </Button>
      </Card>
    );
  }

  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { await answerQuestion(q, text.trim(), bank); toast({ title: "Answer sent", description: "The investor sees it in the room." }); onDone(); }
    catch (e) { toast({ variant: "destructive", title: "Couldn't save the answer", description: errMsg(e) }); }
    finally { setBusy(false); }
  };
  const hide = async () => { try { await setQuestionStatus(q.id, "hidden"); onDone(); } catch (e) { toast({ variant: "destructive", title: errMsg(e) }); } };

  return (
    <Card className={cn("p-4 space-y-2", highlight && "border-primary/40")}>
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">{q.body}</p>
          <p className="text-xs text-muted-foreground">
            {q.viewer_name || q.viewer_email || (share ? whoFor(share) : "Investor")} · {timeAgo(q.created_at)}
            {docName ? ` · ${docName}${q.page_no ? `, page ${q.page_no}` : ""}` : ""}
          </p>
        </div>
        {q.status === "open" && <Badge variant="outline" className="text-xs border-amber-500/40 text-amber-500">Needs answer</Badge>}
        {q.status === "ai_answered" && <Badge variant="outline" className="text-xs gap-1"><CommentCheck className="h-3 w-3" /> Answered by MyGee</Badge>}
        {q.status === "ai_draft" && <Badge variant="outline" className="text-xs gap-1 border-amber-500/40 text-amber-500"><CommentEdit className="h-3 w-3" /> MyGee's draft: approve?</Badge>}
        {q.revised_at && <Badge variant="outline" className="text-xs">Corrected</Badge>}
        {q.status === "answered" && <Badge variant="outline" className="text-xs gap-1 border-emerald-500/40 text-emerald-500"><CheckCircle2 className="h-3 w-3" /> Answered</Badge>}
      </div>
      {q.answer && !editing && (
        <div className="rounded-md bg-muted/50 p-2.5 text-sm space-y-1">
          <p className="text-xs text-muted-foreground flex items-center gap-1">{q.answer_source === "founder" ? <><User className="h-3 w-3" /> Your answer</> : <><CommentCheck className="h-3 w-3" /> Answer they saw</>}</p>
          <p className="whitespace-pre-line">{q.answer}</p>
        </div>
      )}
      {q.status === "ai_draft" && !editing && (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2.5 text-sm space-y-2">
          <p className="text-xs text-muted-foreground flex items-center gap-1"><FileText className="h-3 w-3" /> Drafted from your documents. The investor sees nothing until you approve.</p>
          <p className="whitespace-pre-line">{q.draft_answer}</p>
          {q.citations?.length > 0 && <p className="text-xs text-muted-foreground">Sources: {q.citations.map((c) => `${c.title ?? "document"} p.${c.page_no}`).join(", ")}</p>}
          <div className="flex gap-2">
            <Button size="sm" onClick={approve} disabled={busy}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}Approve</Button>
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}><Pencil className="h-3 w-3 mr-1" /> Edit first</Button>
          </div>
        </div>
      )}
      {editing ? (
        <div className="space-y-2">
          <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Your answer…" className="text-sm" />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={send} disabled={busy || !text.trim()}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}Send answer</Button>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><input type="checkbox" checked={bank} onChange={(e) => setBank(e.target.checked)} /> Save to answer bank</label>
            {q.status !== "open" && <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>}
            <Button size="sm" variant="ghost" className="ml-auto text-muted-foreground" onClick={hide}><EyeOff className="h-3.5 w-3.5 mr-1" /> Hide</Button>
          </div>
        </div>
      ) : q.status !== "ai_draft" && (
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEditing(true)}>
          <Pencil className="h-3 w-3 mr-1" /> {q.status === "ai_answered" ? "Confirm or correct" : "Edit answer"}
        </Button>
      )}
    </Card>
  );
}

function Bank() {
  const { toast } = useToast();
  const [list, setList] = useState<BankEntry[] | null>(null);
  const [draft, setDraft] = useState<{ id?: string; question: string; answer: string } | null>(null);
  const load = useCallback(() => listBank().then(setList).catch(() => setList([])), []);
  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (!draft?.question.trim() || !draft.answer.trim()) return;
    try {
      if (draft.id) await updateBank(draft.id, { question: draft.question.trim(), answer: draft.answer.trim() });
      else await addToBank(draft.question.trim(), draft.answer.trim());
      setDraft(null); await load();
    } catch (e) { toast({ variant: "destructive", title: errMsg(e) }); }
  };
  const del = async (id: string) => { try { await deleteBank(id); await load(); } catch (e) { toast({ variant: "destructive", title: errMsg(e) }); } };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Answers here are reused: MyGee answers repeat questions with your exact words, and you never write the same answer twice.</p>
        <Button size="sm" onClick={() => setDraft({ question: "", answer: "" })}><Plus className="h-3.5 w-3.5 mr-1" /> Add</Button>
      </div>
      {draft && (
        <Card className="p-3 space-y-2">
          <Input value={draft.question} onChange={(e) => setDraft({ ...draft, question: e.target.value })} placeholder="Question (e.g. What's your CAC payback?)" />
          <Textarea rows={3} value={draft.answer} onChange={(e) => setDraft({ ...draft, answer: e.target.value })} placeholder="Answer" />
          <div className="flex gap-2"><Button size="sm" onClick={save}>Save</Button><Button size="sm" variant="ghost" onClick={() => setDraft(null)}>Cancel</Button></div>
        </Card>
      )}
      {list === null ? <div className="py-6 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div>
        : list.length === 0 && !draft ? <p className="text-sm text-muted-foreground text-center py-6">Empty. Answers you save from questions land here.</p>
        : list.map((b) => (
          <div key={b.id} className="rounded-lg border border-border/60 p-3 text-sm">
            <div className="flex items-start gap-2">
              <p className="font-medium flex-1">{b.question}</p>
              <Button aria-label="Edit this answer" size="icon" variant="ghost" className="h-7 w-7" onClick={() => setDraft({ id: b.id, question: b.question, answer: b.answer })}><Pencil className="h-3.5 w-3.5" /></Button>
              <Button aria-label="Delete this answer" size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => del(b.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
            </div>
            <p className="text-muted-foreground whitespace-pre-line mt-1">{b.answer}</p>
          </div>
        ))}
    </div>
  );
}
