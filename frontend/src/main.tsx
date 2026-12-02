import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { rerouteAuthCallback } from "./lib/auth-redirect";

// Sign-in providers return to "/?auth=callback" (see lib/auth-redirect.ts).
rerouteAuthCallback();

createRoot(document.getElementById("root")!).render(<App />);
