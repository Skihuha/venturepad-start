// ── "Add to home screen" ──────────────────────────────────────────────────────
// Android/Chrome: uses the browser's own install prompt. iPhone: explains the
// Share → Add to Home Screen step. Shown on Home once, until installed or closed.
import { useEffect, useState } from "react";
import { X, Smartphone } from "@/components/icons";
import { trackEvent } from "@/lib/funnel";

const KEY = "vp-install-dismissed";
type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
// main.tsx keeps the event, which can fire before this screen loads.
let deferred: BIP | null = null;
const kept = () => (window as unknown as { __vpInstall?: BIP }).__vpInstall ?? null;

const standalone = () => window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

export function InstallPrompt() {
  const [show, setShow] = useState(false);
  const [canPrompt, setCanPrompt] = useState(false);
  useEffect(() => {
    let dismissed = false;
    try { dismissed = !!localStorage.getItem(KEY); } catch { /* ignore */ }
    if (dismissed || standalone() || window.innerWidth >= 1024) return;
    deferred = deferred ?? kept();
    const ready = () => { setCanPrompt(!!deferred); setShow(!!deferred || isIos()); };
    ready();
    const on = (e: Event) => { e.preventDefault(); deferred = e as BIP; ready(); };
    window.addEventListener("beforeinstallprompt", on);
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, []);
  if (!show) return null;
  const close = () => { try { localStorage.setItem(KEY, "1"); } catch { /* ignore */ } setShow(false); };
  const install = async () => {
    if (!deferred) return;
    trackEvent("install_prompt", { shown: true });
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    trackEvent("install_prompt", { outcome });
    deferred = null;
    (window as unknown as { __vpInstall?: BIP }).__vpInstall = undefined;
    close();
  };
  return (
    <div className="flex items-start gap-3 rounded-[10px] border border-border bg-card p-3.5" data-testid="install-prompt">
      <Smartphone className="h-5 w-5 text-accent shrink-0 mt-0.5" />
      <div className="flex-1 text-sm">
        <p className="font-bold">Add VenturePrep to your home screen</p>
        {canPrompt
          ? <p className="text-muted-foreground">Open it like an app, one tap from your phone's home screen.</p>
          : <p className="text-muted-foreground">In Safari, tap Share, then <b>Add to Home Screen</b>.</p>}
        {canPrompt && <button type="button" onClick={install} className="mt-2 h-10 px-4 rounded-[8px] bg-primary text-primary-foreground font-semibold">Add it</button>}
      </div>
      <button type="button" onClick={close} aria-label="Close" className="h-10 w-10 -m-1.5 flex items-center justify-center text-muted-foreground"><X className="h-4 w-4" /></button>
    </div>
  );
}
