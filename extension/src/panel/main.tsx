import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";
import { reportCrashes } from "../lib/telemetry";

reportCrashes("panel");

createRoot(document.getElementById("root")!).render(<App />);
