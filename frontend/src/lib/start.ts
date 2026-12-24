// ── First paint ──────────────────────────────────────────────────────────────
// Public pages arrive as finished HTML (scripts/prerender.mjs) with the data they were drawn
// from. The app starts in a hidden box next to them and takes their place once its own page
// is drawn, so nobody watches a finished page turn into a loading one.
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { hydrate, type QueryClient } from "@tanstack/react-query";

const GIVE_UP_MS = 6000;

export function start(app: ReactNode, client: QueryClient) {
  const root = document.getElementById("root")!;
  const page = root.dataset.page;
  const data = document.getElementById("vp-data")?.textContent;
  let signedIn = false;
  try { signedIn = Object.keys(localStorage).some((k) => /^sb-.*-auth-token$/.test(k)); } catch { /* storage blocked */ }
  const here = window.location.pathname.replace(/\/+$/, "") || "/";
  // A shared link (/?d=…), a page moved to before start, or a signed-in person: not this page.
  if (!page || page !== here || signedIn || new URLSearchParams(window.location.search).has("d")) {
    createRoot(root).render(app);
    return;
  }
  if (data) try { hydrate(client, JSON.parse(data)); } catch { /* the page fetches it again */ }

  const live = document.createElement("div");
  live.hidden = true;
  root.after(live);
  let done = false;
  const swap = () => {
    if (done) return;
    done = true;
    seen.disconnect();
    const y = window.scrollY;
    root.remove();
    live.id = "root";
    live.hidden = false;
    if (y) window.scrollTo(0, y);
  };
  const seen = new MutationObserver(() => { if (live.querySelector("h1")) swap(); });
  seen.observe(live, { childList: true, subtree: true });
  setTimeout(swap, GIVE_UP_MS);
  createRoot(live).render(app);
}
