import { describe, expect, it } from "vitest";
import { insertText } from "../../src/content/insert";

describe("inserting an approved answer", () => {
  it("sets the value with input and change events (what frameworks listen to)", async () => {
    document.body.innerHTML = `<form><textarea id="a"></textarea><button type="submit">Send</button></form>`;
    const el = document.getElementById("a") as HTMLTextAreaElement;
    const seen: string[] = [];
    el.addEventListener("input", () => seen.push("input"));
    el.addEventListener("change", () => seen.push("change"));
    let submitted = false;
    document.querySelector("form")!.addEventListener("submit", (e) => { submitted = true; e.preventDefault(); });
    const r = await insertText(el, "We sell solar dryers to 1,200 farmers.");
    expect(r.ok).toBe(true);
    expect(el.value).toBe("We sell solar dryers to 1,200 farmers.");
    expect(seen).toEqual(["input", "change"]);
    expect(submitted).toBe(false);
  });

  it("works when a framework overrides the instance value setter (React-style tracking)", async () => {
    document.body.innerHTML = `<input id="b" type="text">`;
    const el = document.getElementById("b") as HTMLInputElement;
    let tracked = "";
    Object.defineProperty(el, "value", {
      configurable: true,
      get() { return Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.get!.call(this); },
      set(v) { tracked = v; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(this, v); },
    });
    let onChangeValue = "";
    el.addEventListener("input", () => { onChangeValue = el.value; });
    const r = await insertText(el, "Nairobi");
    expect(r.ok).toBe(true);
    expect(onChangeValue).toBe("Nairobi");
    expect(tracked).toBe(""); // the prototype setter was used, so a React tracker sees a real change
  });

  it("refuses text longer than maxlength instead of letting the page cut it", async () => {
    document.body.innerHTML = `<textarea id="c" maxlength="10">keep</textarea>`;
    const el = document.getElementById("c") as HTMLTextAreaElement;
    const r = await insertText(el, "This is far too long");
    expect(r).toMatchObject({ ok: false, reason: "too_long" });
    expect(el.value).toBe("keep");
  });

  it("reports when the page reverts the change", async () => {
    document.body.innerHTML = `<textarea id="d"></textarea>`;
    const el = document.getElementById("d") as HTMLTextAreaElement;
    el.addEventListener("input", () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, ""); });
    const r = await insertText(el, "hello");
    expect(r).toMatchObject({ ok: false, reason: "reverted" });
  });

  it("refuses non-text fields and missing elements", async () => {
    document.body.innerHTML = `<input id="e" type="file"><input id="f" type="checkbox">`;
    expect((await insertText(document.getElementById("e"), "x")).reason).toBe("not_text");
    expect((await insertText(document.getElementById("f"), "x")).reason).toBe("not_text");
    expect((await insertText(null, "x")).reason).toBe("not_found");
  });

  it("fills contenteditable editors", async () => {
    document.body.innerHTML = `<div id="g" contenteditable="true">old</div>`;
    const el = document.getElementById("g")!;
    const r = await insertText(el, "New answer");
    expect(r.ok).toBe(true);
    expect(el.textContent).toBe("New answer");
  });
});
