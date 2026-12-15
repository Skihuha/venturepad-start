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
  | { type: "gee:ping" };

export type RuntimeEvent =
  | { type: "gee:fields-changed"; count: number }
  | { type: "gee:field-chosen"; tabId: number; frameId: number };

/** Where inserted text goes, and whether VenturePrep knows that funder (server rules, no AI). */
export interface Funder { status: "known" | "seen" | "unknown"; name: string | null; destination: string; note: string }

// The in-box helper (content script) asks the service worker, which holds the sign-in.
export interface InlineField { question: string; help: string; page_url: string; top_url?: string; field: { tag?: string; type?: string; maxlength?: number | null; char_limit?: number | null; word_limit?: number | null; options?: string[] } }
export type InlineRequest =
  | ({ type: "gee:inline:suggest" } & InlineField)
  | ({ type: "gee:inline:draft" } & InlineField)
  | { type: "gee:inline:inserted"; answer_id: string | null; answer_text: string; matched: boolean }
  | { type: "gee:inline:open-panel" }
  | { type: "gee:inline:event"; name: "gee_inline_opened" | "gee_funder_warning_shown" };

export type InlineReply =
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ok" }
  | { kind: "suggest"; direct: { key: string; label: string; values: Array<{ value: string; from: string }> } | null; saved: { id: string; answer: string } | null;
      can_draft: boolean; missing: string[]; basis: string | null; gaps: string[]; pages: string[]; funder: Funder | null }
  | { kind: "draft"; answer_id: string; answer: string; character_count: number; word_count: number; from: string[]; pages: string[]; missing: string[]; gaps: string[]; warnings: string[] }
  | { kind: "insufficient"; message: string; missing: string[]; gaps: string[] };
