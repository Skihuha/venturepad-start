// ── Investor questions: ask about the page you're on, get answers with sources ──
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock, FileText, Loader2, Lock, PenLine, Send, User } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { dataroom, RoomError, type Question } from "@/lib/dataroom";

export interface QaContext { file_id: string; page_no: number | null; title: string }

const sourceLabel = (q: Question) =>
  q.answer_source === "founder" ? { icon: User, text: "Answered by the founder" }
  : q.answer_source === "answer_bank" ? { icon: User, text: "From the founder's answers" }
  : { icon: FileText, text: "Written automatically from the founder's documents, so check the cited pages. The founder has been told about your question" };

export function QaPanel({ who, aiEnabled, questions = true, comments = false, context, onJump }: {
  who: { token: string; vt: string };
  aiEnabled: boolean;
  questions?: boolean;
  comments?: boolean;
  context: QaContext | null;
  onJump: (fileId: string, page: number) => void;
}) {
  const [mode, setMode] = useState<"question" | "comment">(questions ? "question" : "comment");
  const [list, setList] = useState<Question[] | null>(null);
  const [text, setText] = useState("");
  const [useCtx, setUseCtx] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    dataroom.questions(who).then((r) => setList(r.questions)).catch(() => setList((l) => l ?? []));
  }, [who]);

  useEffect(() => {
    load();
    const t = window.setInterval(load, 45_000); // founder answers show up without a reload
    return () => window.clearInterval(t);
  }, [load]);

  const ask = async (e: { preventDefault(): void }) => {
    e.preventDefault();
    const body = text.trim();
    if (body.length < 3) return;
    setBusy(true); setError(null);
    try {
      const ctx = useCtx ? context : null;
      const { question } = mode === "comment"
        ? await dataroom.comment(who, body, ctx?.file_id ?? null, ctx?.page_no ?? null)
        : await dataroom.ask(who, body, ctx?.file_id ?? null, ctx?.page_no ?? null);
      setList((l) => [question, ...(l ?? []).filter((q) => q.id !== question.id)]);
      setText("");
    } catch (err) {
      setError(err instanceof RoomError ? err.message : "Couldn't send your question.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full flex flex-col">
      <form onSubmit={ask} className="p-3 border-b border-border/50 space-y-2 shrink-0">
        {questions && comments && (
          <div className="flex gap-1 text-xs">
            {(["question", "comment"] as const).map((m) => (
              <button aria-pressed={mode === m} key={m} type="button" onClick={() => setMode(m)}
                className={mode === m ? "px-2 py-0.5 rounded bg-primary/10 text-primary font-medium" : "px-2 py-0.5 rounded text-muted-foreground hover:text-foreground"}>
                {m === "question" ? "Ask a question" : "Leave a comment"}
              </button>
            ))}
          </div>
        )}
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={mode === "comment" ? "Your comment on this page (only the founder sees it)…" : "Ask the founder anything about these documents…"}
          rows={3}
          maxLength={1000}
          className="text-sm resize-none"
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) ask(e); }}
        />
        {context && (
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
            <input type="checkbox" checked={useCtx} onChange={(e) => setUseCtx(e.target.checked)} />
            About <span className="font-medium text-foreground truncate">{context.title}{context.page_no ? `, page ${context.page_no}` : ""}</span>
          </label>
        )}
        {error && <p className="text-xs text-destructive">{error}</p>}
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground leading-tight">
            {mode === "comment" ? "Comments go privately to the founder." : aiEnabled ? "You may get an instant answer drawn from these documents; the founder sees every question." : "The founder will answer here."}
          </p>
          <Button type="submit" size="sm" disabled={busy || text.trim().length < 3}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            <span className="ml-1">{mode === "comment" ? "Send" : "Ask"}</span>
          </Button>
        </div>
      </form>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
        {list === null && <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
        {list?.length === 0 && <p className="text-center text-xs text-muted-foreground py-6">{questions ? "No questions yet." : "No comments yet."}</p>}
        {list?.map((q) => {
          const src = q.answer ? sourceLabel(q) : null;
          if (q.kind === "comment") {
            return (
              <div key={q.id} className="rounded-lg border border-border/60 p-3 space-y-1 text-sm">
                <p className="whitespace-pre-line">{q.body}</p>
                <p className="flex items-center gap-1 text-xs text-muted-foreground"><Lock className="h-3 w-3" /> Comment, sent privately to the founder</p>
              </div>
            );
          }
          return (
            <div key={q.id} className="rounded-lg border border-border/60 p-3 space-y-2 text-sm">
              <p className="font-medium">{q.body}</p>
              {q.answer ? (
                <>
                  <p className="text-muted-foreground whitespace-pre-line">{q.answer}</p>
                  {q.citations?.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {q.citations.map((c, i) => (
                        <button key={i} onClick={() => onJump(c.file_id, c.page_no)}
                          className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs hover:bg-primary/10 hover:text-primary">
                          <FileText className="h-2.5 w-2.5" /> {c.title}, p.{c.page_no}
                        </button>
                      ))}
                    </div>
                  )}
                  {src && <p className="flex items-center gap-1 text-xs text-muted-foreground"><src.icon className="h-3 w-3" /> {src.text}</p>}
                  {q.revised_at && <p className="flex items-center gap-1 text-xs text-amber-600"><PenLine className="h-3 w-3" /> Updated by the founder {new Date(q.revised_at).toLocaleDateString()}</p>}
                </>
              ) : (
                <p className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="h-3 w-3" /> Waiting for the founder</p>
              )}
              {q.status === "answered" && q.answered_at && (
                <p className="flex items-center gap-1 text-xs text-emerald-500"><CheckCircle2 className="h-3 w-3" /> {new Date(q.answered_at).toLocaleDateString()}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
