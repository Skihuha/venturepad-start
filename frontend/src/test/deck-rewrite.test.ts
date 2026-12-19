import { describe, expect, it } from "vitest";
import { fitNow, reMark, sheetDoc, type Change, type Geometry } from "@/lib/deck-rewrite";
import { buildRequests, presentationId, toModel, type Presentation } from "@/lib/gslides";

const geo = (text: string, extra: Partial<Geometry> = {}): Geometry => ({
  width: 4_000_000, font: "Calibri", sizePt: 18, bold: false, bolds: [false, true], styles: 2, wrap: true,
  role: "body", text, plain: text, max_lines: null, ...extra,
});

describe("reMark", () => {
  it("puts the founder's emphasis back where the same words remain", () => {
    expect(reMark("Revenue grew {1}40%{/1} a month", "Paid revenue grew 40% a month")).toBe("Paid revenue grew {1}40%{/1} a month");
  });
  it("leaves the edit alone when the emphasised words are gone", () => {
    expect(reMark("Revenue grew {1}40%{/1}", "Revenue doubled")).toBe("Revenue doubled");
  });
});

describe("fitNow", () => {
  it("accepts a line that fits and refuses one that needs more lines", () => {
    const g = geo("Short line about the market");
    expect(fitNow(g, "A short line about the market")?.ok).toBe(true);
    expect(fitNow(g, "A much longer line about the market ".repeat(8))?.ok).toBe(false);
  });
  it("uses the line limit when the server gave one", () => {
    const g = geo("x", { max_lines: 1 });
    expect(fitNow(g, "Fits")).toMatchObject({ ok: true, lines: 1, max: 1 });
  });
  it("is null without geometry", () => {
    expect(fitNow(undefined, "x")).toBeNull();
  });
});

describe("sheetDoc", () => {
  it("lists kept changes with the founder's edit and skips rejected ones", () => {
    const base = { kind: "text", box: "s1:2", para: 0, why: "", finding: null, lines: 1, max_lines: 2, fill: 0.5, flags: [], sources: [], status: "ok" };
    const changes = [
      { ...base, id: "a", slide: 1, before: "Old one", after: "New one" },
      { ...base, id: "b", slide: 2, before: "Old two", after: "New two" },
    ] as unknown as Change[];
    const html = sheetDoc("Deck", changes, { a: { id: "a", status: "edited", text: "Mine <b>" }, b: { id: "b", status: "rejected" } } as never);
    expect(html).toContain("Mine &lt;b&gt;");
    expect(html).not.toContain("New two");
  });
});

const pres: Presentation = {
  presentationId: "p1",
  pageSize: { width: { magnitude: 9144000, unit: "EMU" }, height: { magnitude: 5143500, unit: "EMU" } },
  slides: [{
    objectId: "sl1",
    pageElements: [{
      objectId: "t1",
      size: { width: { magnitude: 6000000, unit: "EMU" }, height: { magnitude: 800000, unit: "EMU" } },
      transform: { scaleX: 1, scaleY: 1, translateX: 400000, translateY: 300000, unit: "EMU" },
      shape: { placeholder: { type: "TITLE" }, text: { textElements: [
        { startIndex: 0, endIndex: 20, paragraphMarker: {} },
        { startIndex: 0, endIndex: 11, textRun: { content: "We grew by ", style: { fontSize: { magnitude: 32, unit: "PT" } } } },
        { startIndex: 11, endIndex: 14, textRun: { content: "40%", style: { bold: true, fontSize: { magnitude: 32, unit: "PT" } } } },
        { startIndex: 14, endIndex: 20, textRun: { content: " fast\n", style: { fontSize: { magnitude: 32, unit: "PT" } } } },
      ] } },
    }],
  }],
};

describe("Google Slides", () => {
  it("reads a presentation id from a link", () => {
    expect(presentationId("https://docs.google.com/presentation/d/1AbCdEfGhIjKlMnOp_qr/edit")).toBe("1AbCdEfGhIjKlMnOp_qr");
    expect(presentationId("not a link")).toBeNull();
  });
  it("turns a presentation into the rewrite model with style markers", () => {
    const g = toModel(pres);
    const box = g.model.slides[0].boxes[0];
    expect(box.role).toBe("title");
    expect(box.paras[0].text).toBe("We grew by {1}40%{/1} fast");
    expect(box.paras[0].sizePt).toBe(32);
    expect(g.refs["s1:t1/0"]).toMatchObject({ objectId: "t1", start: 0, end: 20 });
  });
  it("replaces only the paragraph's text and restyles each span", () => {
    const g = toModel(pres);
    const reqs = buildRequests(g.refs, [{ box: "s1:t1", para: 0, text: "Paid users grew {1}40%{/1}" }]) as Array<Record<string, any>>;
    expect(reqs[0].deleteText.textRange).toMatchObject({ startIndex: 0, endIndex: 19 });
    expect(reqs[1].insertText).toMatchObject({ objectId: "t1", insertionIndex: 0, text: "Paid users grew 40%" });
    const bold = reqs.find((r) => r.updateTextStyle?.style?.bold);
    expect(bold.updateTextStyle.textRange).toMatchObject({ startIndex: 16, endIndex: 19 });
  });
});
