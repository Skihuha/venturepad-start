// ── Opened inside WhatsApp / Instagram / LinkedIn ───────────────────────────
// Google refuses sign-in inside in-app browsers. Instead of a toast after the
// tap fails, show a clear screen up front with "Open in browser" and
// "Copy link", and let people carry on with email if they prefer.
import { useState } from "react";
import { Copy, ExternalLink, Check, Globe } from "@/components/icons";
import { Button } from "@/components/ui/button";

function openInBrowserHref(): string {
  const url = window.location.href;
  // Android: an intent URL hands the page to the default browser (Chrome).
  if (/Android/i.test(navigator.userAgent)) {
    const u = new URL(url);
    return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;end`;
  }
  return url;
}

export function EmbeddedBrowserScreen({ onContinue }: { onContinue: () => void }) {
  const [copied, setCopied] = useState(false);
  const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const copy = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); } catch { setCopied(false); }
  };
  return (
    <div className="space-y-4 text-center" data-testid="embedded-browser-screen">
      <span className="mx-auto h-12 w-12 rounded-full bg-primary/10 text-primary flex items-center justify-center">
        <Globe className="h-6 w-6" />
      </span>
      <h1 className="text-xl font-extrabold">Open VenturePrep in your browser</h1>
      <p className="text-sm text-muted-foreground">
        You opened this link inside an app (like WhatsApp or Instagram). Google sign-in doesn't work here.
        {isIOS ? " Tap the share icon, then \"Open in Safari\"." : " Tap the button below, or ⋮ then \"Open in browser\"."}
      </p>
      {!isIOS && (
        <Button asChild size="lg" className="w-full h-12 font-semibold">
          <a href={openInBrowserHref()}><ExternalLink className="h-4 w-4 mr-2" /> Open in browser</a>
        </Button>
      )}
      <Button type="button" variant="outline" size="lg" className="w-full h-12 font-semibold" onClick={copy}>
        {copied ? <><Check className="h-4 w-4 mr-2" /> Link copied: paste it in Chrome or Safari</> : <><Copy className="h-4 w-4 mr-2" /> Copy link</>}
      </Button>
      <button type="button" onClick={onContinue} className="text-sm text-primary font-semibold hover:underline min-h-[40px]">
        Continue here with email instead
      </button>
    </div>
  );
}
