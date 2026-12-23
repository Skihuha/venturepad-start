// ── MyGee: when to ask founders what they think of MyGee's answers ──
/** Inserted answers at which MyGee asks how its answers are (once each). */
export const ASK_AT = [5, 25, 75] as const;

/** Which ask is due: the round (1, 2, 3) once `inserted` answers reach its mark and the
 *  founder has given fewer replies than that, else 0. The extension shows each round once
 *  (a skipped round is not asked again until the next mark). */
export function feedbackRound(inserted: number, replies: number): number {
  let round = 0;
  ASK_AT.forEach((n, i) => { if (inserted >= n && replies <= i) round = i + 1; });
  return round;
}
