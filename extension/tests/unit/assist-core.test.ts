import { describe, expect, it } from "vitest";
import { countLine, ghostText, isOpenShortcut, looksLikeApplication, orderOptions, quietHost, shortcutMatches, slashAt } from "../../src/content/assist-core";

describe("// shortcuts", () => {
  it("finds // at the start or after a space", () => {
    expect(slashAt("//")).toEqual({ start: 0, query: "" });
    expect(slashAt("We are //co")).toEqual({ start: 7, query: "co" });
    expect(slashAt("line one\n//web")).toEqual({ start: 9, query: "web" });
  });
  it("ignores links and text after the shortcut", () => {
    expect(slashAt("https://")).toBeNull();
    expect(slashAt("see https://x")).toBeNull();
    expect(slashAt("//co and more")).toBeNull();
    expect(slashAt("a/b//")).toBeNull();
  });
  it("matches codes first, then words of the label", () => {
    expect(shortcutMatches("co")[0].code).toBe("co");
    expect(shortcutMatches("w").map((s) => s.code).slice(0, 2)).toEqual(["write", "web"]);
    expect(shortcutMatches("amount").map((s) => s.code)).toEqual(["ask"]);
    expect(shortcutMatches("").length).toBeGreaterThan(10);
    expect(shortcutMatches("zzz")).toEqual([]);
  });
});

describe("is this an application?", () => {
  const p = { host: "fund.example", path: "/apply", title: "Apply to the Seed Programme", headings: "", questions: 5, long: 2 };
  it("yes for a funder's application page", () => expect(looksLikeApplication(p)).toBe(true));
  it("yes for a form-only site with one question", () => {
    expect(looksLikeApplication({ ...p, host: "airtable.com", path: "/appX/shrY", title: "", questions: 1, long: 0 })).toBe(true);
    expect(looksLikeApplication({ ...p, host: "docs.google.com", path: "/forms/d/e/x/viewform", title: "", questions: 1, long: 0 })).toBe(true);
  });
  it("no for a newsletter box or a login", () => {
    expect(looksLikeApplication({ ...p, path: "/", title: "Blog", questions: 1, long: 0 })).toBe(false);
    expect(looksLikeApplication({ ...p, path: "/contact", title: "Contact us", questions: 3, long: 1 })).toBe(false);
  });
  it("no on email, chat, documents and code", () => {
    expect(quietHost("mail.google.com")).toBe(true);
    expect(looksLikeApplication({ ...p, host: "github.com" })).toBe(false);
    expect(looksLikeApplication({ ...p, host: "docs.google.com", path: "/document/d/x/edit" })).toBe(false);
  });
  it("yes for a long form without the words", () => {
    expect(looksLikeApplication({ ...p, path: "/x", title: "Form", questions: 8, long: 3 })).toBe(true);
  });
});

describe("options", () => {
  const o = [{ style: "short" }, { style: "proof" }, { style: "story" }];
  it("keeps MyGee's order with no picks", () => expect(orderOptions(o, {}).map((x) => x.style)).toEqual(["short", "proof", "story"]));
  it("puts the founder's favourite first", () => expect(orderOptions(o, { story: 3, proof: 1 }).map((x) => x.style)).toEqual(["story", "proof", "short"]));
  it("says how long each one is", () => {
    expect(countLine(120, 700, { words: 150, chars: null })).toBe("120 of 150 words");
    expect(countLine(60, 410, { words: null, chars: 500 })).toBe("410 of 500 characters");
    expect(countLine(1, 5, { words: null, chars: null })).toBe("1 word");
  });
});

describe("ghost text", () => {
  it("shows one sure value in an empty box", () => expect(ghostText("", ["Acme Ltd"])).toBe("Acme Ltd"));
  it("not when typed, unsure or too long", () => {
    expect(ghostText("A", ["Acme"])).toBeNull();
    expect(ghostText("", ["Acme", "ACME Inc"])).toBeNull();
    expect(ghostText("", ["x".repeat(300)])).toBeNull();
  });
});

describe("Alt+Shift+G", () => {
  it("opens MyGee's card", () => {
    expect(isOpenShortcut({ key: "G", altKey: true, shiftKey: true })).toBe(true);
    expect(isOpenShortcut({ key: "g", altKey: false, shiftKey: true })).toBe(false);
  });
  it("ignores autofill's keydown events, which have no key", () => {
    expect(isOpenShortcut({ altKey: false, shiftKey: false })).toBe(false);
    expect(isOpenShortcut({ key: undefined, altKey: true, shiftKey: true })).toBe(false);
    expect(isOpenShortcut({ key: null, altKey: true, shiftKey: true })).toBe(false);
  });
});
