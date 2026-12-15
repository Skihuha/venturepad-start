import { describe, expect, it } from "vitest";
import { snapshot, visibleText } from "../../src/content/reader";

describe("reading a page", () => {
  it("keeps headings and lists, skips navigation, cookie banners, scripts and hidden text", () => {
    document.title = "Green Fund 2027";
    document.body.innerHTML = `
      <nav>Home About Login</nav>
      <div class="cookie-banner">We use cookies</div>
      <main>
        <h1>Green Fund 2027</h1>
        <p>Grants of up to $50,000 for climate startups.</p>
        <h2>Eligibility</h2>
        <ul><li>Registered in Kenya</li><li>Revenue under $1M</li></ul>
        <p hidden>secret hidden text</p>
        <script>var x = "script text";</script>
        <h2>Deadline</h2><p>Apply by 30 January 2027.</p>
      </main>
      <footer>Copyright</footer>`;
    const s = snapshot(document);
    expect(s.title).toBe("Green Fund 2027");
    expect(s.main_text).toContain("# Green Fund 2027");
    expect(s.main_text).toContain("- Registered in Kenya");
    expect(s.main_text).not.toMatch(/Home About|cookies|secret hidden|script text|Copyright/);
    expect(s.headings).toEqual(["Green Fund 2027", "Eligibility", "Deadline"]);
    const elig = s.sections.find((x) => x.heading === "Eligibility")!;
    expect(elig.text).toContain("Revenue under $1M");
    expect(elig.text).not.toContain("30 January");
  });

  it("notices when links are accepted", () => {
    document.body.innerHTML = `<main><p>Please share a link to your data room or attach files.</p></main>`;
    expect(snapshot(document).links_accepted_hint).toBe(true);
    document.body.innerHTML = `<main><p>Attach your files.</p></main>`;
    expect(snapshot(document).links_accepted_hint).toBe(false);
  });

  it("reports cross-origin frames as unreadable and reads same-origin frames", () => {
    document.body.innerHTML = `<main><p>Apply below</p><iframe src="https://forms.example.org/f/1" width="600" height="400"></iframe><iframe id="same" width="600" height="400"></iframe><iframe src="https://www.youtube.com/embed/x" width="560" height="315"></iframe></main>`;
    const same = document.getElementById("same") as HTMLIFrameElement;
    same.contentDocument!.body.innerHTML = `<label for="x">Why you?</label><textarea id="x"></textarea>`;
    const s = snapshot(document);
    expect(s.iframes).toContainEqual({ origin: "https://forms.example.org", readable: false, src: "https://forms.example.org/f/1" });
    expect(s.iframes.some((i) => /youtube/.test(i.origin))).toBe(false); // a video is never the form
    expect(s.fields.map((f) => f.label)).toContain("Why you?");
  });

  it("caps text length", () => {
    document.body.innerHTML = `<main><p>${"word ".repeat(30000)}</p></main>`;
    expect(visibleText(document.querySelector("main")!, 1000).length).toBeLessThanOrEqual(1000);
  });
});
