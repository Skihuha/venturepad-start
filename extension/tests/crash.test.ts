import { describe, it, expect } from "vitest";
import { isGeeError } from "../src/content/crash";

const base = "chrome-extension://abc/";
describe("content crashes: only MyGee's own errors are caught", () => {
  it("catches errors thrown from MyGee's script", () => {
    expect(isGeeError("chrome-extension://abc/content.js", undefined, base)).toBe(true);
    expect(isGeeError(undefined, "TypeError: x\n    at f (chrome-extension://abc/content.js:1:2)", base)).toBe(true);
  });
  it("leaves the page's own errors alone", () => {
    expect(isGeeError("https://site.com/app.js", "TypeError: x\n    at g (https://site.com/app.js:3:4)", base)).toBe(false);
    expect(isGeeError(undefined, undefined, base)).toBe(false);
    expect(isGeeError("chrome-extension://other/x.js", undefined, base)).toBe(false);
  });
});
