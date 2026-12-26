// ── The founder's menu, grouped by the job they're doing ─────────────────────
// One grouping for the left menu (SideNav) and the phone sheets (MobileTabBar).
const JOBS: { title: string; hrefs: string[] }[] = [
  { title: "Get ready", hrefs: ["/agent0", "/deck/review", "/simulation"] },
  { title: "Find investors and money", hrefs: ["/investor-agent", "/crm", "/opportunities", "/gee/helper", "/market-intelligence"] },
  { title: "Close the deal", hrefs: ["/term-sheet", "/toolbox", "/project"] },
  { title: "Get help", hrefs: ["/advisors", "/sessions", "/insights"] },
];
const base = (h: string) => h.split("?")[0];

export function byJob<T extends { href: string }>(items: T[]): { title: string; items: T[] }[] {
  const at = (j: string[], i: T) => j.indexOf(base(i.href));
  const groups = JOBS.map((j) => ({ title: j.title, items: items.filter((i) => at(j.hrefs, i) >= 0).sort((a, b) => at(j.hrefs, a) - at(j.hrefs, b)) }));
  const rest = items.filter((i) => !JOBS.some((j) => at(j.hrefs, i) >= 0));
  if (rest.length) groups.push({ title: "Other", items: rest });
  return groups.filter((g) => g.items.length);
}
