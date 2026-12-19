import { assert, assertEquals } from "jsr:@std/assert@1";
import { charsPerLine, EMU_PER_PT, fits, fontKey, measure, wrap } from "./text-fit.ts";

const IN = 914400;

Deno.test("fonts: Office names map to their metric twins; unknown stays unknown", () => {
  assertEquals(fontKey("Calibri"), "carlito");
  assertEquals(fontKey("Calibri Light"), "carlito");
  assertEquals(fontKey("Arial"), "liberation sans");
  assertEquals(fontKey("Montserrat SemiBold"), "montserrat");
  assertEquals(fontKey("Century Gothic"), null);
});

Deno.test("measure: wider fonts measure wider, bold wider than regular", () => {
  const t = "Farmers wait two months to get paid";
  const cal = measure(t, { font: "Calibri", sizePt: 20 });
  const ari = measure(t, { font: "Arial", sizePt: 20 });
  const mon = measure(t, { font: "Montserrat", sizePt: 20 });
  assert(cal < ari && ari < mon, `${cal} ${ari} ${mon}`);
  assert(measure(t, { font: "Arial", sizePt: 20, bold: true }) > ari);
  // unknown fonts are measured on the wide side
  assert(measure(t, { font: "Century Gothic", sizePt: 20 }) >= mon * 0.99);
  // size scales linearly
  assertEquals(Math.round(measure("abc", { font: "Arial", sizePt: 40 })), Math.round(2 * measure("abc", { font: "Arial", sizePt: 20 })));
});

Deno.test("wrap: greedy lines, hard breaks, long words", () => {
  const f = { font: "Arial", sizePt: 18 };
  assertEquals(wrap([{ text: "short" }], f, 3 * IN).lines, 1);
  assertEquals(wrap([{ text: "one\ntwo" }], f, 3 * IN).lines, 2);
  const long = wrap([{ text: "Farmers wait sixty days to be paid for their crop after harvest every season" }], f, 3 * IN);
  assert(long.lines >= 3, String(long.lines));
  assert(long.lineWidths.every((w) => w <= 3 * IN + 1));
  assert(wrap([{ text: "Supercalifragilisticexpialidocious" }], f, 1 * IN).lines >= 2);
  assertEquals(wrap([{ text: "a b c d e f g h" }], f, 0.1 * IN, false).lines, 1, "no wrap: one line");
});

Deno.test("fits: same lines ok, an extra line refused, a wider no-wrap line refused", () => {
  const box = { width: 4 * IN, wrap: true, font: "Calibri", sizePt: 32 };
  const old = [{ text: "Middlemen take a big cut of the price" }];
  assert(fits(old, [{ text: "Middlemen keep 30% of the price" }], box).ok);
  const r = fits(old, [{ text: "Middlemen and brokers keep around thirty percent of the final price farmers get" }], box);
  assert(!r.ok);
  assertEquals(r.reason, "more_lines");
  const nowrap = { width: 2 * IN, wrap: false, font: "Arial", sizePt: 54, bold: true };
  assert(fits([{ text: "60 days" }], [{ text: "61 days" }], nowrap).ok);
  assertEquals(fits([{ text: "60 days" }], [{ text: "sixty long days" }], nowrap).reason, "too_wide");
});

Deno.test("charsPerLine: plausible", () => {
  const n = charsPerLine({ width: 9 * IN, wrap: true, font: "Calibri", sizePt: 32 });
  assert(n > 35 && n < 60, String(n));
  assertEquals(EMU_PER_PT, 12700);
});
