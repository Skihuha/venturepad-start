// deals and companies are linked twice (deals.company_id, and through company_rounds), so the
// database API refuses a plain "companies(...)" inside a deals query (PGRST201) and the page or
// email gets nothing. Every such query must name the link: companies!deals_company_id_fkey(...).
import { assertEquals } from "jsr:@std/assert@1";

async function* files(dir: string): AsyncGenerator<string> {
  for await (const e of Deno.readDir(dir)) {
    if (e.isDirectory) yield* files(`${dir}/${e.name}`);
    else if (/\.ts$/.test(e.name) && !/_test\.ts$/.test(e.name)) yield `${dir}/${e.name}`;
  }
}

Deno.test("deals queries name the link to companies", async () => {
  const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
  const bad: string[] = [];
  for await (const f of files(root)) {
    const s = await Deno.readTextFile(f);
    // A select string that asks for a round's own columns and embeds companies without the hint.
    for (const m of s.matchAll(/(["'`])(?:(?!\1)[^\n])*\1/g)) {
      if (/\b(amount_usd|amount_display|date_announced)\b/.test(m[0]) && /\bcompanies(!inner)?\(/.test(m[0])) bad.push(`${f.slice(root.length + 1)}: ${m[0].slice(0, 90)}`);
    }
  }
  assertEquals(bad, []);
});
