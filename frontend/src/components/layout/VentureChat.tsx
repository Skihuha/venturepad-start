/**
 * VentureChat — Vee, Your AI Co-Founder
 *
 * Design principles:
 * - NEVER auto-opens on page load (old behaviour). Pops up too soon = feels pushy.
 * - Gentle pulse on the button after idle threshold — invites, doesn't interrupt.
 * - Persistent cross-session memory via localStorage.
 * - Context-aware suggested prompts per page.
 * - WhatsApp escalation when Vee detects the question needs a human.
 */

import { useState, useRef, useEffect, useCallback } from "react";
import { X, Send, Phone } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";

// ═══════════════════════════════════════════════════════════════════
// FILE: VentureChat.tsx
// PURPOSE: Vee AI co-founder chat widget — floating button, cross-session memory, WhatsApp escalation
// KEY SECTIONS: (auto-generated — grep "SECTION:" to find line numbers)
//   • Memory constants & CfMemory interface
//   • Memory load/save helpers (loadMem, saveMem)
//   • Page context & prompt chips helpers
//   • Message interface & component state
//   • Cross-session memory restore (mount useEffect)
//   • Proactive pulse effect
//   • Event handlers (sendMessage, handleClose, persistMessages)
//   • WhatsApp escalation logic (inline in sendMessage)
//   • Chat UI render (window, messages, typing indicator)
//   • Footer / input / WhatsApp link render
//   • Floating button render
// EXTERNAL DEPS: apiClient (/chat/ventureprep), framer-motion, react-router-dom location, localStorage
// ═══════════════════════════════════════════════════════════════════

// ── SECTION: Memory Constants & CfMemory Interface ───────────────────────────

const MEMORY_KEY  = "vp_cf_mem";
const WA_NUMBER   = (import.meta.env.VITE_WHATSAPP_NUMBER as string) || "1234567890";
const WA_CLEAN    = WA_NUMBER.replace(/\D/g, "");
const WA_BASE     = `https://wa.me/${WA_CLEAN}?text=Hi%20VenturePrep!%20I%20need%20help%20getting%20investor-ready.`;

// Stable session ID per browser tab — sent to backend so conversation is persisted server-side
function getSessionId(): string {
  const KEY = "vp_chat_session_id";
  let id = sessionStorage.getItem(KEY);
  if (!id) {
    id = `sess_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    sessionStorage.setItem(KEY, id);
  }
  return id;
}

interface CfMemory {
  sessionCount:     number;
  lastSeen:         string;
  chatHistory:      { role: string; content: string }[];
  completedModules: string[];   // e.g. ["agent0", "deck_upload"]
  hasEverOpened:    boolean;
}

// ── SECTION: Memory Load / Save Helpers ──────────────────────────────────────
function loadMem(): CfMemory {
  try {
    const r = localStorage.getItem(MEMORY_KEY);
    if (r) return JSON.parse(r);
  } catch {}
  return { sessionCount: 0, lastSeen: "", chatHistory: [], completedModules: [], hasEverOpened: false };
}

function saveMem(m: CfMemory) {
  try { localStorage.setItem(MEMORY_KEY, JSON.stringify(m)); } catch {}
}

// ── SECTION: Page Context & Prompt Chips Helpers ─────────────────────────────

interface PageCtx { page: string; goal: string }

function pageCtx(pathname: string): PageCtx {
  if (pathname.includes("/agent0"))     return { page: "Agent 0 — Founder DNA",             goal: "Founder DNA Assessment" };
  if (pathname.includes("/deck"))       return { page: "Deck Master — Pitch Deck Tools",     goal: "Building a Pitch Deck" };
  if (pathname.includes("/simulation")) return { page: "Investor Simulation — Mock Meetings", goal: "VC Simulation" };
  if (pathname.includes("/investors"))  return { page: "Investor Database — 40+ profiles",   goal: "Sourcing Capital" };
  if (pathname.includes("/project"))    return { page: "Founder Vault — Knowledge Base",      goal: "Organizing Knowledge" };
  if (pathname.includes("/dashboard"))  return { page: "Dashboard — Readiness Overview",      goal: "Reviewing Progress" };
  if (pathname.includes("/toolbox"))    return { page: "Agent Toolbox — Financial Tools",     goal: "Financial Modeling" };
  if (pathname.includes("/pitch"))      return { page: "Pitch Master — Delivery Coach",       goal: "Pitch Delivery" };
  if (pathname.includes("/crm"))        return { page: "Investor CRM — Pipeline Tracker",     goal: "Tracking Outreach" };
  return { page: "VenturePrep Platform", goal: "Exploring Platform" };
}

function promptChips(pathname: string): string[] {
  if (pathname.includes("/dashboard"))  return ["What should I tackle first?", "How do I raise my readiness?", "Which investors match me?"];
  if (pathname.includes("/agent0"))     return ["What is my founder archetype?", "What do I do after Agent 0?", "How accurate is this report?"];
  if (pathname.includes("/deck"))       return ["Classic VC vs Story First — which?", "What makes a great opening slide?", "How do I get AI review?"];
  if (pathname.includes("/simulation")) return ["How hard is the simulation?", "What do VCs always ask?", "How many credits does this use?"];
  if (pathname.includes("/investors"))  return ["How are investors matched to me?", "What's a hidden gem investor?", "How do I reach out?"];
  if (pathname.includes("/project"))    return ["What should I put in my Vault?", "How does Vee use my Vault data?", "Can I upload documents?"];
  if (pathname.includes("/toolbox"))    return ["What is a SAFE note?", "How do I model my runway?", "SAFE vs loan — which is better?"];
  if (pathname.includes("/crm"))        return ["How does AI enrichment work?", "How do I track my pipeline?", "What data does the CRM pull?"];
  return ["How does VenturePrep work?", "What should I do first?", "How many credits do I need?"];
}

// ── SECTION: Message Interface & Component State ──────────────────────────────

interface Message {
  id:            string;
  role:          "user" | "assistant";
  content:       string;
  showEscalate?: boolean;
}

export function VentureChat() {
  const [open,    setOpen]    = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input,   setInput]   = useState("");
  const [loading, setLoading] = useState(false);
  const [pulsing, setPulsing] = useState(false);   // gentle nudge — button only
  const [mem,     setMem]     = useState<CfMemory>(loadMem);

  const bottomRef          = useRef<HTMLDivElement>(null);
  const inputRef           = useRef<HTMLInputElement>(null);
  const location           = useLocation();
  const sessionClosedRef   = useRef(false);   // user dismissed chat this session
  const proactiveFiredRef  = useRef(false);   // only one proactive pulse per session

  // ── SECTION: Cross-Session Memory Restore (mount useEffect) ──────────────────
  useEffect(() => {
    const m = loadMem();
    const updated: CfMemory = {
      ...m,
      sessionCount: m.sessionCount + 1,
      lastSeen: new Date().toISOString(),
    };
    saveMem(updated);
    setMem(updated);

    // Restore the last 6 messages for conversational continuity
    if (m.chatHistory.length > 0) {
      const restored = m.chatHistory.slice(-6).map((h, i) => ({
        id:      `r-${i}`,
        role:    h.role as "user" | "assistant",
        content: h.content,
      }));
      setMessages(restored);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── SECTION: Proactive Pulse Effect ──────────────────────────────────────────
  // ── Smart proactive pulse (NOT auto-open) ────────────────────────────────────
  // First session → 12 s on dashboard/home; returning → 90 s idle on any page.
  // Only fires once per session; never if user already closed chat.
  useEffect(() => {
    if (proactiveFiredRef.current || sessionClosedRef.current) return;

    const m = loadMem();
    const isFirstSession = m.sessionCount <= 1;
    const onHighValue    = location.pathname.includes("/dashboard") || location.pathname === "/";

    // Only nudge first-session users on the dashboard, or returning users after long idle
    if (!isFirstSession && !onHighValue) return;

    const delay = isFirstSession ? 12_000 : 90_000;

    const timer = setTimeout(() => {
      if (!open && !sessionClosedRef.current && !proactiveFiredRef.current) {
        setPulsing(true);
        proactiveFiredRef.current = true;
      }
    }, delay);

    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // ── Stop pulsing on open; focus input ────────────────────────────────────────
  useEffect(() => {
    if (open) {
      setPulsing(false);
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [open]);

  // ── Auto-scroll ───────────────────────────────────────────────────────────────
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ── SECTION: Event Handlers (persistMessages, sendMessage, handleClose) ──────
  // ── Persist messages to memory ────────────────────────────────────────────────
  const persistMessages = useCallback((msgs: Message[]) => {
    const hist = msgs.map(m => ({ role: m.role, content: m.content }));
    const m    = loadMem();
    const upd  = { ...m, chatHistory: hist.slice(-20) };
    saveMem(upd);
    setMem(prev => ({ ...prev, chatHistory: upd.chatHistory }));
  }, []);

  // ── Send message ──────────────────────────────────────────────────────────────
  const sendMessage = async (text?: string) => {
    const msg = (text ?? input).trim();
    if (!msg || loading) return;
    setInput("");

    const userMsg: Message = { id: `u-${Date.now()}`, role: "user", content: msg };
    const next = [...messages, userMsg];
    setMessages(next);
    setLoading(true);

    try {
      const m            = loadMem();
      const { page, goal } = pageCtx(location.pathname);

      const res = await apiClient.post<{ reply: string; escalate_whatsapp?: boolean }>("/chat/ventureprep", {
        messages: next.map(x => ({ role: x.role, content: x.content })),
        session_id: getSessionId(),
        context: {
          current_page:       location.pathname,
          page_label:         page,
          user_goal:          goal,
          session_count:      m.sessionCount,
          completed_modules:  m.completedModules,
          is_first_session:   m.sessionCount <= 1,
          available_features: [
            "Agent 0 — Founder DNA", "Deck Master", "Investor Simulation",
            "Pitch Master", "DIY King", "Investor Database", "Founder Vault",
            "Agent Toolbox (calculators)", "Investor CRM",
          ],
        },
        mode: "PASSIVE",
      });

      const escalate  = res.escalate_whatsapp || res.reply.includes("[WHATSAPP]");
      const cleanText = res.reply.replace("[WHATSAPP]", "").trim();

      const botMsg: Message = {
        id:          `b-${Date.now()}`,
        role:        "assistant",
        content:     cleanText,
        showEscalate: escalate,
      };

      const final = [...next, botMsg];
      setMessages(final);
      persistMessages(final);

    } catch {
      const errMsg: Message = {
        id:           `e-${Date.now()}`,
        role:         "assistant",
        content:      "I'm having trouble connecting right now. For immediate help, reach us directly on WhatsApp.",
        showEscalate: true,
      };
      setMessages(prev => [...prev, errMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setOpen(false);
    sessionClosedRef.current = true;
  };

  // ── Derived state ─────────────────────────────────────────────────────────────
  const isReturning = mem.sessionCount > 1;
  const chips       = promptChips(location.pathname);
  const showEmpty   = messages.length === 0;

  const greeting = isReturning
    ? `Welcome back — session ${mem.sessionCount}. I have context from our previous conversations. What are we working on?`
    : "Hey — I'm Vee, your AI co-founder. I know every corner of VenturePrep and I'm here to guide you strategically. What are we building?";

  // ── SECTION: Chat UI Render ───────────────────────────────────────────────────
  return (
    <>
      {/* ── Chat window ──────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="fixed bottom-[6rem] sm:bottom-[5.5rem] right-2 sm:right-6 z-[100] w-[calc(100vw-16px)] sm:w-[370px] max-w-[370px] flex flex-col rounded-[8px] shadow-none overflow-hidden bg-card border border-border/40"
            style={{ maxHeight: "min(540px, calc(100vh - 120px))" }}
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-border/40 flex items-center gap-3 bg-card shrink-0">
              <div className="h-10 w-10 rounded-full bg-[#0055FF] flex items-center justify-center shrink-0">
                <span className="font-black text-white text-[17px] select-none leading-none">V</span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-[#0055FF] text-[15px] leading-none">Vee</h3>
                  <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-black uppercase tracking-wide">
                    {isReturning ? `Session ${mem.sessionCount}` : "New"}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  {isReturning ? "Memory active · Co-Founder AI" : "AI Co-Founder · VenturePrep"}
                </p>
              </div>
              <button
                onClick={handleClose}
                className="h-7 w-7 rounded-full flex items-center justify-center hover:bg-muted text-muted-foreground shrink-0 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Messages */}
            <div
              className="flex-1 overflow-y-auto p-4 space-y-3 bg-background custom-scrollbar"
              style={{ minHeight: "180px", maxHeight: "310px" }}
            >
              {/* Empty state — greeting + chips */}
              {showEmpty && (
                <div className="space-y-3 animate-fade-in">
                  <div className="bg-muted border border-border/30 px-4 py-3 rounded-[8px] rounded-bl-sm max-w-[90%]">
                    <p className="text-[13px] text-foreground leading-relaxed">{greeting}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {chips.map((chip, i) => (
                      <button
                        key={i}
                        onClick={() => sendMessage(chip)}
                        className="text-[11px] px-2.5 py-1.5 rounded-full border border-border/50 bg-card hover:bg-primary/5 hover:border-primary/30 text-foreground/70 hover:text-foreground transition-all leading-none"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Message list */}
              {messages.map(m => (
                <div key={m.id} className={cn("flex flex-col gap-1", m.role === "user" ? "items-end" : "items-start")}>
                  <div className={cn(
                    "max-w-[88%] px-3.5 py-2.5 rounded-[8px] text-[13px] leading-relaxed",
                    m.role === "user"
                      ? "bg-[#0055FF] text-white rounded-br-sm"
                      : "bg-muted text-foreground border border-border/30 rounded-bl-sm",
                  )}>
                    {m.content}
                  </div>

                  {/* WhatsApp escalation inline */}
                  {m.showEscalate && (
                    <a
                      href={WA_BASE}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline ml-1 mt-0.5"
                    >
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current shrink-0">
                        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                      </svg>
                      Continue on WhatsApp
                    </a>
                  )}
                </div>
              ))}

              {/* Typing indicator */}
              {loading && (
                <div className="flex gap-1 px-3.5 py-3 rounded-[8px] rounded-bl-sm bg-muted border border-border/30 w-fit">
                  {[0, 150, 300].map(d => (
                    <span
                      key={d}
                      className="h-1.5 w-1.5 rounded-full bg-muted-foreground/50 animate-bounce"
                      style={{ animationDelay: `${d}ms` }}
                    />
                  ))}
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* ── SECTION: Footer / Input / WhatsApp Link Render ─────────────────── */}
            <div className="px-4 pb-4 pt-2.5 bg-background border-t border-border/40 shrink-0 space-y-2">
              <div className="flex items-center bg-card border border-border hover:border-muted-foreground/40 rounded-[8px] overflow-hidden focus-within:border-[#0055FF] focus-within:ring-1 focus-within:ring-[#0055FF] transition-all">
                <input
                  ref={inputRef}
                  disabled={loading}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && sendMessage()}
                  placeholder="Ask your co-founder anything..."
                  className="flex-1 bg-transparent border-none px-4 py-3 text-[13px] outline-none text-foreground placeholder:text-muted-foreground/50"
                />
                <button
                  onClick={() => sendMessage()}
                  disabled={loading || !input.trim()}
                  className="h-10 w-10 flex items-center justify-center text-[#0055FF] disabled:text-muted/40 shrink-0 transition-colors"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center justify-between px-0.5">
                <p className="text-[10px] text-muted-foreground/50">Memory active · Context-aware</p>
                <a
                  href={WA_BASE}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  <Phone className="h-3 w-3" />
                  Talk to a human
                </a>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── SECTION: Floating Button Render ──────────────────────────────────── */}
      <button
        data-tour="venture-chat"
        onClick={() => { setOpen(o => !o); sessionClosedRef.current = false; }}
        aria-label="Open co-founder chat"
        className={cn(
          "fixed bottom-20 sm:bottom-6 right-3 sm:right-10 w-11 h-11 sm:w-[3.25rem] sm:h-[3.25rem] z-[98] flex items-center justify-center rounded-full transition-all hover:scale-105 active:scale-95 shadow-md",
          pulsing && !open ? "animate-pulse" : "",
        )}
        style={{
          background: "#0055FF",
          boxShadow:  pulsing && !open
            ? "0 0 0 8px rgba(0,85,255,0.15), 0 6px 24px rgba(0,85,255,0.5)"
            : "0 6px 24px rgba(0,85,255,0.4)",
        }}
      >
        <span className="font-black text-white text-[18px] select-none leading-none">V</span>

        {/* Nudge badge — only when pulsing and closed */}
        {pulsing && !open && (
          <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-brand-400 border-2 border-background flex items-center justify-center text-[8px] font-black text-black leading-none animate-bounce">
            !
          </span>
        )}
      </button>
    </>
  );
}
