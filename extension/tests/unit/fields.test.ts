import { beforeEach, describe, expect, it } from "vitest";
import { describe as describeField, fieldElement, findFields, helpFor, labelFor } from "../../src/content/fields";

const html = (s: string) => { document.body.innerHTML = s; };

describe("finding questions", () => {
  beforeEach(() => html(""));

  it("reads explicit labels, wrapped labels, aria labels and nearby text", () => {
    html(`
      <form>
        <label for="a">Describe your product *</label><textarea id="a" required></textarea>
        <label>What problem do you solve? <textarea name="b"></textarea></label>
        <span id="c-l">Who are your customers?</span><textarea aria-labelledby="c-l"></textarea>
        <div class="q"><p>How much revenue did you make last year?</p><div><input type="text" name="rev"></div></div>
      </form>`);
    const f = findFields(document);
    expect(f.map((x) => x.label)).toEqual([
      "Describe your product *", "What problem do you solve?", "Who are your customers?", "How much revenue did you make last year?",
    ]);
    expect(f[0].required).toBe(true);
  });

  it("skips search boxes, passwords, hidden and disabled fields and buttons", () => {
    html(`
      <form role="search"><input type="text" name="q" aria-label="Search"></form>
      <input type="password" aria-label="Password">
      <input type="hidden" name="csrf" value="x">
      <textarea aria-label="Hidden" style="display:none"></textarea>
      <textarea aria-label="Disabled" disabled></textarea>
      <input type="submit" value="Send">
      <textarea aria-label="Your pitch"></textarea>`);
    expect(findFields(document).map((f) => f.label)).toEqual(["Your pitch"]);
  });

  it("groups radios into one field with options, reads selects and file inputs", () => {
    html(`
      <fieldset><legend>Stage</legend>
        <label><input type="radio" name="stage" value="idea"> Idea</label>
        <label><input type="radio" name="stage" value="seed"> Seed</label>
      </fieldset>
      <label for="s">Sector</label><select id="s"><option value="">Choose</option><option>Agritech</option><option>Fintech</option></select>
      <label for="d">Upload your pitch deck</label><input id="d" type="file" style="display:none" accept=".pdf">`);
    const f = findFields(document);
    const stage = f.find((x) => x.label === "Stage")!;
    expect(stage.type).toBe("radio");
    expect(stage.options).toEqual(["Idea", "Seed"]);
    expect(f.find((x) => x.label === "Sector")!.options).toEqual(["Agritech", "Fintech"]);
    expect(f.find((x) => x.label === "Upload your pitch deck")!.accepts_file).toBe(true);
  });

  it("reads maxlength and help text including '0/500' counters", () => {
    html(`<div class="field"><label for="t">Team</label><textarea id="t" maxlength="500"></textarea><small class="hint">Max 100 words</small><span class="counter">0/500</span></div>`);
    const [f] = findFields(document);
    expect(f.maxlength).toBe(500);
    expect(f.help).toContain("Max 100 words");
    expect(helpFor(fieldElement(f.field_id)!, f.label)).toContain("0/500");
  });

  it("finds contenteditable editors once (not their inner nodes)", () => {
    html(`<label id="l">Vision</label><div contenteditable="true" aria-labelledby="l"><p>one</p><p contenteditable="true">two</p></div>`);
    const f = findFields(document);
    expect(f).toHaveLength(1);
    expect(f[0].label).toBe("Vision");
  });

  it("keeps the same id for the same element across reads", () => {
    html(`<textarea aria-label="Pitch"></textarea>`);
    const a = findFields(document)[0].field_id;
    const b = findFields(document)[0].field_id;
    expect(a).toBe(b);
    expect(describeField(document.querySelector("textarea")!)!.field_id).toBe(a);
    expect(labelFor(document.querySelector("textarea")!)).toBe("Pitch");
  });
});
