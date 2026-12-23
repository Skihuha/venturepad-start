// ── gee: request bodies (validated with zod; unknown keys are dropped) ──────
import { z } from "npm:zod@3.23.8";

const s = (max: number) => z.string().trim().max(max);
const uuid = z.string().uuid();

export const PageField = z.object({
  field_id: s(100), label: s(1000).default(""), help: s(1000).optional(), tag: s(20).optional(), type: s(30).optional(),
  name: s(200).optional(), required: z.boolean().optional(), maxlength: z.number().int().positive().max(1_000_000).nullable().optional(),
  options: z.array(s(200)).max(50).optional(), accepts_file: z.boolean().optional(),
});
export const PageSnapshot = z.object({
  url: z.string().url().max(2000).refine((u) => /^https?:\/\//i.test(u), "Only web pages can be read"),
  title: s(300).default(""),
  main_text: z.string().max(80_000).default(""),
  headings: z.array(s(200)).max(80).default([]),
  sections: z.array(z.object({ heading: s(200).default(""), text: z.string().max(8000).default("") })).max(60).default([]),
  fields: z.array(PageField).max(150).default([]),
  iframes: z.array(z.object({ origin: s(300), readable: z.boolean() })).max(20).default([]),
  links_accepted_hint: z.boolean().optional(),
});

export const ClientErrorBody = z.object({ where: s(60).min(1), code: s(60).default("error"), message: s(300).default(""), request_id: s(64).optional(), route: s(120).optional() });
export const ClientEventBody = z.object({ name: z.enum(["gee_popup_opened", "gee_panel_opened", "gee_inline_opened", "gee_funder_warning_shown", "gee_first_open", "gee_every_page_on", "gee_circle",
  "gee_installed", "gee_welcome_done", "gee_first_help", "gee_first_insert", "gee_options_shown", "gee_option_picked", "gee_shortcut_used", "gee_application_filled", "gee_feedback_shown"]), props: z.record(z.union([z.string().max(80), z.number(), z.boolean()])).default({}) });
export const RegisterSession = z.object({ device_label: s(80).default("Chrome"), extension_version: s(20).optional() });

export const PageBody = z.object({ page: PageSnapshot });
export const AnalyseBody = z.object({ page: PageSnapshot, force: z.boolean().default(false) });
export const DetectBody = z.object({ page: PageSnapshot, application_id: uuid.optional() });

export const FieldLimits = z.object({
  tag: s(20).optional(), type: s(30).optional(), maxlength: z.number().int().positive().max(1_000_000).nullable().optional(),
  char_limit: z.number().int().positive().max(100_000).nullable().optional(), word_limit: z.number().int().positive().max(20_000).nullable().optional(),
  options: z.array(s(200)).max(50).optional(),
});
export const GenerateBody = z.object({
  question: s(2000).min(3),
  help: s(1000).default(""),
  field: FieldLimits.default({}),
  application_id: uuid.optional(),
  opportunity_id: uuid.optional(),
  tone: z.enum(["plain", "formal", "warm", "concise"]).default("plain"),
  instruction: s(500).default(""),
  reuse_memory_id: uuid.optional(),
  // "auto": the language the form is written in
  language: z.enum(["auto", "en", "fr", "pt", "sw", "ar"]).default("auto"),
  // the page the form is on: links the answer to the funder MyGee already checked there
  page_url: s(2000).optional(),
  // what the founder said for this answer ("Say it" in the answer box), transcribed
  spoken: s(3000).default(""),
  // three ways to answer (Short, With proof, Story) in one call; long answers only
  options: z.boolean().default(false),
  // drafted ahead, when the founder opened the application (not on a click)
  ahead: z.boolean().default(false),
});
export const FunderBody = z.object({ page_url: s(2000).min(8), top_url: s(2000).optional() });
export const TeamInviteBody = z.object({ label: s(80).optional() });
export const TeamJoinBody = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z2-9]{4}-?[A-Z2-9]{4}$/, "That code doesn't look right") });
export const InvestorAtPageBody = z.object({ page_url: s(2000).min(8) });
export const OutreachBody = z.object({ investor_id: uuid, to: s(120).optional(), tone: z.enum(["plain", "formal", "warm", "concise"]).default("plain") });
export const CaptureReadBody = z.object({
  text: s(4000).min(3), page_url: s(2000).default(""), page_title: s(300).default(""),
  links: z.array(z.string().max(500)).max(30).default([]),
});
export const CaptureTrackBody = z.object({
  person_name: s(120).optional(), person_title: s(160).optional(), firm: s(160).optional(),
  email: z.string().trim().email().max(200).optional(), linkedin_url: s(300).regex(/^https:\/\/www\.linkedin\.com\//).optional(),
  website: s(300).optional(), investor_id: uuid.optional(), page_url: s(2000).optional(),
});
export const ExplainBody = z.object({ text: s(3000).min(3), page_url: s(2000).default(""), page_title: s(300).default(""), question: s(300).default("") });
export const InvestorTrackBody = z.object({ investor_id: uuid, contact: s(120).optional(), email: z.string().trim().email().max(200).optional() });
export const SuggestBody = z.object({ question: s(2000).min(2), help: s(1000).default(""), field: FieldLimits.default({}), page_url: s(2000).optional(), top_url: s(2000).optional() });
export const ValidateBody = z.object({ answer: z.string().max(20000), question: s(2000).default(""), help: s(1000).default(""), field: FieldLimits.default({}) });
export const InsertLogBody = z.object({
  answer_id: uuid.optional(), application_id: uuid.optional(), field_id: s(100).optional(),
  answer_text: z.string().max(20000), matched: z.boolean(),
});

export const FEEDBACK_REASONS = ["generic", "off_topic", "wrong_facts", "too_long", "too_short", "not_my_voice", "missing_key_point"] as const;
export const AnswerFeedbackBody = z.object({
  verdict: z.enum(["good", "mixed", "poor"]),
  reasons: z.array(z.enum(FEEDBACK_REASONS)).max(7).default([]),
  note: z.string().max(600).optional(),
  answer_ids: z.array(uuid).max(20).default([]),
});
export const WishesBody = z.object({
  reasons: z.array(z.enum(FEEDBACK_REASONS)).max(7).default([]),
  wishes: z.string().max(600).default(""),
});

export const SaveMemoryBody = z.object({ question: s(2000).min(3), answer: z.string().trim().min(1).max(20000), application_id: uuid.optional(), answer_id: uuid.optional() });
export const UpdateMemoryBody = z.object({ question: s(2000).min(3).optional(), answer: z.string().trim().min(1).max(20000).optional() })
  .refine((b) => b.question || b.answer, "Send a question or an answer to change");

export const RequirementsBody = z.object({ page: PageSnapshot.optional(), opportunity_id: uuid.optional() })
  .refine((b) => b.page || b.opportunity_id, "Send a page or an opportunity_id");
export const RecommendBody = z.object({
  opportunity_id: uuid.optional(),
  requirements: z.array(z.object({ type: s(60), label: s(120).optional(), evidence: s(300).nullable().optional(), mandatory: z.boolean().default(false) })).max(30).optional(),
}).refine((b) => b.opportunity_id || b.requirements?.length, "Send an opportunity_id or requirements");

export const CreateRoomBody = z.object({ name: s(120).min(1), opportunity_id: uuid.optional(), file_ids: z.array(uuid).max(50).default([]) });
export const AddDocsBody = z.object({ file_ids: z.array(uuid).min(1).max(50) });
export const ShareBody = z.object({
  confirmed: z.literal(true, { errorMap: () => ({ message: "The founder must confirm sharing (confirmed: true)" }) }),
  label: s(120).optional(), recipient_email: z.string().email().max(200).optional(),
  expires_in_days: z.number().int().min(1).max(90).default(30),
  allow_download: z.boolean().default(false),
  require_email: z.boolean().default(false),
  password: z.string().min(6).max(100).optional(),
});
export const RevokeBody = z.object({ share_id: uuid.optional() });

export const STATUSES = ["discovered", "analysing", "eligible", "not_eligible", "considering", "in_progress", "awaiting_documents", "submitted", "successful", "unsuccessful", "withdrawn"] as const;
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
export const CreateTrackingBody = z.object({
  name: s(300).min(1), organisation: s(300).optional(), url: z.string().url().max(2000).optional(),
  deadline: isoDay.nullable().optional(), status: z.enum(STATUSES).default("considering"), opportunity_id: uuid.optional(),
}).refine((b) => b.status !== "submitted", "Mark an application submitted with PATCH and confirm_submitted: true");
export const PatchTrackingBody = z.object({
  status: z.enum(STATUSES).optional(), deadline: isoDay.nullable().optional(), notes: s(4000).nullable().optional(),
  documents_selected: z.array(z.object({ id: uuid, title: s(300) })).max(50).optional(),
  confirm_submitted: z.boolean().optional(),
}).refine((b) => Object.keys(b).length > 0, "Nothing to change");

export const FactBody = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{1,60}$/), value: z.string().trim().min(1).max(4000),
  as_of: isoDay.optional(), document_id: uuid.optional(),
});
