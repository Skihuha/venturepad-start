import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { rerouteAuthCallback, rerouteDeepLink } from "./lib/auth-redirect";

// Sign-in providers return to "/?auth=callback" (see lib/auth-redirect.ts).
rerouteAuthCallback();
// Links from outside the app point at "/?to=/path" or "/?d=<token>" (same reason).
rerouteDeepLink();

createRoot(document.getElementById("root")!).render(<App />);
