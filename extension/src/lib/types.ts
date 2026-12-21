// Response shapes of the gee API (see docs/G_API_REFERENCE.md).
export type AccountState = "suspended" | "no_subscription" | "expired" | "no_entitlement" | "allowance_used" | "free" | "active";
export interface Entitlement { state: AccountState; includes_gee: boolean; renews: boolean; package: { name: string; ends_at: string } | null; uses: { allowance: number; used: number; remaining: number } | null; free?: { allowance: number; used: number; remaining: number } | null; message: string | null }
export interface ExtensionVersions { min_version: string | null; latest_version: string | null; update_url: string | null }
export interface Me { user: { id: string; email: string | null; name: string | null }; session: { id: string; device_label: string; created_at: string } | null; entitlement: Entitlement; extension?: ExtensionVersions }
export interface SessionRow { id: string; device_label: string; created_at: string; last_seen_at: string; revoked_at: string | null; current: boolean }

export interface FieldInfo { field_id: string; label: string; help: string; tag: string; type: string; name: string; required: boolean; maxlength: number | null; options: string[]; accepts_file: boolean; frame: string | null; value_length: number }
export interface Snapshot { url: string; title: string; main_text: string; headings: string[]; sections: Array<{ heading: string; text: string }>; fields: FieldInfo[]; iframes: Array<{ origin: string; readable: boolean; src?: string }>; links_accepted_hint: boolean }

export interface PageAnalysis { kind: "opportunity_with_form" | "opportunity" | "application_form" | "none"; deadline: { date: string | null; passed: boolean }; embedded_forms: Array<{ origin: string; advice: string }>; form: { questions: number; file_uploads: number } }

export interface CriterionResult { kind: string; text: string; result: "matched" | "unmatched" | "unknown"; reason: string; hard: boolean }
export interface Recommendation { requirement: string; label: string; evidence: string | null; mandatory: boolean; status: "available" | "outdated" | "expired" | "unreadable" | "missing"; files: Array<{ id: string; title: string; dated: string | null; status: string; note: string | null }>; advice: string }
export interface Analysis {
  status: "analysed" | "no_opportunity"; message?: string; cached?: boolean;
  opportunity_id: string; application_id: string; name: string; organisation: string | null; summary: string; amount: string | null;
  deadline: string | null; deadline_passed: boolean;
  eligibility: { status: "eligible" | "not_eligible" | "unclear"; matched_criteria: CriterionResult[]; unmatched_criteria: CriterionResult[]; unknown_criteria: CriterionResult[] };
  fit_assessment: { score: number; meaning: string; breakdown: Array<{ part: string; points: number; out_of: number; why: string }>; gaps: string[]; recommendations: string[] };
  missing_information: string[]; required_documents: Recommendation[];
  attachments: { mode: string; accepts_links: boolean | null; data_room_link_suitable: boolean };
  conflicting_statements: string[]; vault_conflicts: Array<{ key: string; label: string; values: Array<{ value: string }> }>;
  page_instructions_ignored: boolean; confidence: "low" | "medium" | "high";
  sources?: Array<{ type: "page" | "vault"; url?: string; fact_id?: string; label?: string; origin?: string; verification?: string; from?: string }>;
  vault_coverage?: { facts: number; from_documents?: number; documents: number; documents_read?: VaultRead["documents_read"]; thin: boolean; known: string[]; basis?: string | null; gaps?: string[]; message: string | null };
}

export interface FieldLimits { tag?: string; type?: string; maxlength?: number | null; char_limit?: number | null; word_limit?: number | null }
export interface DetectedQuestion {
  field_id: string; question: string; help: string | null; type: string; required: boolean;
  limits: { character_limit: number | null; word_limit: number | null; maxlength: number | null; source: string };
  categories: Array<{ id: string; label: string }>; vault_ready: boolean; missing: Array<{ key: string; label: string }>; conflicts: string[];
  can_write: boolean; memory_matches: Array<{ id: string; similarity: number; outdated: boolean }>;
}
export interface Detection { questions: DetectedQuestion[]; total: number; embedded_forms: string[] }
export interface GenerateRequest { question: string; help?: string; field: FieldLimits; page_url?: string; application_id?: string; opportunity_id?: string; tone?: string; instruction?: string; reuse_memory_id?: string; spoken?: string; options?: boolean; ahead?: boolean }
export interface Warning { type: string; message: string; detail?: string }
export interface Generated {
  status: "ready"; answer_id: string; kind: "generated" | "reused"; question: string; generated_answer: string; language?: "en" | "fr" | "pt" | "sw" | "ar";
  character_limit: number | null; word_limit: number | null; maxlength: number | null; character_count: number; word_count: number; within_limit: boolean;
  counting_rule: string; vault_sources: Array<{ fact_id: string; key: string; label: string; value: string; verification: string; outdated: boolean; from?: string }>;
  missing_information: string[]; verification_warnings: Warning[]; memory_suggestions: Array<{ id: string; question: string; similarity: number; outdated: boolean }>;
  basis?: string | null; gaps?: string[]; pages_used?: string[];
  charged?: boolean;
  options?: AnswerOption[];
  requires_founder_review: true;
}
export interface Insufficient { status: "insufficient_information"; message: string; missing_information: Array<{ key: string; label: string }>; ask_founder: Array<{ key: string; prompt: string }>; basis?: string | null; gaps?: string[] }
export interface Suggestion {
  question: string; type: string;
  direct: { key: string; label: string; values: Array<{ value: string; from: string; fact_id: string }> } | null;
  saved: { id: string; question: string; answer: string; similarity: number } | null;
  can_draft: boolean; missing: string[]; conflicts: Array<{ label: string; values: string[] }>; basis: string | null; gaps: string[]; unread_files: boolean; pages?: string[];
  funder?: import("../shared/messages").Funder | null;
}
export interface VaultRead { documents_read: Array<{ file_id: string; title: string; kind: string; pages: number; facts: number; status: string }>; facts_from_documents: number; basis: string | null; gaps: string[]; conflicts: Array<{ label: string; values: string[] }> }
export interface Validation { character_count: number; character_count_utf16: number; word_count: number; character_limit: number | null; word_limit: number | null; maxlength: number | null; within_limit: boolean; verification_warnings: Warning[] }

export interface Paged<R> { items: R[]; page: number; limit: number; has_more: boolean }
export interface ApplicationRow { id: string; name: string; organisation: string | null; url: string | null; deadline: string | null; status: string; eligibility: string | null; fit_score: number | null; submitted_at: string | null; last_activity_at: string }
export interface ApplicationDetail extends ApplicationRow { questions: Array<{ id: string; question: string }>; answers: Array<{ id: string; answer: string; inserted_at: string | null }>; approved_answers: Array<{ id: string; question: string; answer: string }>; opportunity_id: string | null; notes: string | null }
export interface MemoryMatch { id: string; question: string; answer: string; similarity?: number; outdated?: boolean; updated_at: string }

export interface Recommendations { recommendations: Recommendation[]; summary: { required: number; available: number; missing: number; needs_attention: number }; data_room_link: { suitable: boolean; note: string } }
export interface ClassifiedDoc { id: string; title: string; types: string[]; dated: string | null; valid_until: string | null; problems: string[] }
export interface Room { id: string; name: string; documents: Array<{ file_id: string; title: string }>; links: Array<{ id: string; url: string; state: "active" | "revoked" | "expired"; expires_at: string | null; allow_download: boolean; has_password: boolean; total_views: number }> }
export interface ShareResult { share_id: string; url: string; expires_at: string; allow_download: boolean; has_password: boolean; note: string }
export interface FactsView { facts: Array<{ id: string; key: string; label: string; value: string; origin: string; verification: string; outdated: boolean; updated_at: string | null; from?: string }>; conflicts: Array<{ key: string; label: string; values: Array<{ value: string; origin: string }> }>; vault_url: string }

export type Slot = "pitch_deck" | "financial_model" | "cap_table" | "other";
export interface SlotFile { id: string; title: string; pages: number; version: number; updated_at: string | null; read: { status: string; facts: number } | null }
export interface VaultFiles { slots: Record<"pitch_deck" | "financial_model" | "cap_table", SlotFile | null>; other_files: number; facts_from_documents: number; basis: string | null; gaps: string[]; max_bytes: number; types: string[] }
export interface Uploaded {
  file: { id: string; title: string; slot: Slot; kind: string | null; pages: number; version: number; already_in_vault: boolean };
  read: VaultRead["documents_read"][number] | null; note: string | null; message: string; facts_from_documents: number; basis: string | null; gaps: string[];
}

export interface InvestorAtPage {
  investor: null | { id: string; slug: string; name: string; investor_type: string; description: string; website: string | null; countries_focus: string[]; sectors_focus: string[]; stages_focus: string[]; ticket_display: string | null; application_url: string | null; verification_status: string; profile_url: string };
  team?: Array<{ name: string; title: string | null; level: string; email: string | null; linkedin: string | null; source: string | null }>;
  fit?: { sector: boolean | null; stage: boolean | null; country: boolean | null } | null;
  in_tracker?: boolean;
  record?: FundRecord | null;
}
export interface FundRecord { co_investors: Array<{ slug: string; name: string; rounds: number; they_led: number; you_led: number }>; round_size: { p25: number; median: number; p75: number; n: number } | null }
export type Outreach = { status: "ready"; investor_id: string; subject: string; body: string; missing: string[] } | { status: "insufficient_information"; message: string };
export interface TeamView { role: "solo" | "owner" | "member"; id?: string | null; owner?: { name: string | null }; max_members?: number; members: Array<{ id: string; status: "member" | "invited"; name: string | null; label: string | null; expires_at: string | null }> }

/** One of three ways to answer (Short, With proof, Story), from generate-answer with options. */
export interface AnswerOption { style: "short" | "proof" | "story"; label: string; answer_id: string; answer: string; character_count: number; word_count: number; within_limit: boolean; warnings: Warning[]; missing_information: string[] }
