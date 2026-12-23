// ── MyGee at the top of a tool: the opening line + the Ask MyGee button ──────────────
// On the founder's first visit to a tool, MyGee walks to the control that starts
// it and says the tool's opening line there (lib/gee-walk.ts firstVisitStop,
// shown by GeePointer). When that control isn't on screen, the line shows here
// at the top instead, dismissed for good with the ×. Either way MyGee says it
// once (the rule: once at the start of a task). Ask MyGee stays available.
import { useEffect, useState } from "react";
import type { ToolSlug } from "@/lib/tools";
import { G_TOOL_INTRO, G_GUIDE } from "@/content/g-copy";
import { firstVisitStop } from "@/lib/gee-walk";
import { GSpeechBubble } from "./GSpeechBubble";
import { AskGButton } from "./GGuidePanel";
import { walkWithGee } from "./GeePointer";

const KEY = "vp-g-intro-done:";
const seen = (slug: string) => { try { return localStorage.getItem(KEY + slug) === "1"; } catch { return true; } };
const markSeen = (slug: string) => { try { localStorage.setItem(KEY + slug, "1"); } catch { /* private mode */ } };

export function GContextualHelp({ slug }: { slug: ToolSlug }) {
  const line = G_TOOL_INTRO[slug];
  // "walk": MyGee is trying to walk to the tool's start; "inline": show the line here; "off": said already.
  const [mode, setMode] = useState<"walk" | "inline" | "off">(() => (!line || seen(slug) ? "off" : firstVisitStop(slug) ? "walk" : "inline"));
  const guide = G_GUIDE[slug];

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

  if (!line && !guide) return null;
  const dismiss = () => { markSeen(slug); setMode("off"); };
  return (
    <div className="flex flex-col sm:flex-row sm:items-start gap-2" data-testid="g-help">
      {mode === "inline" && line && <GSpeechBubble message={line} dismissible onDismiss={dismiss} className="flex-1" testId="g-intro" />}
      {guide && <AskGButton guide={guide} className="self-start sm:mt-1" />}
    </div>
  );
}
