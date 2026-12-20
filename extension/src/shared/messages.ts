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
  | { type: "gee:explain"; text: string };

export type RuntimeEvent =
  | { type: "gee:fields-changed"; count: number }
  | { type: "gee:field-chosen"; tabId: number; frameId: number };

/** Where inserted text goes, and whether VenturePrep knows that funder (server rules, no AI). */
export interface Funder { status: "known" | "seen" | "unknown"; name: string | null; destination: string; note: string }

// The in-box helper (content script) asks the service worker, which holds the sign-in.
export interface InlineField { question: string; help: string; page_url: string; top_url?: string; field: { tag?: string; type?: string; maxlength?: number | null; char_limit?: number | null; word_limit?: number | null; options?: string[] } }
export type InlineRequest =
  | ({ type: "gee:inline:suggest" } & InlineField)
  | ({ type: "gee:inline:draft"; spoken?: string } & InlineField)
  // "Say it": record in Gee's offscreen page, then the words
  | { type: "gee:inline:voice-start" }
  | { type: "gee:inline:voice-stop"; language?: string }
  | { type: "gee:inline:voice-cancel" }
  | { type: "gee:inline:mic-allow" }
  | { type: "gee:inline:inserted"; answer_id: string | null; answer_text: string; matched: boolean }
  | { type: "gee:inline:open-panel" }
  | { type: "gee:inline:event"; name: "gee_inline_opened" | "gee_funder_warning_shown" }
  // Gee's scout (content/scout.ts): circle, explain, the badge on investor pages
  | { type: "gee:inline:capture"; text: string; links: string[]; page_url: string; page_title: string }
  | { type: "gee:inline:capture-track"; body: CaptureTrack }
  | { type: "gee:inline:explain"; text: string; page_url: string; page_title: string; question?: string }
  | { type: "gee:inline:investor-at"; page_url: string }
  | { type: "gee:inline:track-investor"; investor_id: string };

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
  | { kind: "insufficient"; message: string; missing: string[]; gaps: string[] }
  | { kind: "data"; data: unknown };
