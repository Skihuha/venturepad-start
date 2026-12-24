// ── MyGee (option B) ───────────────────────────────────────────────────────────
// Guests: a fixed FAQ answered in the browser. No LLM call, no data leaves the
//         page, nothing to abuse. Anything beyond the FAQ → "sign in".
// Members: the `vee-chat` Edge Function (JWT required, rate-limited, history
//          stored per account in vee_conversations / vee_messages).
import { supabase } from "@/lib/supabase";
import type { GeeTask } from "@/lib/gee-tasks";
import { functionRegionHeaders } from "@/lib/backend-config";

export interface VeeReply {
  reply: string;
  escalate_whatsapp?: boolean;
  conversation_id?: string;
  /** true when the answer came from the guest FAQ */
  guest?: boolean;
  /** true when the guest should be nudged to sign in */
  suggest_sign_in?: boolean;
  /** Something MyGee prepared from this message; it waits for a yes in the chat. */
  task?: GeeTask | null;
}

export class VeeError extends Error {
  constructor(message: string, public code: "auth_required" | "rate_limited" | "unavailable" | "bad_request") {
    super(message);
  }
}

// ── Guest FAQ ────────────────────────────────────────────────────────────────
interface FaqEntry { patterns: RegExp[]; answer: string; signIn?: boolean }

const FAQ: FaqEntry[] = [
  {
    // Asked directly, MyGee never claims to be human (config/g-persona.ts).
    patterns: [/\bare you\b.*\b(human|person|real|ai|a\.i\.|bot|robot|chatbot|machine|computer)\b/i, /\b(am i|is this)\b.*\b(human|real person|ai|bot|robot|chatbot)\b/i],
    answer: "No, I'm not a human being. I'm MyGee, software VenturePrep built to work beside you like a co-founder. If you'd like to talk to a person, tap \"Talk to a human\" below and our team will answer on WhatsApp.",
  },
  {
    patterns: [/\b(prices?|pricing|costs?|credits?|pay|paid|free|plans?|subscriptions?|how much)\b/i],
    answer: "Every new account gets a gift from MyGee to start with. After that you pay with M-Pesa or card, no subscription: Day Access KES 100, Pitch Pack KES 300, Deal Pack KES 500, Raise Week KES 700 or Raise Month KES 1,999. See the Packages page for what each one includes.",
    signIn: true,
  },
  {
    patterns: [/\b(simulat\w*|mock|practi[cs]e|pitch to (a )?vc|investor meetings?)\b/i],
    answer: "The Pitch Simulator puts you in a live meeting with a simulated VC who pushes back like a real one — then gives you a scored debrief on where you lost trust. It's the fastest way to rehearse before the real thing.",
    signIn: true,
  },
  {
    patterns: [/\b(decks?|slides?)\b/i],
    answer: "Deck Doctor reviews your pitch deck slide by slide the way an investor would (upload a PDF): what investors will push back on, the exact words to replace, missing slides, and the 5 changes that matter most.",
    signIn: true,
  },
  {
    patterns: [/\b(grants?|accelerators?|opportunit\w*|competitions?|programmes?|programs?|fellowships?|deadlines?|incubators?)\b/i],
    answer: "The Opportunities page lists grants, accelerators, competitions and open investor calls for African founders. Every listing links to the official page, shows its deadline, and is link-checked daily — closed or broken ones are hidden automatically.",
    signIn: true,
  },
  {
    patterns: [/\b(investor|vc|angel|fund|raise|fundrais|market intel)/i],
    answer: "Market Intelligence tracks over 5,000 funds, angels, DFIs and banks — with their deals, the sectors and countries they back, and how active they've been in the last 12 months. Sign in to filter by your sector and stage.",
    signIn: true,
  },
  {
    patterns: [/\b(dna|agent ?0|assessments?|archetypes?)\b/i],
    answer: "Founder DNA is a short assessment of how you think and operate as a founder. MyGee uses it in every tool, so the advice fits you.",
    signIn: true,
  },
  {
    patterns: [/\b(advisor|mentor|expert|consult)/i],
    answer: "You can book vetted operators and investors for 1:1 help — deck reviews, intros or strategy sessions — paid per engagement from the Advisors page.",
    signIn: true,
  },
  {
    patterns: [/\b(sign ?up|register|create (an )?account|log ?in|login|sign ?in|google|password|otp)\b/i],
    answer: "Sign up with email or Google from the Sign in page. If Google sign-in fails on your phone, you're probably inside an in-app browser (WhatsApp, Instagram, LinkedIn) — open the link in Chrome or Safari instead.",
  },
  {
    patterns: [/\b(privacy|private|secure|security|confidential)\b/i],
    answer: "Your Vault documents and chats are private to your account. Investors and advisors only see what you explicitly share with them.",
  },
  {
    patterns: [/\b(human|whatsapp|support|contact|talk to (a|someone))\b/i],
    answer: "Happy to connect you with the team — tap \"Talk to a human\" below to message us on WhatsApp.",
  },
  {
    patterns: [/\b(what is|what's|how does|how do(es)? (it|this|venture ?prep) work|about)\b/i, /^(hi|hello|hey)\b/i],
    answer: "VenturePrep gets African founders investor-ready: practise pitches with a simulated VC, get your deck reviewed, find grants and accelerators with live deadlines, and research which investors are actually writing cheques in your sector.",
    signIn: true,
  },
];

const GUEST_FALLBACK =
  "I can answer general questions about VenturePrep here. For advice on your startup — your deck, your raise, which investors fit you — sign in and I'll use your profile to help.";

export function veeGuestAnswer(text: string): VeeReply {
  const hit = FAQ.find((f) => f.patterns.some((p) => p.test(text)));
  if (!hit) return { reply: GUEST_FALLBACK, guest: true, suggest_sign_in: true };
  return { reply: hit.answer, guest: true, suggest_sign_in: !!hit.signIn };
}

export const VEE_GUEST_CHIPS = ["How does VenturePrep work?", "How much does it cost?", "Where do I find grants?"];

// ── Signed-in client ─────────────────────────────────────────────────────────
export async function askVee(args: { message: string; conversationId?: string | null; page?: string; pageLabel?: string }): Promise<VeeReply> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new VeeError("Your session has ended — sign in to keep chatting with MyGee.", "auth_required");

  const call = () => supabase.functions.invoke("vee-chat", {
    headers: functionRegionHeaders(),
    body: {
      message: args.message,
      conversation_id: args.conversationId ?? null,
      page: args.page,
      page_label: args.pageLabel,
    },
  });
  let { data, error } = await call();
  // No response at all (dropped mobile connection, server waking up): try once more.
  if (error && !(error as any).context) {
    await new Promise((r) => setTimeout(r, 1500));
    ({ data, error } = await call());
  }
  if (error) {
    const ctx = (error as any).context as Response | undefined;
    let detail = "";
    let code = "";
    try {
      const body = ctx ? await ctx.clone().json() : null;
      detail = body?.error || "";
      code = body?.code || "";
    } catch {
      /* non-JSON error body */
    }
    const status = ctx?.status ?? 0;
    if (status === 401 || code === "auth_required") throw new VeeError(detail || "Your session has ended — sign in again.", "auth_required");
    if (status === 429 || code === "rate_limited") throw new VeeError(detail || "MyGee is busy — try again shortly.", "rate_limited");
    if (status === 400) throw new VeeError(detail || "MyGee couldn't read that message.", "bad_request");
    if (!ctx) throw new VeeError("MyGee couldn't reach the server — check your internet connection and try again.", "unavailable");
    throw new VeeError(detail || `MyGee couldn't answer just now (error ${status}) — please try again.`, "unavailable");
  }
  return data as VeeReply;
}

export interface VeeHistoryMessage { id: string; role: "user" | "assistant"; content: string; escalate: boolean }

/** Latest conversation for the signed-in user (RLS limits it to their own rows). */
export async function loadLatestVeeConversation(): Promise<{ conversationId: string | null; messages: VeeHistoryMessage[] }> {
  const { data: conv } = await supabase.from("vee_conversations").select("id")
    .order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (!conv) return { conversationId: null, messages: [] };
  const { data: msgs } = await supabase.from("vee_messages").select("id, role, content, escalate")
    .eq("conversation_id", conv.id).order("created_at", { ascending: true }).limit(40);
  return { conversationId: conv.id, messages: (msgs ?? []) as VeeHistoryMessage[] };
}
