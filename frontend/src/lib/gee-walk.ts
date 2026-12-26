// ── MyGee walks you round: which stops, in which order ─────────────────────────
// Pure. components/g/GeePointer.tsx shows the stops; stops whose element isn't
// on screen (a feature switched off, a phone without that menu) are skipped.
//   • "Show me around" (tourStops): 3 stops at most (1/3, Back, Next, Skip):
//     Home, the menu that matters most for the person (for a founder with a
//     goal, the menu holding their plan's first tool), and MyGee chat.
//   • First visit to a tool (firstVisitStop): the control that starts the
//     tool, with the tool's opening line.
import { G_TOOL_INTRO, G_WALK } from "@/content/g-copy";
import { STEPS, planFor, type GoalAnswers, type StepKey } from "@/lib/goals";
import type { ToolSlug } from "@/lib/tools";

export interface WalkStop {
  /** Element names to look for (data-gee / data-testid / data-tour), first found wins. */
  keys: string[];
  /** MyGee's line at this stop. */
  text: string;
  /** Card title; defaults to the part's title in content/gee-anchors.ts. */
  title?: string;
}

/** Where each tool of a plan sits in the menus. */
function menuFor(step: StepKey, phone: boolean): string {
  if (step === "funding") return phone ? "m-tab-funding" : "nav-opportunities";
  if (step === "dataroom") return phone ? "m-tab-more" : "nav-vault";
  if (step === "crm" || step === "advisors") return phone ? "m-tab-more" : `nav-${step}`;
  return phone ? "m-tab-agents" : "nav-agents";
}

/** The left menu lists every tool by itself; the bar at the bottom holds them under Agents, and the tracker and advisors on Home. */
const TOOL_ITEM: Partial<Record<StepKey, string>> = { dna: "nav-agent0", deck: "nav-agent1-deck", sim: "nav-agent2-sim", investors: "nav-agent-investors", dealroom: "nav-agent5-terms" };
function otherNames(menu: string, plan: StepKey[]): string[] {
  if (menu === "nav-agents") return [TOOL_ITEM[plan.find((p) => TOOL_ITEM[p]) ?? "dna"]!];
  return menu === "nav-crm" || menu === "nav-advisors" ? ["home-workspace"] : [];
}

export function tourStops(o: { role: string | undefined; phone: boolean; goal?: Pick<GoalAnswers, "goal" | "win_30d"> | null }): WalkStop[] {
  const say = (k: string) => G_WALK.stops[k] ?? "";
  const chat: WalkStop = { keys: ["venture-chat"], text: say(o.phone ? "venture-chat-phone" : "venture-chat-desktop") };
  const stop = (k: string, extra = ""): WalkStop => ({ keys: [k], text: `${say(k)}${extra ? ` ${extra}` : ""}` });

  if (o.role === "advisor") {
    const s = o.phone ? [stop("m-tab-home"), stop("m-tab-more")] : [stop("nav-my-panel"), stop("nav-insights"), stop("nav-market-intel")];
    s[0] = { ...s[0], text: `${G_WALK.welcomeAdvisor} ${s[0].text}` };
    return [s[0], s[1], chat];
  }
  if (o.role === "investor") {
    const s = o.phone ? [{ keys: ["m-tab-home"], text: say("nav-investor-home") }, stop("m-tab-trends"), { keys: ["m-tab-more"], text: say("m-tab-more-investor") }]
      : [stop("nav-investor-home"), stop("nav-market-deals"), stop("nav-market-trends"), stop("nav-market-coinvestors")];
    s[0] = { ...s[0], text: `${G_WALK.welcomeInvestor} ${s[0].text}` };
    return [s[0], s[1], chat];
  }

  // Founders: Home, then the menus that hold the plan's tools, then the rest.
  const base = o.phone ? ["m-tab-agents", "m-tab-funding", "m-tab-more"] : ["nav-agents", "nav-opportunities", "nav-vault"];
  const plan = o.goal ? planFor(o.goal) : [];
  const toolsAt = new Map<string, string[]>();
  for (const p of plan) {
    const m = menuFor(p, o.phone);
    toolsAt.set(m, [...(toolsAt.get(m) ?? []), STEPS[p].tool]);
  }
  const order: string[] = [];
  for (const m of [...toolsAt.keys(), ...base]) if (!order.includes(m)) order.push(m);
  const home = stop(o.phone ? "m-tab-home" : "nav-dashboard");
  const m = order[0];
  const tools = toolsAt.get(m);
  const second = stop(m, tools ? G_WALK.yourPlan(tools.join(" and ")) : "");
  return [home, { ...second, keys: [m, ...otherNames(m, plan)] }, chat];
}

/** The control a tool starts from; several names when the page has more than one state. */
const START_AT: Partial<Record<ToolSlug, string[]>> = {
  "founder-dna": ["dna-questions"],
  "deck-doctor": ["deck-upload", "deck-file"],
  simulator: ["persona-list"],
  "investor-agent": ["agent-confirm", "agent-results"],
  "deal-room": ["deal-start", "deal-list"],
  funding: ["opps-saved"],
  crm: ["crm-empty", "crm-import"],
};

/** Asks AppLayout (which knows the role and goal) to start "Show me around". */
export const GEE_TOUR_EVENT = "vp:gee-tour";
export function startTourFromAnywhere() { window.dispatchEvent(new Event(GEE_TOUR_EVENT)); }

export function firstVisitStop(slug: ToolSlug): WalkStop | null {
  const keys = START_AT[slug];
  const text = G_TOOL_INTRO[slug];
  return keys && text ? { keys, text } : null;
}
