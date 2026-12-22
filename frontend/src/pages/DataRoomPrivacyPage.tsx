// Public privacy notice for people who open a shared deck or data room.
// Plain language on purpose; keep it in step with supabase/functions/dataroom and
// public.dataroom_cleanup() (retention).
const SECTIONS: Array<{ h: string; p: string[] }> = [
  {
    h: "Who is responsible",
    p: [
      "The founder who sent you the link decides what to share and uses what's described below to run their fundraise. VenturePrep hosts the data room for them and processes this information on their behalf.",
    ],
  },
  {
    h: "What is recorded when you open a link",
    p: [
      "Which documents and pages you view, for how long, and when you come back. Time only counts while the page is visible and you're active.",
      "Your name and email address, only if the founder asked for them. If they asked us to verify your email, we send you a one-time code.",
      "If the founder required an NDA: your name, the text you accepted, the time, your IP address and browser, as a record of the agreement.",
      "Questions and comments you send, and downloads, if the founder allowed them.",
      "The type of device and browser, so the founder can see, for example, that a visit was on a phone.",
    ],
  },
  {
    h: "Who can see it",
    p: [
      "Only the founder of this data room (and VenturePrep staff where needed to run or secure the service). It is never sold, and never shown to other founders or investors.",
      "If you use \"Share with my team\", the founder sees that you shared it and with whom, and your colleague gets their own link.",
      "If the founder turned on AI answers, your question and the founder's documents are processed by an AI provider to draft an answer. Your question is not used to train AI models.",
    ],
  },
  {
    h: "How long it is kept",
    p: [
      "Reading records are deleted after 18 months. One-time codes and failed-password records are deleted after 30 days. NDA records are kept while the founder keeps the link, as proof of the agreement.",
    ],
  },
  {
    h: "Your choices and rights",
    p: [
      "You can always read without giving an email when the founder hasn't asked for one, and you can close the page at any time.",
      "To see, correct or delete what was recorded about you, ask the founder who sent the link, or contact VenturePrep support. We respond under the data protection law that applies to you, including Nigeria's NDPA, Kenya's Data Protection Act, South Africa's POPIA and the GDPR.",
    ],
  },
];

export default function DataRoomPrivacyPage() {
  return (
    <main id="main" tabIndex={-1} className="outline-none min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-5 py-12 space-y-8">
        <header className="space-y-2">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">VenturePrep data rooms</p>
          <h1 className="text-2xl font-black">Privacy notice for investors and readers</h1>
          <p className="text-sm text-muted-foreground">What happens when you open a deck or data room a founder shared with you through VenturePrep.</p>
        </header>
        {SECTIONS.map((s) => (
          <section key={s.h} className="space-y-2">
            <h2 className="text-base font-bold">{s.h}</h2>
            {s.p.length > 1 ? (
              <ul className="list-disc pl-5 space-y-1.5 text-sm leading-relaxed">{s.p.map((t) => <li key={t}>{t}</li>)}</ul>
            ) : <p className="text-sm leading-relaxed">{s.p[0]}</p>}
          </section>
        ))}
        <p className="text-xs text-muted-foreground border-t border-border/50 pt-4">Last updated December 2026.</p>
      </div>
    </main>
  );
}
