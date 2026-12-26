// ── Welcome to MyGee: the tab that opens after install ─────────────────────────
// Four steps: sign in, pin MyGee to the toolbar, try it on a practice form, learn the
// keys. MyGee's 45-second tour plays beside them once (views/TourVideo.tsx). Each step ticks itself off from what really happened (signed in, pinned).
import { createRoot } from "react-dom/client";
import { useCallback, useEffect, useState } from "react";
import { Busy, ErrorBox } from "./ui";
import { useBoot } from "./boot";
import { SignIn } from "./views/SignIn";
import { TourVideo, tourSeen } from "./views/TourVideo";
import { SITE_URL } from "../lib/config";
import { trackEvent } from "../lib/api";
import { reportCrashes } from "../lib/telemetry";
import "./styles.css";

reportCrashes("welcome");

async function pinned(): Promise<boolean | null> {
  try {
    const s = await (chrome.action as unknown as { getUserSettings?: () => Promise<{ isOnToolbar: boolean }> }).getUserSettings?.();
    return s ? s.isOnToolbar : null;
  } catch { return null; }
}

const KEYS: Array<[string, string]> = [
  ["Click into a box", "On an application, MyGee shows your answer straight away: three ways to answer a long question, the value from your files for a short one"],
  ["Tab", "Puts the highlighted answer in the box (only while the box is empty)"],
  ["↓ ↑", "Choose another of the three answers"],
  ["//", "In any box on any site: //co company name, //web website, //ask amount you're raising, //write three answers, //fill the whole form"],
  ["Alt+Shift+F", "Fill this application: every box MyGee can answer from your files. You read it and submit it yourself"],
  ["Alt+G", "Open MyGee's menu for this page"],
  ["Alt+Shift+C", "Circle a person or fund on any page to add them to your Investor tracker"],
  ["Esc", "Close MyGee's card"],
];

function Step({ n, done, title, children }: { n: number; done: boolean; title: string; children: React.ReactNode }) {
  return (
    <section className={`card col step${done ? " done" : ""}`} data-gee={`welcome-step-${n}`}>
      <div className="step-head"><span className="step-n" aria-hidden="true">{done ? "✓" : n}</span><h2>{title}</h2>{done && <span className="pill good">Done</span>}</div>
      {children}
    </section>
  );
}

function Welcome() {
  const { boot, load } = useBoot();
  const [isPinned, setPinned] = useState<boolean | null>(null);
  const [tried, setTried] = useState(false);
  const [tour, setTour] = useState(false);
  const [toured, setToured] = useState(false);
  useEffect(() => { void tourSeen().then((seen) => { if (!seen) setTour(true); }); }, []);
  const closeTour = useCallback(() => setTour(false), []);
  const goSignIn = () => {
    setTour(false);
    const step = document.querySelector<HTMLElement>('[data-gee="welcome-step-1"]');
    step?.scrollIntoView({ block: "center" });
    step?.querySelector<HTMLElement>("input, button")?.focus();
  };
  useEffect(() => {
    let alive = true;
    const tick = async () => { const p = await pinned(); if (alive) setPinned(p); };
    tick();
    const t = setInterval(tick, 1500);
    return () => { alive = false; clearInterval(t); };
  }, []);
  const signedIn = boot.kind === "ready";
  const name = boot.kind === "ready" ? (boot.me.user.name?.split(" ")[0] ?? null) : null;

  const tryIt = () => {
    setTried(true);
    chrome.tabs.create({ url: `${SITE_URL.replace(/\/+$/, "")}/gee/try` }).catch(() => undefined);
  };
  const finish = () => {
    if (signedIn) trackEvent("gee_welcome_done", { pinned: !!isPinned, tried, tour: toured });
    window.close();
  };

  return (
    <div className={`welcome-page${tour ? " with-tour" : ""}`}>
    {tour && <TourVideo signedIn={signedIn} onTry={() => { setTour(false); tryIt(); }} onSignIn={goSignIn} onClose={closeTour} onEnd={() => setToured(true)} />}
    <div className="welcome-wrap">
      <header className="welcome-top">
        <img src="gee-avatar.svg" alt="" width={56} height={56} />
        <div>
          <h1>{name ? `Welcome, ${name}. MyGee is ready.` : "Welcome to MyGee"}</h1>
          <p className="muted">MyGee writes your funding applications from your Founder Vault, right in the form. You read every word, and you submit.</p>
          <p className="muted">MyGee reads a page only when it is an application, a funding call, an investor's page or LinkedIn, or when you ask. It never reads your email, chats, documents or code.</p>
          {!tour && <button className="link" onClick={() => setTour(true)} data-gee="tour-open">Watch the 45-second tour</button>}
        </div>
      </header>

      <Step n={1} done={signedIn} title="Sign in">
        {boot.kind === "loading" && <Busy label="Checking…" />}
        {boot.kind === "signed_out" && <SignIn reason={boot.reason} onSignedIn={load} compact />}
        {boot.kind === "error" && <ErrorBox error={boot.error} onRetry={load} />}
        {signedIn && <p className="muted">Signed in as {boot.me.user.email}. MyGee is reading your deck and files now, so your first answer is quick.</p>}
      </Step>

      <Step n={2} done={isPinned === true} title="Pin MyGee to your toolbar">
        {isPinned === true ? <p className="muted">MyGee's face is in your toolbar. Click it any time for this page's options.</p> : (
          <>
            <p>Click the <strong>puzzle piece</strong> <PuzzleIcon /> at the top right of Chrome, then the <strong>pin</strong> <PinIcon /> next to <strong>MyGee by VenturePrep</strong>.</p>
            <p className="muted small">{isPinned === null ? "Chrome doesn't say whether MyGee is pinned on this computer. Pin it as above." : "This ticks itself off once MyGee is pinned."}</p>
          </>
        )}
      </Step>

      <Step n={3} done={tried} title="Try it on a practice form">
        <p>A practice application on VenturePrep. Click into a box and watch MyGee answer from your files. Nothing is sent anywhere.</p>
        <div className="row"><button className="btn primary" onClick={tryIt} disabled={!signedIn} data-gee="welcome-try">Open the practice form</button></div>
        {!signedIn && <p className="muted small">Sign in first, so MyGee has your files.</p>}
      </Step>

      <Step n={4} done={false} title="The keys">
        <table className="keys">
          <tbody>{KEYS.map(([k, v]) => <tr key={k}><th scope="row"><kbd>{k}</kbd></th><td>{v}</td></tr>)}</tbody>
        </table>
        <button className="link" onClick={() => chrome.tabs.create({ url: "chrome://extensions/shortcuts" }).catch(() => undefined)}>Change MyGee's keyboard shortcuts</button>
      </Step>

      <section className="card col">
        <h3>Where MyGee works</h3>
        <p className="muted">MyGee is on every site, but only acts on an application, a funding call or an investor's page, or when you ask (a click into a box, <kbd>//</kbd>, the right-click menu). It stays quiet in email, chat, documents and code. Hide it on any site, or pause it, from MyGee's toolbar button.</p>
      </section>

      <div className="row welcome-end"><button className="btn primary" onClick={finish} data-gee="welcome-done">{signedIn ? "I'm ready" : "Close"}</button></div>
    </div>
    </div>
  );
}

function PuzzleIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" style={{ verticalAlign: "-3px" }}><path fill="currentColor" d="M20.5 11H19V7a2 2 0 0 0-2-2h-4V3.5a2.5 2.5 0 0 0-5 0V5H4a2 2 0 0 0-2 2v3.8h1.5a2.7 2.7 0 0 1 0 5.4H2V20a2 2 0 0 0 2 2h3.8v-1.5a2.7 2.7 0 0 1 5.4 0V22H17a2 2 0 0 0 2-2v-4h1.5a2.5 2.5 0 0 0 0-5z" /></svg>;
}
function PinIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" style={{ verticalAlign: "-3px" }}><path fill="currentColor" d="M16 3a1 1 0 0 1 .7 1.7L15 6.4v4.8l2.6 2.6A1 1 0 0 1 17 15.5h-4v5.3l-1 1.2-1-1.2v-5.3H7a1 1 0 0 1-.7-1.7L9 11.2V6.4L7.3 4.7A1 1 0 0 1 8 3z" /></svg>;
}

createRoot(document.getElementById("root")!).render(<Welcome />);
