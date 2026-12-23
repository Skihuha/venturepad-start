// ── Your wishes for answers: what MyGee always does (or avoids) when it writes ──
// Set from the question MyGee asks after a few answers, or here. Read by the server before
// every answer; MyGee still never writes anything the founder's files don't back.
import { useState } from "react";
import { api } from "../../lib/api";
import { FEEDBACK_REASONS, type FeedbackReason } from "../../shared/messages";
import { Busy, ErrorBox, Notice, useAction } from "../ui";

export function Wishes() {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [reasons, setReasons] = useState<Set<FeedbackReason>>(new Set());
  const [text, setText] = useState("");
  const [saved, setSaved] = useState(false);
  const load = useAction(async () => {
    const w = await api.wishes();
    setReasons(new Set(w.reasons.filter((r) => r !== "wrong_facts")));
    setText(w.wishes ?? "");
    setLoaded(true);
  });
  const save = useAction(async () => {
    await api.putWishes({ reasons: [...reasons], wishes: text.trim() });
    setSaved(true);
  });
  const toggle = (k: FeedbackReason) => {
    setSaved(false);
    setReasons((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  };
  return (
    <details className="card" data-gee="wishes" onToggle={(e) => {
      const o = (e.currentTarget as HTMLDetailsElement).open;
      setOpen(o);
      if (o && !loaded) void load.run();
    }}>
      <summary>Your wishes for answers</summary>
      {open && (
        <div className="col" style={{ marginTop: 8 }}>
          {load.busy && <Busy label="Loading…" />}
          <ErrorBox error={load.error} onRetry={() => void load.run()} />
          {loaded && (
            <>
              <p className="muted small">MyGee follows these in every answer it writes for you. It still only writes what your files back.</p>
              <div className="chips" role="group" aria-label="Every answer should">
                {FEEDBACK_REASONS.filter((r) => r.key !== "wrong_facts").map((r) => (
                  <button key={r.key} type="button" className="btn ghost chip" aria-pressed={reasons.has(r.key)} data-reason={r.key} onClick={() => toggle(r.key)}>
                    {WISH_LABEL[r.key]}
                  </button>
                ))}
              </div>
              <label className="muted small" htmlFor="gee-wishes">Always include or avoid</label>
              <textarea id="gee-wishes" maxLength={600} style={{ minHeight: 80 }} value={text}
                placeholder="e.g. Always mention our pilot with Kisumu County. Don't use the word &quot;innovative&quot;."
                onChange={(e) => { setText(e.target.value); setSaved(false); }} />
              <div className="spread">
                <button className="btn" disabled={save.busy} onClick={() => void save.run()}>{save.busy ? "Saving…" : "Save"}</button>
                <span className="muted small">{text.length}/600</span>
              </div>
              {saved && <Notice tone="good">Saved. MyGee's next answers follow this.</Notice>}
              <ErrorBox error={save.error} />
            </>
          )}
        </div>
      )}
    </details>
  );
}

/** The wish each reason stands for, worded as what MyGee should do. */
const WISH_LABEL: Record<FeedbackReason, string> = {
  generic: "Be specific",
  off_topic: "Stick to the question",
  missing_key_point: "Lead with my strongest point",
  wrong_facts: "Check facts",
  too_long: "Keep it short",
  too_short: "Use the room",
  not_my_voice: "Sound like me",
};
