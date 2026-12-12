// ── Gee at the top of a tool: one opening line + the Ask Gee button ──────────────
// The line shows on the founder's first visits to a tool and is dismissed for
// good with the ×. Ask Gee stays available.
import { useState } from "react";
import type { ToolSlug } from "@/lib/tools";
import { G_TOOL_INTRO, G_GUIDE } from "@/content/g-copy";
import { GSpeechBubble } from "./GSpeechBubble";
import { AskGButton } from "./GGuidePanel";

const KEY = "vp-g-intro-done:";
const seen = (slug: string) => { try { return localStorage.getItem(KEY + slug) === "1"; } catch { return true; } };

export function GContextualHelp({ slug }: { slug: ToolSlug }) {
  const line = G_TOOL_INTRO[slug];
  const [show, setShow] = useState(() => !!line && !seen(slug));
  const guide = G_GUIDE[slug];
  if (!line && !guide) return null;
  const dismiss = () => { try { localStorage.setItem(KEY + slug, "1"); } catch { /* private mode */ } setShow(false); };
  return (
    <div className="flex flex-col sm:flex-row sm:items-start gap-2" data-testid="g-help">
      {show && line && <GSpeechBubble message={line} dismissible onDismiss={dismiss} className="flex-1" testId="g-intro" />}
      {guide && <AskGButton guide={guide} className="self-start sm:mt-1" />}
    </div>
  );
}
