// ── "Put it in your calendar" ───────────────────────────────────────────────
// The last onboarding screen, and Home's "Add pitch practice" link. Founders get
// Pitch Simulator practice (3 times a week by default; twice or once a week if
// they prefer); investors a weekly deal review; accelerators a cohort check-in;
// advisors office hours. The slot is saved on the user's goal row and added to
// the calendar by the user (Google Calendar link or an .ics file). Optional.
import { useState } from "react";
import { CalendarPlus, Download } from "@/components/icons";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { Chip } from "@/components/onboarding/parts";
import { G_ONBOARD as C } from "@/content/g-copy";
import { SLOT, savePractice, type Audience } from "@/lib/role-goals";
import { googleSlotUrl, slotIcs, slotText, DAY_SHORT } from "@/lib/practice";
import { downloadIcs } from "@/lib/ics";
import { trackEvent } from "@/lib/funnel";

const FOUNDER_OPTIONS = [
  { key: "3", label: "3 times a week", days: [1, 3, 5] },
  { key: "2", label: "Twice a week", days: [2, 4] },
  { key: "1", label: "Once a week", days: [6] },
];

export function PracticeStep({ audience, userId, onDone }: { audience: Audience | "founder"; userId: string; onDone: () => void }) {
  const slot = SLOT[audience];
  const [days, setDays] = useState<number[]>(slot.days);
  const [time, setTime] = useState(slot.time);
  const [saved, setSaved] = useState<string | null>(null);
  const table = audience === "founder" ? "founder_goals" : "user_goals";
  const origin = typeof window !== "undefined" ? window.location.origin : "https://ventureprep.africa";
  const s = { title: slot.title, details: C.practiceDetails[audience], url: `${origin}${slot.href}`, days, time, minutes: slot.minutes };
  const valid = days.length > 0 && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);

  const keep = async (how: "google" | "ics") => {
    if (!valid) return;
    trackEvent("practice_slot", { audience, days: days.length, how });
    try { await savePractice(table, userId, days, time); } catch { /* the calendar still works */ }
    setSaved(slotText(days, time));
    if (how === "ics") downloadIcs("ventureprep-practice", slotIcs(s, `practice-${userId}`));
  };

  return (
    <div data-testid="onboard-practice">
      <GSpeechBubble message={C.practiceQ[audience]} className="g-rise" testId="onboard-practice-q" announce />
      {audience === "founder" ? (
        <>
          <p className="mt-4 text-sm font-semibold">{C.practiceHow}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {FOUNDER_OPTIONS.map((o) => (
              <Chip key={o.key} label={o.label} selected={days.join() === o.days.join()} onClick={() => setDays(o.days)} />
            ))}
          </div>
        </>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Day">
          {[1, 2, 3, 4, 5].map((d) => <Chip key={d} label={DAY_SHORT[d]} selected={days.includes(d)} onClick={() => setDays([d])} />)}
        </div>
      )}
      <label className="mt-4 flex items-center gap-3 text-sm font-semibold">
        {C.practiceAt}
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} step={900}
          className="h-11 rounded-full border border-border bg-background px-4 text-base sm:text-sm" />
      </label>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <a href={valid ? googleSlotUrl(s) : undefined} target="_blank" rel="noopener noreferrer" onClick={() => void keep("google")}
          aria-disabled={!valid} data-testid="practice-google"
          className="min-h-[48px] rounded-full bg-primary text-primary-foreground font-semibold inline-flex items-center justify-center gap-2 px-4 aria-disabled:opacity-50">
          <CalendarPlus className="h-5 w-5" /> {C.practiceGoogle}
        </a>
        <button type="button" onClick={() => void keep("ics")} disabled={!valid} data-testid="practice-ics"
          className="min-h-[48px] rounded-full border border-border font-semibold inline-flex items-center justify-center gap-2 px-4 disabled:opacity-50">
          <Download className="h-4 w-4" /> {C.practiceIcs}
        </button>
      </div>
      {saved && <p className="mt-3 text-sm text-muted-foreground" role="status">{C.practiceSaved(saved)}</p>}
      <button type="button" onClick={onDone} data-testid="practice-done"
        className="mt-4 w-full min-h-[44px] text-sm font-semibold text-muted-foreground hover:text-foreground">
        {saved ? C.practiceDone : C.practiceSkip}
      </button>
    </div>
  );
}
