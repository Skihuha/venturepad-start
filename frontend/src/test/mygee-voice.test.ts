// MyGee's name and voice (config/g-persona.ts): the old name never comes back, and
// people-facing copy says "your co-founder", never "AI". Code comments don't count.
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { veeGuestAnswer } from "@/lib/vee";

const REPO = resolve(__dirname, "../../..");
const ROOTS = ["frontend/src", "extension/src"];
/** Notices about where data goes, and pages only admins see, may say AI. */
const MAY_SAY_AI = /config\/g-persona\.ts$|pages\/(PrivacyPage|TermsPage|DataRoomPrivacyPage|Admin\w+)\.tsx$|components\/admin\//;
/** "AI" as a startup sector, or a constant, isn't about MyGee. */
const SECTOR = /AI & [Dd]ata|AI \/ ML|const AI =|timeoutMs: AI/g;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === "test" || n === "node_modules" ? [] : files(p);
    return /\.tsx?$/.test(n) ? [p] : [];
  });
}
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
const all = ROOTS.flatMap((r) => files(join(REPO, r))).map((p) => ({ p: relative(REPO, p), t: stripComments(readFileSync(p, "utf8")) }));
const hits = (re: RegExp, skip?: RegExp) => all.filter((f) => !skip?.test(f.p)).flatMap((f) =>
  f.t.split("\n").filter((l) => re.test(l.replace(SECTOR, ""))).map((l) => `${f.p}: ${l.trim().slice(0, 140)}`));

describe("MyGee's name and voice", () => {
  it("reads the source", () => expect(all.length).toBeGreaterThan(200));
  it("is never called Gee, Vee or a scout", () => {
    expect(hits(/(?<![\w-])(Gee|Vee)(?!\w)|[Ff]undraising scout/)).toEqual([]);
  });
  it("copy never says AI", () => {
    expect(hits(/\bAI\b|[Aa]rtificial intelligence/, MAY_SAY_AI)).toEqual([]);
  });
  it("asked directly, never claims to be human", () => {
    for (const q of ["Are you a real person?", "are you AI", "am I talking to a human"]) {
      expect(veeGuestAnswer(q).reply).toMatch(/not a human/);
    }
  });
});
