import { useState } from "react";
import type { Analysis as A, CriterionResult } from "../../lib/types";
import { fmtDate, MyGee, Notice, openSite } from "../ui";
import { DataRoom } from "./DataRoom";
import { googleReminderUrl, reminderIcs } from "../../lib/remind";
import { DeadlineDrawing } from "./Drawings";

const ELIG: Record<string, [string, string]> = {
  eligible: ["good", "You look eligible"], not_eligible: ["bad", "You don't look eligible"], unclear: ["warn", "Eligibility unclear"],
};
const DOC_TONE: Record<string, string> = { available: "good", outdated: "warn", expired: "bad", unreadable: "warn", missing: "bad" };
const DOC_LABEL: Record<string, string> = { available: "In your Vault", outdated: "Out of date", expired: "Expired", unreadable: "Can't be read", missing: "Missing" };

function hostOf(url: string): string {
  try { return new URL(url).host; } catch { return url; }
}

function Criteria({ title, items, tone }: { title: string; items: CriterionResult[]; tone: string }) {
  if (!items.length) return null;
  return (
    <div className="col">
      <h3>{title}</h3>
      <ul className="plain">{items.map((c, i) => (
        <li key={i}><span className={`pill ${tone}`}>{c.hard ? "Must" : "Nice"}</span> {c.text}<br /><span className="muted small">{c.reason}</span></li>
      ))}</ul>
    </div>
  );
}

/** The call is saved when MyGee checks it (Your applications, and the deadlines on VenturePrep Home);
 *  this says so, and puts a reminder in the founder's own calendar. */
function SavedCall({ a }: { a: A }) {
  const call = { name: a.name, organisation: a.organisation, deadline: a.deadline ?? "", url: a.sources?.find((s) => s.type === "page")?.url ?? null };
  const google = a.deadline ? googleReminderUrl(call) : null;
  const ics = () => {
    const text = reminderIcs(call);
    if (!text) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "text/calendar" }));
    link.download = `${a.name.replace(/[^\w ]+/g, "").trim().slice(0, 40) || "deadline"} reminder.ics`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  };
  return (
    <div className="card col" data-gee="saved-call">
      <p><strong>Saved.</strong> <span className="muted small">It's in Your applications here and in the deadlines on your VenturePrep Home.</span></p>
      <DeadlineDrawing deadline={a.deadline} />
      {google ? (
        <>
          <p className="muted small">Remind me 3 days before it closes:</p>
          <div className="row">
            <a className="btn ghost" href={google} target="_blank" rel="noopener">Google Calendar</a>
            <button className="btn ghost" onClick={ics}>Other calendar (.ics)</button>
          </div>
        </>
      ) : !a.deadline ? <p className="muted small">No deadline on this page, so there's nothing to remind you of yet.</p> : null}
    </div>
  );
}

export function AnalysisView({ a, canPremium }: { a: A; canPremium: boolean }) {
  const [room, setRoom] = useState(false);
  const [tone, label] = ELIG[a.eligibility.status] ?? ["", a.eligibility.status];
  const missingDocs = a.required_documents.filter((d) => d.status !== "available");

  return (
    <div className="col">
      <MyGee>
        {a.eligibility.status === "not_eligible"
          ? "I checked this against your Vault. At least one must-have rule doesn't match. Details below."
          : a.eligibility.status === "eligible"
            ? `I checked this against your Vault. You meet the rules I could check; your fit score is ${a.fit_assessment.score} out of 100.`
            : "I checked this against your Vault. Some rules need facts your Vault doesn't have yet."}
      </MyGee>
      {a.cached && <p className="muted small">From your last check of this page (nothing changed since). No use was charged.</p>}
      <div className="card col">
        <h2>{a.name}</h2>
        {a.organisation && <p className="muted">{a.organisation}</p>}
        {a.summary && <p>{a.summary}</p>}
        <div className="row">
          {a.amount && <span className="pill">{a.amount}</span>}
          {a.deadline && <span className={`pill ${a.deadline_passed ? "bad" : ""}`}>Deadline {fmtDate(a.deadline)}{a.deadline_passed ? " (passed)" : ""}</span>}
          {!a.deadline && <span className="pill warn">No deadline found</span>}
          <span className="pill">Confidence: {a.confidence}</span>
        </div>
        {a.vault_coverage?.thin && a.vault_coverage.message && <Notice tone="warn">{a.vault_coverage.message}</Notice>}
        {!a.vault_coverage?.thin && a.vault_coverage?.basis && <p className="muted small">{a.vault_coverage.basis}</p>}
        {a.deadline_passed && <Notice tone="bad">The deadline on this page has passed. Check with the funder before spending time on it.</Notice>}
        {a.page_instructions_ignored && <Notice tone="warn">This page contains instructions aimed at automated tools. MyGee's eligibility check and score come from its own rules and your Vault, not from the page; read the summary with care.</Notice>}
      </div>

      <SavedCall a={a} />

      <div className="card col">
        <div className="spread"><span className={`pill ${tone}`}>{label}</span><span className="score" aria-label={`Fit ${a.fit_assessment.score} out of 100`}>{a.fit_assessment.score}<span className="muted small">/100</span></span></div>
        <p className="muted small">{a.fit_assessment.meaning}</p>
        <ul className="plain">{a.fit_assessment.breakdown.map((b) => <li key={b.part}>{b.part}: <strong>{b.points}/{b.out_of}</strong> <span className="muted small">{b.why}</span></li>)}</ul>
        <Criteria title="Doesn't match" items={a.eligibility.unmatched_criteria} tone="bad" />
        <Criteria title="MyGee couldn't check" items={a.eligibility.unknown_criteria} tone="warn" />
        <Criteria title="Matches" items={a.eligibility.matched_criteria} tone="good" />
        {a.sources && a.sources.length > 0 && (
          <details className="small">
            <summary>What MyGee used</summary>
            <ul className="plain">
              {a.sources.map((s, i) => s.type === "page"
                ? <li key={i}>This page{s.url ? <span className="muted"> ({hostOf(s.url)})</span> : null}</li>
                : <li key={i}>{s.label ?? "A fact"}{s.from ? <span className="muted"> · from {s.from}</span> : null}{s.verification && s.verification !== "verified" ? <span className="muted"> (not verified)</span> : null}</li>)}
              {a.vault_coverage && <li className="muted">{a.vault_coverage.facts} Vault fact{a.vault_coverage.facts === 1 ? "" : "s"}{a.vault_coverage.from_documents ? ` (${a.vault_coverage.from_documents} read from your files)` : ""} and {a.vault_coverage.documents} document{a.vault_coverage.documents === 1 ? "" : "s"} were available.</li>}
            </ul>
          </details>
        )}
        {a.missing_information.length > 0 && <Notice tone="info"><strong>Add to your Vault to check these:</strong> {a.missing_information.join("; ")}</Notice>}
        {a.fit_assessment.recommendations.length > 0 && (
          <div className="col"><h3>What would help</h3><ul className="plain">{a.fit_assessment.recommendations.map((r, i) => <li key={i}>• {r}</li>)}</ul></div>
        )}
      </div>

      {(a.vault_conflicts.length > 0 || a.conflicting_statements.length > 0) && (
        <Notice tone="warn">
          {a.vault_conflicts.map((c) => <p key={c.key}>Your Vault has different values for {c.label.toLowerCase()}: {c.values.map((v) => v.value).join(" vs ")}. Fix it in your Vault so answers stay consistent.</p>)}
          {a.conflicting_statements.map((s, i) => <p key={i}>The page contradicts itself: {s}</p>)}
        </Notice>
      )}

      <div className="card col">
        <h3>Documents</h3>
        {a.required_documents.length === 0 && <p className="muted">The page doesn't ask for specific documents.</p>}
        <ul className="plain">{a.required_documents.map((d, i) => (
          <li key={i}>
            <span className={`pill ${DOC_TONE[d.status]}`}>{DOC_LABEL[d.status]}</span> {d.label}{d.mandatory ? "" : " (optional)"}
            {d.files[0] && <span className="muted small"> · {d.files[0].title}{d.files[0].dated ? `, ${fmtDate(d.files[0].dated)}` : ""}</span>}
            <br /><span className="muted small">{d.advice}</span>
          </li>
        ))}</ul>
        {missingDocs.length > 0 && <button className="btn ghost" onClick={() => openSite("/project")}>Add documents to my Vault</button>}
        <p className="muted small">{a.attachments.data_room_link_suitable
          ? "This application accepts links, so a Data Room link can carry your documents."
          : "The page doesn't say links are accepted. Upload files unless the funder says a link is fine."}</p>
        {!room && <button className="btn" disabled={!canPremium} onClick={() => setRoom(true)}>Make a Data Room for this</button>}
      </div>
      {room && <DataRoom opportunityId={a.opportunity_id} name={a.name} suggested={a.required_documents.flatMap((d) => d.status === "available" ? d.files.map((f) => f.id) : [])} />}
    </div>
  );
}
