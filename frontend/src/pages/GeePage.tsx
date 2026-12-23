// ── /gee: MyGee for Chrome and the Application helper (public) ────────────────
// What MyGee does in application forms, what it never does, and how to get it.
// Truth rule: no invented users or results; the install button appears only once
// the Chrome Web Store listing exists (VITE_GEE_STORE_URL).
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, FileText, Lock, PenLine, Save, ShieldCheck, Vault } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuthStore } from "@/stores/auth-store";
import { GEE_STORE_URL } from "@/lib/gee-web";
import { trackEvent, trackPerSession } from "@/lib/funnel";

const STEPS = [
  { icon: FileText, title: "Open the form", body: "MyGee reads the questions on the page you're on: word limits, help text and the deadline." },
  { icon: Vault, title: "Answers from your files", body: "Each draft is written from your deck, model and documents in Founder Vault. Missing facts become [brackets], never guesses." },
  { icon: PenLine, title: "You check and insert", body: "Nothing is submitted for you. You read each answer, edit it, and put it in the box yourself." },
  { icon: Save, title: "Write once, reuse", body: "Approved answers are saved. Next time a form asks the same thing, MyGee offers your saved answer at no charge." },
];

const NEVER = [
  "Submit a form or click buttons on a funder's site",
  "Read pages you haven't opened MyGee on",
  "Invent numbers, customers or awards",
  "Send your files to the funder",
];

export default function GeePage() {
  const user = useAuthStore((s) => s.user);
  useEffect(() => { trackPerSession("gee_page", "gee_page_view", { signed_in: !!user }); }, [user]);

  return (
    <div className="max-w-4xl mx-auto w-full px-4 py-8 space-y-10" data-testid="gee-page">
      <header className="space-y-3">
        <Badge variant="outline">MyGee by VenturePrep</Badge>
        <h1 className="text-3xl md:text-4xl font-bold">Fill funding applications from your own files</h1>
        <p className="text-muted-foreground max-w-2xl">MyGee drafts answers to grant, accelerator and investor forms from the documents in your Founder Vault, within each question's word limit. You stay in charge of every word.</p>
        <p className="text-sm">Every signed-in founder gets free uses to try it; one application counts as one use. Saved answers you reuse never count. After that, every package includes applications: 3 in Day Access (KES 100), 10 in the Pitch Pack (KES 300).</p>
        <div className="flex flex-wrap gap-2 pt-1">
          {GEE_STORE_URL ? (
            <Button asChild className="h-11 gap-1" data-testid="gee-install">
              <a href={GEE_STORE_URL} target="_blank" rel="noreferrer" onClick={() => trackEvent("gee_install_click", {})}>Add MyGee to Chrome <ArrowRight className="h-4 w-4" /></a>
            </Button>
          ) : (
            <Badge variant="secondary" className="h-11 px-4 text-sm" data-testid="gee-store-soon">Chrome extension: coming to the Chrome Web Store</Badge>
          )}
          <Button asChild variant={GEE_STORE_URL ? "outline" : "default"} className="h-11 gap-1">
            <Link to="/gee/helper">Use the Application helper on the web</Link>
          </Button>
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-2">
        {STEPS.map((s) => (
          <Card key={s.title} className="p-4 space-y-1">
            <div className="font-semibold flex items-center gap-2"><s.icon className="h-5 w-5" /> {s.title}</div>
            <p className="text-sm text-muted-foreground">{s.body}</p>
          </Card>
        ))}
      </section>

      <section className="rounded-2xl border-2 border-dashed border-accent/40 p-5 space-y-3" data-testid="gee-sample">
        <p className="inline-flex rounded-full bg-accent/15 px-2.5 py-1 text-xs font-black uppercase tracking-wide text-accent">Made-up example</p>
        <h2 className="font-semibold">The form asks: "What traction do you have? (50 words)"</h2>
        <p className="text-sm">"140 pharmacies in Nairobi and Kisumu order through us, up from 30 five months ago. Each one orders [how often] and pays when stock arrives. Three owners sent us their neighbours, which is how we now find most new shops."</p>
        <p className="text-sm text-muted-foreground">The figures come from the founder's own deck. The deck doesn't say how often shops order, so MyGee leaves [how often] for the founder to fill in.</p>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <Card className="p-5 space-y-2">
          <h2 className="font-semibold flex items-center gap-2"><ShieldCheck className="h-5 w-5" /> MyGee never</h2>
          <ul className="space-y-1 text-sm">{NEVER.map((n) => <li key={n} className="flex gap-2"><CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />{n}</li>)}</ul>
        </Card>
        <Card className="p-5 space-y-2">
          <h2 className="font-semibold flex items-center gap-2"><Lock className="h-5 w-5" /> Your data</h2>
          <p className="text-sm text-muted-foreground">Questions and the parts of your files needed for an answer are sent to the outside service that writes the draft (named in our Privacy page), and are not used to train models by us. Before you insert an answer, MyGee shows which funder's form it goes into.</p>
          <Link to="/privacy" className="text-sm underline">Privacy policy</Link>
        </Card>
      </section>

      <Card className="p-6 bg-primary/5 border-primary/20 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Start with your files</h2>
          <p className="text-sm text-muted-foreground">MyGee is only as good as your Vault. Add your deck and financial model first.</p>
        </div>
        <Button asChild className="gap-1 shrink-0 h-11"><Link to={user ? "/project" : "/auth"}>Open Founder Vault <ArrowRight className="h-4 w-4" /></Link></Button>
      </Card>
    </div>
  );
}
