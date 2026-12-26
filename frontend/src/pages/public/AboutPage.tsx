// ── /about (public) ──────────────────────────────────────────────────────────
// Only facts found in the product, the Terms or the database. Add the team's names here
// once they've agreed to be listed.
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AnswerHead, NextStep, Wrap } from "@/components/public/blocks";
import { HUMAN_LABEL, HUMAN_LINK } from "@/lib/contact";
import { SITE_LINE } from "@/lib/seo";
import { supabase } from "@/lib/supabase";

interface Stats { backers?: number; rounds?: number; open_calls: number }
async function loadStats(): Promise<Stats> {
  const { data, error } = await supabase.rpc("public_stats" as never);
  if (error) throw new Error(error.message);
  return data as unknown as Stats;
}

export default function AboutPage() {
  const { data: s } = useQuery({ queryKey: ["public-stats"], queryFn: loadStats, staleTime: 10 * 60_000 });
  return (
    <Wrap testid="about">
      <AnswerHead title="About VenturePrep" answer={SITE_LINE} />
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">What you can do here</h2>
        <ul className="list-disc pl-5 space-y-2 leading-relaxed">
          <li>See which investors backed startups in your sector and country, with the article behind each round.</li>
          <li>Learn how investors will read you, with <Link to="/tools/founder-dna" className="underline">Founder DNA</Link>. It's free.</li>
          <li>Get your deck read slide by slide by <Link to="/tools/deck-doctor" className="underline">Deck Doctor</Link>, and practise hard questions in the <Link to="/tools/simulator" className="underline">Pitch Simulator</Link>.</li>
          <li>Share documents with investors through a data room, and read a term sheet in plain words.</li>
        </ul>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Where our data comes from</h2>
        <p className="leading-relaxed">{s?.rounds && s.backers ? `We hold ${s.rounds.toLocaleString("en-KE")} published African startup rounds and ${s.backers.toLocaleString("en-KE")} investors seen in them. ` : ""}Each round is read from a public article and links back to it. <Link to="/methodology" className="underline">Read how we collect and check it</Link>, including what we know is missing.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Who runs it</h2>
        <p className="leading-relaxed">VenturePrep is operated by HUHU Woodworks, registered in Kenya. MyGee, the giraffe in our logo, is the character who guides you through the tools.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">What it costs</h2>
        <p className="leading-relaxed">Founder DNA, the investor pages and the calculators are free. Other tools come in short packages paid in Kenyan shillings by M-Pesa or card. Nothing renews by itself. <a href="/#pricing" className="underline">See prices</a></p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">What we don't do</h2>
        <p className="leading-relaxed">We don't promise a raise or an introduction, we don't take a share of what you raise, and we don't give investment or legal advice.</p>
      </section>
      <p><a href={HUMAN_LINK} target="_blank" rel="noopener noreferrer" className="underline inline-flex min-h-10 items-center">{HUMAN_LABEL}</a></p>
      <NextStep line="Start with the investors." />
    </Wrap>
  );
}
