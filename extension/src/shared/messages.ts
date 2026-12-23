// Messages between the side panel, the service worker and the content script.
export type ContentRequest =
  | { type: "gee:snapshot" }
  | { type: "gee:insert"; field_id: string; text: string }
  | { type: "gee:choose"; field_id: string; values: string[] }
  | { type: "gee:options"; field_id: string }
  | { type: "gee:highlight"; field_id: string }
  | { type: "gee:active" }
  | { type: "gee:pick" }
  | { type: "gee:watch"; on: boolean }
  | { type: "gee:ping" }
  | { type: "gee:circle" }
  | { type: "gee:explain"; text: string }
  | { type: "gee:fill" };

export type RuntimeEvent =
  | { type: "gee:fields-changed"; count: number }
  | { type: "gee:field-chosen"; tabId: number; frameId: number };

/** Where inserted text goes, and whether VenturePrep knows that funder (server rules, no AI). */
export interface Funder { status: "known" | "seen" | "unknown"; name: string | null; destination: string; note: string }

// The in-box helper (content script) asks the service worker, which holds the sign-in.
export interface InlineField { question: string; help: string; page_url: string; top_url?: string; field: { tag?: string; type?: string; maxlength?: number | null; char_limit?: number | null; word_limit?: number | null; options?: string[] } }
export type InlineRequest =
  | ({ type: "gee:inline:suggest" } & InlineField)
  | ({ type: "gee:inline:draft"; spoken?: string; options?: boolean; ahead?: boolean } & InlineField)
  // "Say it": record in MyGee's offscreen page, then the words
  | { type: "gee:inline:voice-start" }
  | { type: "gee:inline:voice-stop"; language?: string }
  | { type: "gee:inline:voice-cancel" }
  | { type: "gee:inline:mic-allow" }
  | { type: "gee:inline:inserted"; answer_id: string | null; answer_text: string; matched: boolean; ask?: boolean }
  | { type: "gee:inline:feedback"; body: AnswerFeedback }
  | { type: "gee:inline:open-panel" }
  | { type: "gee:inline:event"; name: InlineEvent; props?: Record<string, string | number | boolean> }
  | { type: "gee:inline:settings" }
  // an uncaught error from MyGee's content script (content/crash.ts): name and first line only
  | { type: "gee:inline:crash"; code: "content_uncaught" | "content_unhandled"; message: string }
  // MyGee's scout (content/scout.ts): circle, explain, the badge on investor pages
  | { type: "gee:inline:capture"; text: string; links: string[]; page_url: string; page_title: string }
  | { type: "gee:inline:capture-track"; body: CaptureTrack }
  | { type: "gee:inline:explain"; text: string; page_url: string; page_title: string; question?: string }
  | { type: "gee:inline:investor-at"; page_url: string }
  | { type: "gee:inline:track-investor"; investor_id: string };

/** Product events the answer box sends (the worker adds the first-time ones and their timing). */
export type InlineEvent = "gee_inline_opened" | "gee_funder_warning_shown" | "gee_options_shown" | "gee_option_picked" | "gee_shortcut_used" | "gee_application_filled" | "gee_help_shown" | "gee_inserted_inline" | "gee_feedback_shown";
export const FEEDBACK_REASONS = [
  { key: "generic", label: "Too generic" },
  { key: "off_topic", label: "Off the question" },
  { key: "missing_key_point", label: "Missed my key point" },
  { key: "wrong_facts", label: "Wrong or old facts" },
  { key: "too_long", label: "Too long" },
  { key: "too_short", label: "Too short" },
  { key: "not_my_voice", label: "Doesn't sound like me" },
] as const;
export type FeedbackReason = typeof FEEDBACK_REASONS[number]["key"];
export interface AnswerFeedback { verdict: "good" | "mixed" | "poor"; reasons: FeedbackReason[]; note?: string; answer_ids: string[] }
export interface AnswerWishes { reasons: FeedbackReason[]; wishes: string; updated_at: string | null }
/** The founder's switches for the answer box (popup), read by the content script. */
export interface AssistSettings { auto: boolean; autodraft: boolean; slash: boolean; hidden: string[]; paused: boolean }
export interface InlineOption { style: "short" | "proof" | "story"; label: string; answer_id: string; answer: string; character_count: number; word_count: number; within_limit: boolean; warnings: string[]; missing: string[] }

export interface CaptureTrack {
  person_name?: string; person_title?: string; firm?: string; email?: string; linkedin_url?: string; website?: string; investor_id?: string; page_url?: string;
}
export interface Captured {
  kind: "person" | "fund" | "opportunity" | "company" | "other";
  person: { name: string; title: string | null; linkedin_url: string | null; email: string | null } | null;
  firm: string | null; is_investor: boolean | null; opportunity_name: string | null; summary: string | null;
}
export interface CaptureResult {
  captured: Captured;
  investor: { id: string; slug: string; name: string; investor_type: string | null; website: string | null; ticket_display: string | null; stages_focus: string[] | null; sectors_focus: string[] | null; profile_url: string; rounds: number; led: number } | null;
  fit: { sector: boolean | null; stage: boolean | null; country: boolean | null } | null;
  in_tracker: boolean; can_track: boolean;
}
export type Explained = { status: "ready"; plain: string; for_you: string | null; watch_out: string[] } | { status: "unclear"; message: string };

export type InlineReply =
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ok" }
  | { kind: "suggest"; direct: { key: string; label: string; values: Array<{ value: string; from: string }> } | null; saved: { id: string; answer: string } | null;
      can_draft: boolean; missing: string[]; basis: string | null; gaps: string[]; pages: string[]; funder: Funder | null }
  | { kind: "draft"; answer_id: string; answer: string; character_count: number; word_count: number; from: string[]; pages: string[]; missing: string[]; gaps: string[]; warnings: string[] }
  | { kind: "options"; options: InlineOption[]; charged: boolean; from: string[]; pages: string[]; gaps: string[] }
  | { kind: "insufficient"; message: string; missing: string[]; gaps: string[] }
  | { kind: "data"; data: unknown }
  /** after the 5th, 25th and 75th inserted answer: MyGee asks how its answers are */
  | { kind: "feedback"; round: number; answer_ids: string[] };
