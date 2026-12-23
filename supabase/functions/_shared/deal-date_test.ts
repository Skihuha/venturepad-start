import { assertEquals } from "jsr:@std/assert@1";
import { metaDate, roundDate, urlDate } from "./deal-date.ts";

const base = { said: null, url: "https://incubees.com/fez-delivery/", html: null, feed: null, listed: null, today: "2026-12-24" };

Deno.test("a masthead with today's date is not the round's date", () => {
  assertEquals(roundDate({ ...base, said: "2026-12-19", listed: 2023 }), { date: "2023-01-01", precision: "year" });
  assertEquals(roundDate({ ...base, said: "2026-12-24", listed: 2026 }), { date: "2026-01-01", precision: "year" });
});
Deno.test("the article's own address wins over a later date on the page", () => {
  const url = "https://dailynewsegypt.com/2022/09/06/el-dokan-closes-550k/";
  assertEquals(roundDate({ ...base, url, said: "2026-12-21", listed: 2022 }), { date: "2022-09-06", precision: "day" });
  assertEquals(roundDate({ ...base, url: "https://ventureburn.com/2021/09/hellochoice/", said: "2025-09-15", listed: 2021 }), { date: "2021-09-01", precision: "month" });
});
Deno.test("a round announced before the article keeps its own date", () => {
  assertEquals(roundDate({ ...base, url: "https://weetracker.com/2026/11/20/x/", said: "2026-11-18" }), { date: "2026-11-18", precision: "day" });
});
Deno.test("the page's published_time is used, unless it can't be true", () => {
  const html = (d: string) => `<meta property="article:published_time" content="${d}T08:00:00+00:00">`;
  assertEquals(roundDate({ ...base, html: html("2023-05-04"), said: "2026-12-19", listed: 2023 }), { date: "2023-05-04", precision: "day" });
  assertEquals(roundDate({ ...base, html: html("2026-12-01"), listed: 2023 }), { date: "2023-01-01", precision: "year" });
  assertEquals(metaDate(`<script>{"datePublished":"2024-02-30"}</script>`), null);
});
Deno.test("a year-only date on file never becomes 1 January, and a real date replaces it", () => {
  assertEquals(roundDate({ ...base, feed: "2022-01-01", listed: 2022 }), { date: "2022-01-01", precision: "year" });
  assertEquals(roundDate({ ...base, feed: "2022-01-01", listed: 2022, said: "2022-02-07" }), { date: "2022-02-07", precision: "day" });
});
Deno.test("fresh news keeps its feed date, and nothing to go on means no date", () => {
  assertEquals(roundDate({ ...base, feed: "2026-12-23", said: "2026-12-24" }), { date: "2026-12-23", precision: "day" });
  assertEquals(roundDate(base), null);
});
Deno.test("archive copies are dated by the article, not the capture", () => {
  assertEquals(urlDate("https://web.archive.org/web/20230701000000/https://furtherafrica.com/2023/07/11/nuru/")?.date, "2023-07-11");
  assertEquals(urlDate("https://x.com/2665-2/"), null);
});
