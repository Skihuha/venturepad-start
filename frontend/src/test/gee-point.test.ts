import { describe, it, expect, beforeEach } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { anchorFor, resolvePoint, pageKey, wantsBrowserMenu, isTyping, cardPosition } from "@/lib/gee-point";
import { GEE_ANCHORS } from "@/content/gee-anchors";
import { ALL_FEATURES as FEATURES } from "@/lib/feature-registry";

const has = (k: string) => k in GEE_ANCHORS;

describe("Ask MyGee about this: finding the part", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <section data-testid="readiness-score"><div><span id="deep">72</span></div></section>
      <div data-testid="not-listed"><b id="orphan">x</b></div>
      <nav><a id="tab" data-testid="tab-home" data-tour="m-tab-home" href="/dashboard">Home</a></nav>
      <div data-gee="deck-health" data-testid="something-else"><i id="own">!</i></div>
      <p id="para">Some text</p><input id="field" /><img id="pic" alt="" />`;
  });
  it("walks up to the nearest part with notes", () => {
    expect(anchorFor(document.getElementById("deep"), has)?.key).toBe("readiness-score");
  });
  it("reads data-tour when the test name has no notes", () => {
    expect(anchorFor(document.getElementById("tab"), has)?.key).toBe("m-tab-home");
  });
  it("data-gee wins over the test name", () => {
    expect(anchorFor(document.getElementById("own"), has)?.key).toBe("deck-health");
  });
  it("falls back to the page's own notes", () => {
    expect(resolvePoint(document.getElementById("orphan"), "/deck/review", has)).toEqual({ key: "page:deck-doctor", el: null });
    expect(resolvePoint(document.getElementById("orphan"), "/dashboard", has).key).toBe("page:home");
    expect(resolvePoint(null, "/account/settings", has).key).toBe("page:general");
    expect(pageKey("/term-sheet")).toBe("page:deal-room");
  });
});

describe("Ask MyGee about this: the browser's own menu stays where it's needed", () => {
  beforeEach(() => { document.body.innerHTML = `<a id="l" href="/x"><span id="in">link</span></a><input id="f" /><img id="i" alt="" /><p id="p">text</p>`; });
  const el = (id: string) => document.getElementById(id);
  it("links, fields and images keep the browser menu", () => {
    for (const id of ["in", "f", "i"]) expect(wantsBrowserMenu(el(id), { shiftKey: false, selectedText: "" })).toBe(true);
  });
  it("Shift and selected text keep the browser menu", () => {
    expect(wantsBrowserMenu(el("p"), { shiftKey: true, selectedText: "" })).toBe(true);
    expect(wantsBrowserMenu(el("p"), { shiftKey: false, selectedText: "copy me" })).toBe(true);
  });
  it("anything else gets MyGee's menu", () => {
    expect(wantsBrowserMenu(el("p"), { shiftKey: false, selectedText: "  " })).toBe(false);
  });
  it("? types a question mark in fields", () => {
    expect(isTyping(el("f"))).toBe(true);
    expect(isTyping(el("p"))).toBe(false);
  });
});

describe("Ask MyGee about this: the card stays on screen", () => {
  const view = { width: 1000, height: 800 }, card = { width: 320, height: 200 };
  it("goes under the part when it fits, above when it doesn't", () => {
    expect(cardPosition({ top: 100, bottom: 140, left: 400, width: 100 }, view, card).top).toBe(150);
    expect(cardPosition({ top: 650, bottom: 700, left: 400, width: 100 }, view, card).top).toBe(440);
  });
  it("never leaves the window sideways", () => {
    expect(cardPosition({ top: 100, bottom: 140, left: 980, width: 20 }, view, card).left).toBe(670);
    expect(cardPosition({ top: 100, bottom: 140, left: 0, width: 20 }, view, card).left).toBe(10);
  });
});

// Every part MyGee has notes on must exist in the app, so the notes can't drift from the screens.
function sourceText(dir: string): string {
  return readdirSync(dir).map((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? sourceText(p) : /\.tsx?$/.test(n) ? readFileSync(p, "utf8") : "";
  }).join("\n");
}

describe("MyGee's notes", () => {
  const src = sourceText(join(__dirname, ".."));
  const navKeys = new Set(FEATURES.map((f) => `nav-${f.key}`));
  it("name only parts that exist", () => {
    const missing = Object.keys(GEE_ANCHORS).filter((k) => {
      if (k.startsWith("page:")) return false;
      // desktop menu items are named nav-<feature key>, or nav-<key> for advisor and investor menus
      if (k.startsWith("nav-")) return !navKeys.has(k) && !src.includes(`data-tour="${k}"`) && !src.includes(`key: "${k.slice(4)}"`) && !["nav-my-panel", "nav-insights"].includes(k);
      if (k.startsWith("m-tab-")) return !src.includes(`testId="${k.slice(2)}"`) && !["m-tab-funding", "m-tab-market", "m-tab-investors", "m-tab-deals", "m-tab-trends"].includes(k);
      return !new RegExp(`data-(testid|tour|gee)="${k}"`).test(src);
    });
    expect(missing).toEqual([]);
  });
  it("are short, say MyGee correctly and link inside the app", () => {
    for (const [k, a] of Object.entries(GEE_ANCHORS)) {
      expect(a.title.length, k).toBeGreaterThan(0);
      expect(a.what.length, k).toBeLessThanOrEqual(260);
      expect(`${a.title} ${a.what}`, k).not.toMatch(/\bVee\b|\bG\b/);
      if (a.href) expect(a.href.startsWith("/"), k).toBe(true);
    }
  });
});
