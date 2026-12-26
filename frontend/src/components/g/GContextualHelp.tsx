// ── MyGee at the top of a tool: the opening line ─────────────────────────────────
// On the founder's first visit to a tool, MyGee walks to the control that starts
// it and says the tool's opening line there (lib/gee-walk.ts firstVisitStop,
// shown by GeePointer). When that control isn't on screen, the line shows here
// under the title instead, dismissed for good with the ×. Either way MyGee says it
// once (the rule: once at the start of a task). Ask MyGee is in the PageHeader.
import { useEffect, useState } from "react";
import type { ToolSlug } from "@/lib/tools";
import { G_TOOL_INTRO } from "@/content/g-copy";
import { firstVisitStop } from "@/lib/gee-walk";
import { GSpeechBubble } from "./GSpeechBubble";
import { walkWithGee } from "./GeePointer";

const KEY = "vp-g-intro-done:";
const seen = (slug: string) => { try { return localStorage.getItem(KEY + slug) === "1"; } catch { return true; } };
const markSeen = (slug: string) => { try { localStorage.setItem(KEY + slug, "1"); } catch { /* private mode */ } };

export function GContextualHelp({ slug }: { slug: ToolSlug }) {
  const line = G_TOOL_INTRO[slug];
  // "walk": MyGee is trying to walk to the tool's start; "inline": show the line here; "off": said already.
  const [mode, setMode] = useState<"walk" | "inline" | "off">(() => (!line || seen(slug) ? "off" : firstVisitStop(slug) ? "walk" : "inline"));

  useEffect(() => {
    if (mode !== "walk") return;
    const stop = firstVisitStop(slug);
    if (!stop) { setMode("inline"); return; }
    // A beat after the page opens, so the founder sees where they are first.
    const t = setTimeout(() => walkWithGee({
      id: `first:${slug}`, stops: [stop],
      onResult: (shown) => { if (shown) { markSeen(slug); setMode("off"); } else setMode("inline"); },
    }), 700);
    return () => clearTimeout(t);
  }, [mode, slug]);

  if (mode !== "inline" || !line) return null;
  return <GSpeechBubble message={line} dismissible onDismiss={() => { markSeen(slug); setMode("off"); }} testId="g-intro" />;
}
