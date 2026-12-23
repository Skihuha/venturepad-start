// The content script runs inside founders' pages. It builds MyGee's UI from DOM nodes
// and textContent only, so no page or server text can ever become markup there.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = join(__dirname, "../../src/content");
const files = readdirSync(dir).filter((f) => f.endsWith(".ts"));

describe("content script safety", () => {
  it.each(files)("%s builds no markup from strings", (f) => {
    const src = readFileSync(join(dir, f), "utf8");
    expect(src).not.toMatch(/\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|document\.write\(/);
  });
  it("MyGee's layer is in the top layer", () => {
    const src = readFileSync(join(dir, "inline.ts"), "utf8");
    expect(src).toContain('setAttribute("popover", "manual")');
    expect(src).toContain("showPopover()");
  });
});
