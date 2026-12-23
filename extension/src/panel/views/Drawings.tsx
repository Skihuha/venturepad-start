// ── MyGee draws it (side panel) ────────────────────────────────────────────────
// Hand-drawn cards from real data only: a fund's record (who it backs rounds
// with, the round sizes it joins) on its own site, the days left before a
// funding call closes, and the founder's own applications as a funnel. With
// nothing to draw there is no card. Shapes in src/lib/sketch.ts; no motion.
import type { FundRecord } from "../../lib/types";
import { appFunnel, barWidths, deadlineLine, money, roughLine, roughRect } from "../../lib/sketch";
import { fmtDate, openSite } from "../ui";

const W = 300;

function Bars({ rows, label }: { rows: Array<{ name: string; n: number; note: string }>; label: string }) {
  const widths = barWidths(rows.map((r) => r.n), W - 70);
  const rowH = 34, h = rows.length * rowH;
  return (
    <svg className="sketch" viewBox={`0 0 ${W} ${h}`} role="img" aria-label={label}>
      {rows.map((r, i) => {
        const y = i * rowH;
        return (
          <g key={r.name}>
            <text x={0} y={y + 11} className="sk-label">{r.name.length > 42 ? `${r.name.slice(0, 41)}…` : r.name}</text>
            {widths[i] > 0 && <>
              <rect x={0} y={y + 16} width={widths[i]} height={12} rx={4} className="sk-fill" />
              <path d={roughRect(0, y + 16, widths[i], 12, 11 + i * 7)} className="sk-pen" />
            </>}
            <text x={widths[i] + 8} y={y + 26} className="sk-num">{r.note}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** On a fund's own site: the investors it backs rounds with most, and the sizes of rounds it joins. */
export function FundRecordDrawing({ record, slug }: { record: FundRecord | null | undefined; slug: string }) {
  if (!record || (!record.co_investors.length && !record.round_size)) return null;
  const rs = record.round_size;
  return (
    <div className="col drawing" data-gee="draw-fund">
      <p className="small"><strong>MyGee drew their record</strong> <span className="muted">from the rounds in VenturePrep's records</span></p>
      {record.co_investors.length > 0 && <>
        <p className="muted small">Who they back rounds with most</p>
        <Bars label="Investors they share the most rounds with" rows={record.co_investors.map((c) => ({ name: c.name, n: c.rounds, note: `${c.rounds} round${c.rounds === 1 ? "" : "s"}` }))} />
      </>}
      {rs && (() => {
        const lo = Math.log10(rs.p25), hi = Math.log10(rs.p75), pad = Math.max(0.25, (hi - lo) * 0.25);
        const min = lo - pad, max = hi + pad;
        const x = (v: number) => 10 + ((Math.log10(v) - min) / (max - min)) * (W - 20);
        return <>
          <p className="muted small">Round sizes they join (middle half, {rs.n} rounds with an amount)</p>
          <svg className="sketch" viewBox={`0 0 ${W} 46`} role="img" aria-label={`Middle half of rounds from ${money(rs.p25)} to ${money(rs.p75)}, typical ${money(rs.median)}`}>
            <path d={roughLine(4, 14, W - 4, 14, 41, 1)} className="sk-axis" />
            <rect x={x(rs.p25)} y={8} width={Math.max(4, x(rs.p75) - x(rs.p25))} height={12} rx={4} className="sk-fill" />
            <path d={roughRect(x(rs.p25), 8, Math.max(4, x(rs.p75) - x(rs.p25)), 12, 43)} className="sk-pen" />
            <path d={roughLine(x(rs.median), 3, x(rs.median), 25, 47, 0.8)} className="sk-mark" />
            <text x={x(rs.p25)} y={40} className="sk-num" textAnchor="middle">{money(rs.p25)}</text>
            <text x={x(rs.median)} y={40} className="sk-num sk-strong" textAnchor="middle">{money(rs.median)}</text>
            <text x={x(rs.p75)} y={40} className="sk-num" textAnchor="middle">{money(rs.p75)}</text>
          </svg>
          <p className="muted small">Typical round: <strong>{money(rs.median)}</strong>. Half fall between {money(rs.p25)} and {money(rs.p75)}.</p>
        </>;
      })()}
      <button className="link" onClick={() => openSite(`/market-intelligence/investor?slug=${encodeURIComponent(slug)}`)}>See every round on VenturePrep</button>
    </div>
  );
}

const POINT_LABEL = { today: "Today", remind: "Reminder", deadline: "Closes" } as const;

/** On a funding call: today → the reminder day → the deadline, with the days left. */
export function DeadlineDrawing({ deadline, today }: { deadline: string | null | undefined; today?: string }) {
  const line = deadlineLine(deadline, today);
  if (!line) return null;
  const x = (at: number) => 14 + at * (W - 28);
  return (
    <div className="col drawing" data-gee="draw-deadline">
      <p className="small"><strong>{line.days === 0 ? "Closes today" : `${line.days} day${line.days === 1 ? "" : "s"} left`}</strong></p>
      <svg className="sketch" viewBox={`0 0 ${W} 30`} role="img" aria-label={`From today to ${fmtDate(line.points[line.points.length - 1].day)}`}>
        <path d={roughLine(x(0), 14, x(1), 14, 61, 1.2)} className="sk-pen" />
        {line.points.map((p) => <circle key={p.key} cx={x(p.at)} cy={14} r={p.key === "deadline" ? 7 : 5} className={p.key === "deadline" ? "sk-end" : "sk-dot"} />)}
      </svg>
      <ul className="plain small">
        {line.points.map((p) => <li key={p.key}><strong>{POINT_LABEL[p.key]}</strong> <span className="muted">{fmtDate(p.day)}</span></li>)}
      </ul>
    </div>
  );
}

/** Your applications: checked → working on → submitted → successful, from the rows shown. */
export function ApplicationsDrawing({ rows, more }: { rows: Array<{ status: string; submitted_at?: string | null }>; more: boolean }) {
  if (rows.length < 2) return null;
  const f = appFunnel(rows);
  const steps = [
    { name: "Checked with MyGee", n: f.checked },
    { name: "Working on", n: f.working },
    { name: "Submitted", n: f.submitted },
    { name: "Successful", n: f.successful },
  ];
  return (
    <div className="card col drawing" data-gee="draw-applications">
      <p className="small"><strong>Where your applications are</strong> <span className="muted">{more ? `the ${rows.length} shown below` : "all of them"}</span></p>
      <Bars label="Your applications by step" rows={steps.map((s) => ({ name: s.name, n: s.n, note: String(s.n) }))} />
      {f.checked > 0 && f.submitted === 0 && <p className="muted small">None submitted yet. Open one below to pick up where you left off.</p>}
    </div>
  );
}
