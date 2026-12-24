export default function PrivacyPage() {
  return (
    <div className="space-y-8 pb-16">
      <div>
        <h1 className="font-sans text-3xl font-bold">Privacy Policy</h1>
        <p className="text-sm text-muted-foreground mt-2">Last updated: 24 December 2026 · Applies to the VenturePrep website, application and the MyGee Chrome extension</p>
      </div>

      <p className="text-sm text-muted-foreground leading-relaxed">
        VenturePrep (ventureprepservices.com) is operated by HUHU Woodworks, registered in Kenya, which is responsible
        for the personal data described here. Contact: <a href="mailto:skihuha@gmail.com" className="underline">skihuha@gmail.com</a>.
      </p>

      <section className="space-y-3">
        <h2 className="font-sans text-lg font-semibold">1. What we collect</h2>
        <ul className="text-sm text-muted-foreground leading-relaxed list-disc list-inside space-y-1.5">
          <li><strong className="text-foreground">Account information:</strong> email address, and profile details you provide (name, startup name, sector, stage, country, funding target).</li>
          <li><strong className="text-foreground">Content you upload or generate:</strong> pitch decks, vault documents, voice/video recordings and transcripts, simulation transcripts, founder DNA assessment answers, and the AI-generated reports produced from them.</li>
          <li><strong className="text-foreground">Payment information:</strong> handled entirely by our payment processor, Paystack — we receive confirmation of payment and a reference, never your full card details.</li>
          <li><strong className="text-foreground">Usage data:</strong> pages visited, features used, and session activity, used to improve the product and personalize AI coaching.</li>
          <li><strong className="text-foreground">Advisor marketplace data:</strong> if you apply as an advisor, your professional background, LinkedIn/portfolio links, and bio.</li>
        </ul>
      </section>

      <section className="space-y-3" id="google">
        <h2 className="font-sans text-lg font-semibold">Sign in with Google</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          If you choose "Sign in with Google", Google shares your name, email address and profile picture with us
          (the basic "openid", "email" and "profile" permissions). We use them only to create your account, sign
          you in, show your name in the app and send you the emails you ask for. We do not request access to
          Gmail, Google Drive, Calendar or any other Google service. We do not sell Google user data, share it
          with advertisers or data brokers, or use it to train AI models. VenturePrep's use of information received
          from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use
          requirements. You can remove VenturePrep's access at any time from your Google Account
          (Security → Third-party apps) and delete your VenturePrep account from Account settings.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-sans text-lg font-semibold">2. How we use it</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          We use your data to: operate the features you use (analyze a deck you upload, run an investor
          simulation, generate a report); personalize AI coaching to your startup's context; process payments and
          keep track of your package; send transactional email (account, billing, deliverable, and job-status
          notifications); and, where you've opted in, send product updates. We use Google Tag Manager and Google Analytics, which
          set cookies, to see how pages are used (pages visited, device and rough location) so we can improve the
          product. We do not sell your personal data.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-sans text-lg font-semibold">3. AI processing and third-party model providers</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Generating your reports and coaching responses requires sending relevant content (e.g., your deck text,
          pitch transcript, or assessment answers) to third-party AI providers. Today most requests, including all
          of MyGee's, are processed by Groq; Anthropic (Claude), OpenAI, Google (Gemini) and DeepSeek are configured
          as backup providers for when it is unavailable. Voice and video transcription is processed via
          Deepgram. These providers process the data to generate a response and, per their own commercial terms,
          do not use it to train their general-purpose models. We select whichever configured provider is
          available at the time of your request to keep the product working during provider outages.
        </p>
      </section>

      <section className="space-y-3" id="gee">
        <h2 className="font-sans text-lg font-semibold">3b. MyGee for Chrome and the Application helper</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          MyGee reads a web page only when you open it there (the toolbar button, the side panel, or a click into an
          answer box on a form site you allowed). It sends the page's questions and visible text, and the facts and
          document passages from your Founder Vault that an answer needs, to VenturePrep's servers and, to write a
          draft, to our AI provider for that one request. MyGee never submits forms or clicks buttons on other sites;
          before you insert an answer it shows which funder's form it goes into.
        </p>
        <p className="text-sm text-muted-foreground leading-relaxed">
          We keep the opportunities you analyse, your applications, drafted answers and saved answers until you
          delete them or your account. Records of each request (for limits and repeat-protection) are deleted after
          one day; ended MyGee sign-ins after 90 days; usage counts after 13 months. If you invite a co-founder to your
          MyGee team, they can draft answers from your Founder Vault (not change it) until you remove them. You can
          delete saved answers in MyGee, sign MyGee out on every device from Account, download everything from Account
          settings, and delete your account there.
        </p>
      </section>

      <section className="space-y-3" id="programmes">
        <h2 className="font-sans text-lg font-semibold">3c. Hubs and accelerators</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          If you join a hub's or accelerator's programme on VenturePrep, its admins see your name, email, startup, sector and
          country, which programme steps are done, the sessions you came to and what you write to them. A mentor sees the
          same for the startups they are given, without emails. Three more things are off until you switch them on, one by
          one: your deck and pitch scores, your investor tracker as counts (never investors' names or your notes), and
          your business numbers. A full report is seen only if you share that report. You see who opened your page, and you can
          switch sharing off or leave at any time. Joint figures are shown only when five or more startups are in them. The programme can read
          its records for 90 days after it ends unless we agree another period with it.
        </p>
      </section>

      <section className="space-y-3" id="investor-people">
        <h2 className="font-sans text-lg font-semibold">3a. People who work at investors</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Investor Match shows founders who works at an investment firm and who to write to first. We use public,
          work-related information only: name, job title, employer, a work email the firm publishes, and what the
          person said in published news. Each item links to the public page it came from (the firm's own website,
          press articles about investments, investor directories). We do not scrape LinkedIn and we never guess
          email addresses. If you work at an investor and want to be left out, email{" "}
          <a href="mailto:skihuha@gmail.com?subject=Remove%20me%20from%20Investor%20Match" className="underline">skihuha@gmail.com</a>{" "}
          with your name and firm: we remove you within 7 days and keep you out of future updates.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-sans text-lg font-semibold">4. Other service providers we use</h2>
        <ul className="text-sm text-muted-foreground leading-relaxed list-disc list-inside space-y-1.5">
          <li><strong className="text-foreground">Supabase</strong> — authentication and database hosting.</li>
          <li><strong className="text-foreground">Pinecone</strong> — vector search powering the in-app AI assistant's knowledge base.</li>
          <li><strong className="text-foreground">Paystack</strong> — payment processing for credits and advisor bookings.</li>
          <li><strong className="text-foreground">Resend</strong> — transactional email delivery.</li>
          <li><strong className="text-foreground">Sentry</strong> — error monitoring, to help us detect and fix bugs (does not receive your file contents).</li>
        </ul>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Each of these providers processes data only as needed to provide their service to us, under their own
          security and privacy commitments.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-sans text-lg font-semibold">5. Sharing with advisors and investors</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Your pitch content is private by default. It is only shared with an advisor or investor when you
          explicitly choose to share it — e.g., by requesting an advisor review, or generating a data room link to
          specific vault files. You can revoke a data room link at any time from your Founder Vault.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-sans text-lg font-semibold">6. Data retention</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          We keep your account data and the work you save (reports, decks, data rooms, investor tracker) for as
          long as your account is open. Some records are deleted automatically, every night:
        </p>
        <ul className="text-sm text-muted-foreground leading-relaxed list-disc pl-5 space-y-1">
          <li>Founder DNA runs done without an account, and emails given to receive them: after 30 days.</li>
          <li>Page-view and product analytics, sign-in history and the log of emails we sent: after 12 months.</li>
          <li>Technical error records: after 90 days once fixed, and after 12 months in any case.</li>
        </ul>
        <p className="text-sm text-muted-foreground leading-relaxed">
          If you delete your account, we delete your account record and the data linked to it. Payment records
          may be kept longer where accounting or tax law requires it.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-sans text-lg font-semibold">7. Your rights</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Depending on your location, you may have the right to access, correct, export, or delete your personal
          data, and to withdraw consent for optional communications. In Account Settings you can update your
          details, download a copy of everything stored about you (a JSON file), choose which emails you get,
          and delete your account. Contact us at <a href="mailto:skihuha@gmail.com" className="underline">skihuha@gmail.com</a> for anything else.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-sans text-lg font-semibold">8. Security</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          We use industry-standard measures to protect your data, including encrypted connections (HTTPS),
          access-controlled database policies, and signed authentication tokens. No system is perfectly secure;
          if we become aware of a breach affecting your data, we will notify you as required by applicable law.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-sans text-lg font-semibold">9. Children's privacy</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          VenturePrep is not directed at, and does not knowingly collect data from, anyone under 18.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-sans text-lg font-semibold">10. Changes to this policy</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          We may update this policy from time to time. Material changes will be notified via email or an in-app
          notice before they take effect.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-sans text-lg font-semibold">11. Contact</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Questions about this policy or your data can be sent to <a href="mailto:skihuha@gmail.com" className="underline">skihuha@gmail.com</a>.
        </p>
      </section>
    </div>
  );
}
