import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { rerouteAuthCallback, rerouteDeepLink } from "./lib/auth-redirect";
import { watchForNewVersion } from "./lib/app-version";

// Sign-in providers return to "/?auth=callback" (see lib/auth-redirect.ts).
rerouteAuthCallback();
// Links from outside the app point at "/?to=/path" or "/?d=<token>" (same reason).
rerouteDeepLink();
// Long-open tabs move to a new release on their next navigation (lib/app-version.ts).
watchForNewVersion();
// Keep Chrome's "install app" offer for Home's "Add to home screen" card (components/layout/InstallPrompt.tsx).
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); (window as unknown as { __vpInstall?: Event }).__vpInstall = e; });

createRoot(document.getElementById("root")!).render(<App />);
