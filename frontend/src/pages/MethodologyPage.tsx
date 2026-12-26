// ── /methodology (public): how the funding data is collected and checked ─────
// Plain description of what the pipeline actually does (deal-radar, news-history,
// deal_radar_ingest, fx, rebuild_* jobs). Keep it in step with the code; no numbers
// here that the database doesn't produce.
import { Link } from "react-router-dom";

const SECTIONS: { title: string; body: string[] }[] = [
  {
    title: "Where the rounds come from",
    body: [
      "Funding announcements in African tech and business news, read every day, and the archives of those sites back to 2015. When an old article is gone, we read the Internet Archive's copy and cite that copy.",
      "Lists of funding news that point to the original articles: we read the article itself and cite it, not the list.",
      "Funds' own websites: portfolio pages, team pages and fund announcements.",
      "Funds that have claimed their profile can confirm the rounds they were in; those rounds say \"confirmed by the fund\".",
    ],
  },
  {
    title: "What counts as a round",
    body: [
      "A company, a date and at least one article that reports it. Every round links to its sources.",
      "Stages and instruments use one spelling each (Pre-Seed, Seed, Series A…; equity, SAFE, convertible note, venture debt, grant…). When the article doesn't say, we leave it blank rather than guess.",
      "Numbered funds (\"Fund II\") are counted under their firm.",
    ],
  },
  {
    title: "Startup rounds, exits, and what we leave out",
    body: [
      "Every deal is marked as a startup round, an exit (an acquisition or a listing), or out of scope. Exits are shown, always marked, and never added to round totals; in Deals you can leave them out or see only them.",
      "Out of scope: companies based outside Africa, and deals that aren't startup funding (a refinery loan, a listed company's bond). A rule decides the clear cases; a model reads the rest, and when it isn't sure a person decides.",
      "When two articles describe the same round twice, a person merges them.",
    ],
  },
  {
    title: "How complete we are",
    body: [
      "We take rounds other trackers named in public and check every night whether we have each one (same company, within 60 days, amount within 15%, same lead). The share we have is shown on the public summary; the ones we missed are read and added.",
      "Each tracker counts differently (startups or deals, with or without debt and grants, from $100K or any size). Under each tracker's own rule we count our rounds the same way, so the two numbers can be compared year by year.",
    ],
  },
  {
    title: "How we decide who led",
    body: [
      "An investor is the lead only when the article says so (\"led by\", \"co-led\"). Everyone else is a participant, a follow-on investor, a lender or a grant maker, as the article describes them.",
      "We keep the words from the article behind each fact, so it can be checked.",
    ],
  },
  {
    title: "Stages we estimate",
    body: [
      "About half of African funding articles never say what stage a round is. Where there is no stated stage but there is an amount, the charts estimate one from the amount: under $1.5M Pre-Seed, under $6M Seed, under $18M Series A, above that Series B or later. The estimate is never earlier than the company's last stated stage, and debt, grants and other loans get none.",
      "We set those bands from our own rounds that do state a stage. On those rounds the estimate matches the stated stage 63% of the time and is within one stage 98% of the time (measured December 2026), so read estimated stages as a rough guide.",
      "Every chart that uses estimates says how many. A round with an estimated stage is marked \"estimated from size\". Exports and the data API give the stage only as the article states it.",
    ],
  },
  {
    title: "Where investors are based",
    body: [
      "\"Led from Africa\" uses the head office country of the fund that led: where the firm that manages the fund is based, not where it invests. We take it from the fund's own records and, for funds we hadn't placed yet, from a model asked twice: once with the articles and once with only the fund's name, website and description, so it can't mistake the startup's country for the fund's. We keep a country only when both answers agree and both are sure; otherwise it stays blank.",
    ],
  },
  {
    title: "Amounts and currencies",
    body: [
      "Amounts are kept as written, in the original currency. The dollar value uses the exchange rate on the day of the announcement (daily rates from March 2024, European Central Bank rates before that).",
      "Undisclosed amounts stay undisclosed. Round-size figures always say how many rounds had a known size.",
    ],
  },
  {
    title: "When sources disagree",
    body: [
      "If two articles give amounts more than 10% apart, or a different round, the round goes to a review queue and a person decides.",
    ],
  },
  {
    title: "How often it updates",
    body: [
      "News is checked daily, lists of funding news every three hours, and the archives every 20 minutes until they are read. Investor profiles and patterns are rebuilt every night.",
      "Monthly reports are drafted from that month's rounds and published only after a person has checked them.",
    ],
  },
  {
    title: "What is missing",
    body: [
      "Rounds that were never announced publicly. Amounts that were never disclosed.",
      "Older years are thinner than recent ones: we compare our yearly counts with published annual counts and keep reading archives to close the gap.",
      "Every pattern shows how many rounds or companies it comes from. Numbers from fewer than 10 are marked: read them with care.",
    ],
  },
  {
    title: "Corrections",
    body: [
      "Anyone signed in can press \"Report an error\" on a round, a profile or a pattern. A person checks every report. When something is corrected, the profile lists the correction and its source.",
    ],
  },
];

export default function MethodologyPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-10 space-y-8">
      <header className="space-y-2">
        <h1 className="text-2xl lg:text-3xl font-semibold">How we collect funding data</h1>
        <p className="text-muted-foreground">The rounds, investor profiles and patterns in Market Intelligence: where they come from, how they are checked, and what is missing.</p>
      </header>
      {SECTIONS.map((s) => (
        <section key={s.title} className="space-y-2">
          <h2 className="text-lg font-semibold">{s.title}</h2>
          {s.body.map((p, i) => <p key={i} className="text-sm leading-relaxed">{p}</p>)}
        </section>
      ))}
      <p className="text-sm"><Link to="/market-intelligence" className="underline">Open Market Intelligence</Link></p>
    </div>
  );
}
