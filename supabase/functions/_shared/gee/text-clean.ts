// ── Gee: tidying text taken out of files ────────────────────────────────────
// Designed decks often letter-space their headings ("T R A C T I O N", "T E A M").
// Taken out of the PDF, those are single letters with spaces, which neither a
// word search nor a quote check can match. Runs of four or more spaced capitals
// are joined back and split into words using the words the same text uses
// elsewhere ("S I G N E D C U S T O M E R S" → "SIGNED CUSTOMERS"); a run that
// can't be split stays joined. `squash` matches text whose spacing can't be trusted.

const SPACED = /(?<![\p{L}\p{N}])(?:\p{Lu}{1,2} )(?:\p{Lu}[ ]){2,}\p{Lu}{1,2}(?![\p{L}\p{N}])/gu;

/** Words common on deck headings, for runs whose words the text doesn't repeat. */
const COMMON = ("a an and as at by for in of on or the to us we our you your why what how who where when one two three four five " +
  "all with from into over per new our team about contact thank thanks traction customers customer partners partner signed " +
  "agreement letter intent memorandum understanding market size problem solution product business model revenue unit economics " +
  "competition competitors competitor advantage ask raise raising use funds funding financials financial projections plan roadmap " +
  "milestones milestone impact vision mission go strategy growth pricing price cost costs hub hubs route routes profit profitability " +
  "scale flight flights cargo aircraft operations operator licence license licensed regulatory approval approvals what we charge " +
  "they do edge left after flying by appendix summary overview opportunity timeline next steps company partnership partnerships " +
  "strategic commercial courier express healthcare health county government services founders founder ceo cto coo cfo director " +
  "managing executive chief officer safety pilots pilot test centre center exclusive fleet data why now how it works break even line " +
  "stage seed pre series case study studies sources contact details").split(" ");

function splitRun(run: string, vocab: Set<string>): string {
  const s = run.toLowerCase();
  const n = s.length;
  // fewest words that cover the whole run; words of one letter only "a"
  const best: Array<{ count: number; prev: number } | null> = Array(n + 1).fill(null);
  best[0] = { count: 0, prev: -1 };
  for (let i = 1; i <= n; i++) {
    for (let j = Math.max(0, i - 20); j < i; j++) {
      if (!best[j]) continue;
      const w = s.slice(j, i);
      if (!vocab.has(w) || (w.length === 1 && w !== "a")) continue;
      const c = best[j]!.count + 1;
      if (!best[i] || c < best[i]!.count) best[i] = { count: c, prev: j };
    }
  }
  if (!best[n]) return run;
  const parts: string[] = [];
  for (let i = n; i > 0; i = best[i]!.prev) parts.unshift(run.slice(best[i]!.prev, i));
  return parts.join(" ");
}

/** "T R A C T I O N : S I G N E D C U S T O M E R S" → "TRACTION : SIGNED CUSTOMERS". */
export function unspace(text: string, extraWords: Iterable<string> = []): string {
  if (!text || !SPACED.test(text)) return text;
  SPACED.lastIndex = 0;
  const vocab = new Set<string>(COMMON);
  for (const w of text.toLowerCase().match(/\p{L}{2,}/gu) ?? []) vocab.add(w);
  for (const w of extraWords) vocab.add(w.toLowerCase());
  return text.replace(SPACED, (m) => splitRun(m.replace(/ /g, ""), vocab));
}

/** Letters and digits only, lower case: for matching text whose spacing can't be trusted. */
export function squash(text: string): string {
  return text.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "");
}
