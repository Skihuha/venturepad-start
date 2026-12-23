// One application question: write from the Vault, edit, check, copy, insert, save.
// Nothing reaches the page until the founder presses Insert and confirms.
import { useMemo, useRef, useState } from "react";
import { checkLimits } from "../../../../supabase/functions/_shared/gee/text";
import { api } from "../../lib/api";
import { send } from "../../lib/tabs";
import type { Funder } from "../../shared/messages";
import type { DetectedQuestion, FieldInfo, Generated, Insufficient, Warning } from "../../lib/types";
import { Busy, Confirm, ErrorBox, Notice, useAction } from "../ui";

interface InsertResult { ok: boolean; actual: string; reason?: string }
export interface FieldTarget { tabId: number; frameId: number }

const INSERT_FAIL: Record<string, string> = {
  not_found: "The answer box isn't on the page any more. Read the page again.",
  not_text: "MyGee can only fill text boxes. Copy the answer and paste it.",
  too_long: "The box allows fewer characters than this answer. Shorten it first.",
  reverted: "The page undid the change. Copy the answer and paste it instead.",
  mismatch: "The box shows different text from the answer. Check it on the page.",
};

export function AnswerCard({ q, pageField, target, applicationId, opportunityId, canAi, canPremium, onUsed, startOpen }: {
  q: DetectedQuestion; pageField?: FieldInfo; target: FieldTarget; applicationId?: string; opportunityId?: string;
  canAi: boolean; canPremium: boolean; onUsed: () => void; startOpen?: boolean;
}) {
  const isChoice = !!pageField && (pageField.type === "radio" || pageField.type === "checkbox" || pageField.tag === "select");
  const [open, setOpen] = useState(!!startOpen);
  const [draft, setDraft] = useState("");
  const [result, setResult] = useState<Generated | null>(null);
  const [missing, setMissing] = useState<Insufficient | null>(null);
  const [warnings, setWarnings] = useState<Warning[]>([]);
  const [instruction, setInstruction] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [funder, setFunder] = useState<Funder | null>(null);
  const [inserted, setInserted] = useState<InsertResult | null>(null);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const abort = useRef<AbortController | null>(null);

  const field = { maxlength: q.limits.maxlength, char_limit: q.limits.character_limit, word_limit: q.limits.word_limit };
  const counts = useMemo(() => checkLimits(draft, { char_limit: field.char_limit, word_limit: field.word_limit, maxlength: field.maxlength }), [draft, field.char_limit, field.word_limit, field.maxlength]);

  const gen = useAction(async (opts: { reuse?: string; instruction?: string } = {}) => {
    abort.current?.abort();
    abort.current = new AbortController();
    setMissing(null); setInserted(null); setSaved(false);
    const r = await api.generate({
      question: q.question, help: q.help ?? "", field, application_id: applicationId, opportunity_id: opportunityId,
      reuse_memory_id: opts.reuse, instruction: opts.instruction || undefined, page_url: (await chrome.tabs.get(target.tabId).catch(() => null))?.url,
    }, abort.current.signal);
    onUsed();
    if (r.status === "insufficient_information") { setMissing(r); return; }
    setResult(r); setDraft(r.generated_answer); setWarnings(r.verification_warnings);
  });
  const check = useAction(async () => {
    const v = await api.validate({ answer: draft, question: q.question, help: q.help ?? "", field });
    setWarnings(v.verification_warnings);
  });
  /** Before Insert: which site the text goes to, and whether VenturePrep knows the funder. */
  const askInsert = async () => {
    setConfirming(true);
    setFunder(null);
    try {
      const tab = await chrome.tabs.get(target.tabId);
      let page = tab.url ?? "";
      let top: string | undefined;
      if (target.frameId) {
        const [res] = await chrome.scripting.executeScript({ target: { tabId: target.tabId, frameIds: [target.frameId] }, func: () => location.href });
        top = page; page = String(res?.result ?? page);
      }
      if (page) setFunder((await api.funder(page, top)).funder);
    } catch { /* the confirmation still works without it */ }
  };
  const insert = useAction(async () => {
    setConfirming(false);
    const r = await send<InsertResult>(target, { type: "gee:insert", field_id: q.field_id, text: draft });
    setInserted(r);
    await api.insertLog({ answer_id: result?.answer_id, application_id: applicationId, field_id: q.field_id, answer_text: draft, matched: r.ok }).catch(() => undefined);
  });
  const save = useAction(async () => {
    await api.saveMemory({ question: q.question, answer: draft, application_id: applicationId, answer_id: result?.answer_id });
    setSaved(true);
  });
  const show = useAction(async () => { await send(target, { type: "gee:highlight", field_id: q.field_id }); });

  const copy = async () => { await navigator.clipboard.writeText(draft); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  const limitLine = [q.limits.character_limit ? `${q.limits.character_limit} characters` : "", q.limits.word_limit ? `${q.limits.word_limit} words` : ""].filter(Boolean).join(" · ");
  const fresh = q.memory_matches.find((m) => !m.outdated);

  return (
    <div className="q col" data-field={q.field_id}>
      <div className="spread">
        <strong style={{ fontSize: 14 }}>{q.question}</strong>
        <button className="link" onClick={() => show.run()} aria-label={`Show "${q.question}" on the page`}>Show</button>
      </div>
      <div className="row">
        {q.required && <span className="pill">Required</span>}
        {limitLine && <span className="pill">Limit: {limitLine}</span>}
        {q.vault_ready ? <span className="pill good">Vault has this</span> : <span className="pill warn">Vault is missing {q.missing.map((m) => m.label.toLowerCase()).join(", ")}</span>}
        {q.conflicts.length > 0 && <span className="pill bad">Vault disagrees on {q.conflicts.join(", ")}</span>}
      </div>
      {isChoice && <ChoicePicker field={pageField!} target={target} />}
      {!isChoice && !q.can_write && <p className="muted">MyGee doesn't write this kind of field (files, emails or contact details). Fill it in yourself.</p>}

      {!isChoice && q.can_write && !open && <button className="btn ghost" onClick={() => setOpen(true)}>Write this answer</button>}

      {!isChoice && q.can_write && open && (
        <div className="col">
          {!result && !gen.busy && (
            <div className="row">
              {fresh && <button className="btn ghost" disabled={!canPremium} onClick={() => gen.run({ reuse: fresh.id })}>Use my saved answer (free)</button>}
              <button className="btn primary" disabled={!canAi} onClick={() => gen.run()}>Write from my Vault (1 use)</button>
            </div>
          )}
          {gen.busy && (
            <div className="row"><Busy label="MyGee is writing from your Vault…" /><button className="link" onClick={() => abort.current?.abort()}>Cancel</button></div>
          )}
          <ErrorBox error={gen.error} onRetry={() => gen.run()} />

          {missing && (
            <Notice tone="warn">
              <p>{missing.message}</p>
              {missing.missing_information.length > 0 && <ul className="plain">{missing.missing_information.map((m) => <li key={m.key}>• {m.label}</li>)}</ul>}
              <AddFacts asks={missing.ask_founder} onAdded={() => gen.run()} canPremium={canPremium} />
            </Notice>
          )}

          {result && (
            <>
              {result.language && result.language !== "en" && <p className="small">Written in {({ fr: "French", pt: "Portuguese", sw: "Swahili", ar: "Arabic" } as const)[result.language]}, the language of this form.</p>}
              {result.kind === "reused" && <Notice tone="good">This is your saved answer. It still fits, and the facts behind it haven't changed. No use was charged.</Notice>}
              <label className="field">Your answer (edit freely)
                <textarea value={draft} onChange={(e) => { setDraft(e.target.value); setInserted(null); setSaved(false); }} aria-describedby={`c-${q.field_id}`} />
              </label>
              <div id={`c-${q.field_id}`} className="spread">
                <span className={`counter ${counts.within_limit ? "" : "over"}`}>
                  {counts.character_count}{field.char_limit ? `/${field.char_limit}` : ""} characters · {counts.word_count}{field.word_limit ? `/${field.word_limit}` : ""} words
                </span>
                <span className="muted small">Spaces and line breaks count.</span>
              </div>
              {!counts.within_limit && <Notice tone="bad">This is over the limit. Shorten it before inserting.</Notice>}

              {warnings.length > 0 && (
                <Notice tone="warn">
                  <strong>Check before you use it</strong>
                  <ul className="plain">{warnings.map((w, i) => <li key={i}>• {w.message}{w.detail ? ` (${w.detail})` : ""}</li>)}</ul>
                </Notice>
              )}
              {result.missing_information.length > 0 && (
                <p className="muted">Not in your Vault, so MyGee left it out: {result.missing_information.join("; ")}.</p>
              )}
              {(result.gaps ?? []).map((g, i) => <Notice key={i} tone="info">{g}</Notice>)}
              {result.vault_sources.length > 0 && (
                <details>
                  <summary className="muted" style={{ cursor: "pointer", minHeight: 32 }}>From your Vault ({result.vault_sources.length})</summary>
                  <ul className="plain">{result.vault_sources.map((s) => (
                    <li key={s.fact_id}>{s.label}: {s.value}{s.from ? ` · from ${s.from}` : ""}{s.outdated ? " (may be out of date)" : ""}{s.verification !== "verified" ? " · not verified" : ""}</li>
                  ))}</ul>
                </details>
              )}

              <div className="row">
                <button className="btn primary" disabled={!draft.trim() || !counts.within_limit || insert.busy} onClick={askInsert}>Insert into the form</button>
                <button className="btn ghost" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
                <button className="btn ghost" disabled={!canPremium || check.busy} onClick={() => check.run()}>{check.busy ? "Checking…" : "Check again"}</button>
              </div>
              <ErrorBox error={insert.error ?? check.error} />
              {inserted && (inserted.ok
                ? <Notice tone="good">Inserted. Check it on the page. MyGee doesn't submit forms: submit it yourself when you're ready.</Notice>
                : <Notice tone="bad">{INSERT_FAIL[inserted.reason ?? ""] ?? "MyGee couldn't put the answer in. Copy and paste it instead."}</Notice>)}

              <div className="row">
                <input type="text" value={instruction} onChange={(e) => setInstruction(e.target.value.slice(0, 300))} placeholder="Ask for a change (e.g. shorter, mention our pilot)" aria-label="What to change" style={{ flex: 1, minWidth: 160 }} />
                <button className="btn ghost" disabled={!canAi || gen.busy} onClick={() => gen.run({ instruction })}>Rewrite (1 use)</button>
              </div>
              <div className="row">
                <button className="btn ghost" disabled={!canPremium || saved || save.busy || !draft.trim()} onClick={() => save.run()}>{saved ? "Saved to my answers" : "Save to my answers"}</button>
              </div>
              <ErrorBox error={save.error} />
            </>
          )}
        </div>
      )}

      {confirming && (
        <Confirm title="Insert this answer?" confirmLabel="Insert" onConfirm={() => insert.run()} onCancel={() => setConfirming(false)}>
          <p className="muted">MyGee will put this text into "{q.question.slice(0, 80)}". It replaces what's in the box now. MyGee won't submit the form.</p>
          {funder && <Notice tone={funder.status === "unknown" ? "warn" : "info"}><span data-funder={funder.status}>Goes into: {funder.destination}. {funder.note}</span></Notice>}
          <div className="card tight" style={{ whiteSpace: "pre-wrap", maxHeight: 200, overflow: "auto", fontSize: 13 }}>{draft}</div>
        </Confirm>
      )}
    </div>
  );
}

function AddFacts({ asks, onAdded, canPremium }: { asks: Array<{ key: string; prompt: string }>; onAdded: () => void; canPremium: boolean }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const add = useAction(async () => {
    for (const a of asks) {
      const v = (values[a.key] ?? "").trim();
      if (v) await api.addFact({ key: a.key, value: v });
    }
    onAdded();
  });
  if (!asks.length) return <p className="small">Add it in your Founder Vault on VenturePrep, then try again.</p>;
  return (
    <form className="col" onSubmit={(e) => { e.preventDefault(); add.run(); }}>
      <p className="small">Tell MyGee here. It's saved to your Vault as something you said (not verified), with today's date.</p>
      {asks.map((a) => (
        <label key={a.key} className="field">{a.prompt}
          <input type="text" value={values[a.key] ?? ""} onChange={(e) => setValues({ ...values, [a.key]: e.target.value.slice(0, 500) })} />
        </label>
      ))}
      <button className="btn" disabled={!canPremium || add.busy || !Object.values(values).some((v) => v.trim())}>Save and write the answer</button>
      <ErrorBox error={add.error} />
    </form>
  );
}

/** A choice question: the founder taps the option; MyGee selects it in the form. Free, no AI. */
function ChoicePicker({ field, target }: { field: FieldInfo; target: FieldTarget }) {
  const [options, setOptions] = useState<string[]>(field.options);
  const [ticked, setTicked] = useState<string[]>([]);
  const [done, setDone] = useState<InsertResult | null>(null);
  const multi = field.type === "checkbox";
  const load = useAction(async () => {
    const o = await send<string[]>(target, { type: "gee:options", field_id: field.field_id });
    if (!o.length) throw new Error("MyGee couldn't see the options. Open the list on the page and choose there.");
    setOptions(o);
  });
  const choose = useAction(async (values: string[]) => {
    setDone(await send<InsertResult>(target, { type: "gee:choose", field_id: field.field_id, values }));
  });
  if (!options.length) return (
    <div className="col">
      <button className="btn ghost" disabled={load.busy} onClick={() => load.run()}>{load.busy ? "Opening the list…" : "Show the options"}</button>
      <ErrorBox error={load.error} />
    </div>
  );
  return (
    <div className="col">
      <p className="muted small">{multi ? "Tick what applies, then MyGee ticks them in the form." : "Tap your answer and MyGee selects it in the form."}</p>
      <div className="row" style={{ flexWrap: "wrap" }}>
        {options.map((o) => multi
          ? <label key={o} className="pill choice"><input type="checkbox" checked={ticked.includes(o)} onChange={(e) => setTicked((t) => e.target.checked ? [...t, o] : t.filter((x) => x !== o))} /> {o}</label>
          : <button key={o} className="btn ghost" disabled={choose.busy} onClick={() => choose.run([o])}>{o}</button>)}
      </div>
      {multi && <button className="btn primary" disabled={!ticked.length || choose.busy} onClick={() => choose.run(ticked)}>Tick these in the form</button>}
      {done && (done.ok
        ? <Notice tone="good">Selected in the form: {done.actual}. Check it on the page.</Notice>
        : <Notice tone="warn">MyGee couldn't select that{done.actual ? ` (the form shows ${done.actual})` : ""}. Choose it on the page yourself.</Notice>)}
      <ErrorBox error={choose.error} />
    </div>
  );
}
