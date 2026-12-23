import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./fonts/fonts.css";
import "./index.css";
import { rerouteAuthCallback, rerouteDeepLink, rerouteRecovery } from "./lib/auth-redirect";
import { watchForNewVersion } from "./lib/app-version";
import { installCardWanted } from "./lib/install-card";
import { initGeeColour } from "./lib/gee-colour";

// A password reset link opens the "choose a new password" page.
rerouteRecovery();
// Sign-in providers return to "/?auth=callback" (see lib/auth-redirect.ts).
rerouteAuthCallback();
// Links from outside the app point at "/?to=/path" or "/?d=<token>" (same reason).
rerouteDeepLink();
// Long-open tabs move to a new release on their next navigation (lib/app-version.ts).
watchForNewVersion();
// The founder's colour for MyGee (lib/gee-colour.ts), before the first paint.
initGeeColour();
// Keep Chrome's "install app" offer for Home's "Add to home screen" card (components/layout/InstallPrompt.tsx),
// but only where that card can show (phones, not closed before); elsewhere Chrome keeps its own offer.
window.addEventListener("beforeinstallprompt", (e) => {
  if (!installCardWanted()) return;
  e.preventDefault();
  (window as unknown as { __vpInstall?: Event }).__vpInstall = e;
});

createRoot(document.getElementById("root")!).render(<App />);
