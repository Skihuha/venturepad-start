// ═══════════════════════════════════════════════════════════════════
// FILE: types/chat.ts
// PURPOSE: Types for VentureChat (Vee AI co-founder) feature
// SOURCE OF TRUTH: frontend/src/components/layout/VentureChat.tsx
//                  and backend/app/routers/chat.py
// ═══════════════════════════════════════════════════════════════════

// ── SECTION: Memory Types ─────────────────────────────────────────

/** Persisted cross-session memory stored in localStorage under "vp_cf_mem" */
export interface CfMemory {
  sessionCount: number;
  lastSeen: string;                          // ISO timestamp
  chatHistory: { role: string; content: string }[];
  completedModules: string[];                // e.g. ["agent0", "deck_upload"]
  hasEverOpened: boolean;
}

// ── SECTION: Message Types ────────────────────────────────────────

/** Internal chat message with UI metadata (used inside VentureChat component) */
export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  showEscalate?: boolean;
}

/** Minimal role+content shape sent to/from backend API */
export interface ChatHistoryEntry {
  role: string;
  content: string;
}

// ── SECTION: API Types ────────────────────────────────────────────

/** POST /chat/ventureprep response */
export interface ChatResponse {
  reply: string;
  ok: boolean;
  escalate_whatsapp?: boolean;
}

/** Context block sent with each chat request */
export interface ChatContext {
  current_page: string;
  page_label: string;
  user_goal: string;
  session_count: number;
  completed_modules: string[];
  is_first_session: boolean;
  available_features: string[];
}

// ── SECTION: UI Utility Types ─────────────────────────────────────

/** Suggested prompt chip shown in empty state */
export interface PromptChip {
  label: string;
  value: string;
}
