/**
 * VentureChat — MyGee, your co-founder (option B)
 *
 * - Signed out → GUEST mode: answers from a fixed FAQ in the browser (no LLM
 *   call, nothing stored) and invites the visitor to sign in for advice on
 *   their own startup.
 * - Signed in  → MEMBER mode: the `vee-chat` Edge Function (JWT-verified,
 *   rate-limited). History lives server-side per account, so it follows the
 *   user across devices and is never visible to the next person on a shared
 *   browser.
 * - Session ends mid-chat → input is replaced by a "sign in again" prompt.
 * - Logout or account switch → the on-screen conversation is cleared at once.
 */
import { GeeTaskCard } from "@/components/g/GeeTasks";
import type { GeeTask } from "@/lib/gee-tasks";
import { useState, useRef, useEffect } from "react";
import { X, Send, Phone, LogIn, RotateCcw } from "@/components/icons";
import { useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { askVee, loadLatestVeeConversation, veeGuestAnswer, VeeError, VEE_GUEST_CHIPS } from "@/lib/vee";
import { HUMAN_LINK } from "@/lib/contact";
import { useQuery } from "@tanstack/react-query";
import { loadFounderPath } from "@/lib/founder-path";
import { GAvatar } from "@/components/g/GAvatar";
import { HoldToTalk, canHoldToTalk } from "@/components/g/HoldToTalk";
import { GeeDrawing } from "@/components/g/GeeDrawing";
import { drawFor, type DrawRequest } from "@/lib/gee-draw";
import { trackEvent } from "@/lib/funnel";

// ── SECTION: Constants ───────────────────────────────────────────────────────
const WA_LINK: string | null = HUMAN_LINK;
const LEGACY_MEMORY_KEYS = ["vp_cf_mem", "vp_chat_session_id"]; // old shared-browser history — removed on load
const NUDGE_KEY = "vp_vee_nudged";

// Pages where the widget must not appear.
const HIDDEN_ON = [/^\/auth\/callback/, /^\/login/, /^\/auth$/];

// ── SECTION: Page context & prompt chips ─────────────────────────────────────
function pageLabel(pathname: string): string {
  if (pathname.includes("/agent0")) return "Founder DNA";
  if (pathname.includes("/deck")) return "Deck Doctor";
  if (pathname.includes("/simulation")) return "Pitch Simulator";
  if (pathname.includes("/market-intelligence")) return "Market";
  if (pathname.includes("/opportunities")) return "Funding calls";
  if (pathname.includes("/project")) return "Founder Vault";
  if (pathname.includes("/dashboard")) return "Home";
  if (pathname.startsWith("/programme")) return "My programme";
  if (pathname.startsWith("/portal")) return "Programme portal";
  if (pathname.includes("/toolbox")) return "Toolbox";
  if (pathname.includes("/pitch")) return "Pitch Master";
  if (pathname.includes("/crm")) return "Investor tracker";
  return "VenturePrep";
}

function memberChips(pathname: string): string[] {
  if (pathname.includes("/dashboard")) return ["What should I tackle first?", "How do I raise my readiness?", "Which investors match me?"];
  if (pathname.startsWith("/programme")) return ["What's next in my programme?", "Remind me to follow up with an investor", "Ask my programme for help"];
  if (pathname.startsWith("/portal")) return ["Who needs a hand this week?", "What should our next session be about?", "Who hasn't started yet?"];
  if (pathname.includes("/opportunities")) return ["Which of these fit my startup?", "Grant or accelerator — which first?", "What's closing soonest?"];
  if (pathname.includes("/market-intelligence")) return ["Who's active in my country?", "Which sectors are getting funded?", "How do I approach a lead investor?"];
  if (pathname.includes("/deck")) return ["What makes a great opening slide?", "Classic VC vs story-first deck?", "How does Deck Doctor review my deck?"];
  if (pathname.includes("/simulation")) return ["What do VCs always ask?", "How hard is the simulation?", "How do I handle tough questions?"];
  if (pathname.includes("/toolbox")) return ["What is a SAFE note?", "How do I model my runway?", "SAFE vs loan — which is better?"];
  return ["What should I do first?", "Which investors match me?", "How do I get investor-ready?"];
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  showEscalate?: boolean;
  signInPrompt?: boolean;
  /** MyGee draws the answer (lib/gee-draw.ts) from real data, under the reply. */
  draw?: DrawRequest;
  /** Prepared by MyGee from this message: done only on a yes. */
  task?: GeeTask;
}

/** `aboveTabBar`: inside the signed-in app, where phones have the bottom tab bar. */
export function VentureChat({ aboveTabBar = false }: { aboveTabBar?: boolean } = {}) {
  const { isAuthenticated, isLoading: authLoading, user } = useAuthStore();
  const userId = user?.id ?? null;
  const location = useLocation();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [voiceLine, setVoiceLine] = useState("");
  const canTalk = useRef(canHoldToTalk()).current;
  const [loading, setLoading] = useState(false);
  const [pulsing, setPulsing] = useState(false);
  // Phones: tuck the button away while the founder types in a page field or scrolls down,
  // so it never sits on top of what they're working on. Back as soon as they scroll up.
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    const phone = () => window.matchMedia("(max-width: 767px)").matches;
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - lastY) < 8) return;
      setTucked(phone() && y > lastY && y > 120);
      lastY = y;
    };
    const isField = (t: EventTarget | null) => t instanceof HTMLElement && !t.closest("[data-vee-panel]")
      && (t.matches("input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select") || t.isContentEditable);
    const onFocusIn = (e: FocusEvent) => { if (phone() && isField(e.target)) setTucked(true); };
    const onFocusOut = (e: FocusEvent) => { if (isField(e.target)) setTucked(false); };
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => { window.removeEventListener("scroll", onScroll); document.removeEventListener("focusin", onFocusIn); document.removeEventListener("focusout", onFocusOut); };
  }, []);
  const phoneBottom = aboveTabBar ? "calc(76px + env(safe-area-inset-bottom, 0px))" : "calc(16px + env(safe-area-inset-bottom, 0px))";
  // "Ask a follow-up" from Ask MyGee about this (GeePointer): open with the question started.
  useEffect(() => {
    const onAsk = (e: Event) => {
      const text = (e as CustomEvent<{ text?: string }>).detail?.text;
      setOpen(true);
      if (text) setInput(text.slice(0, 500));
      setTimeout(() => inputRef.current?.focus(), 150);
    };
    window.addEventListener("vp:gee-ask", onAsk);
    return () => window.removeEventListener("vp:gee-ask", onAsk);
  }, []);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const loadedForRef = useRef<string | null>(null);

  const member = isAuthenticated && !!userId;
  const { data: founderPath } = useQuery({
    queryKey: ["founder-path"], queryFn: loadFounderPath, staleTime: 60_000,
    enabled: member && open && user?.role === "founder",
  });

  // ── Remove the old browser-wide history (privacy cleanup) ──────────────────
  useEffect(() => {
    try {
      LEGACY_MEMORY_KEYS.forEach((k) => {
        localStorage.removeItem(k);
        sessionStorage.removeItem(k);
      });
    } catch {
      /* storage blocked — nothing to clean */
    }
  }, []);

  // ── Reset whenever the signed-in identity changes (login, logout, switch) ──
  useEffect(() => {
    if (authLoading) return;
    setMessages([]);
    setConversationId(null);
    setHistoryLoaded(false);
    setSessionEnded(false);
    loadedForRef.current = null;
  }, [userId, authLoading]);

  // ── Load the member's latest conversation when the window opens ────────────
  useEffect(() => {
    if (!open || !member || !userId || loadedForRef.current === userId) return;
    loadedForRef.current = userId;
    let cancelled = false;
    loadLatestVeeConversation()
      .then(({ conversationId: cid, messages: msgs }) => {
        if (cancelled) return;
        setConversationId(cid);
        setMessages(msgs.slice(-12).map((m) => ({ id: m.id, role: m.role, content: m.content, showEscalate: m.escalate })));
      })
      .catch(() => { /* no history is fine */ })
      .finally(() => { if (!cancelled) setHistoryLoaded(true); });
    return () => { cancelled = true; };
  }, [open, member, userId]);

  // ── Gentle one-time nudge on the dashboard / landing page ──────────────────
  useEffect(() => {
    let nudged = false;
    try { nudged = sessionStorage.getItem(NUDGE_KEY) === "1"; } catch { /* ignore */ }
    if (nudged || open) return;
    const onHighValue = location.pathname === "/" || location.pathname.includes("/dashboard");
    if (!onHighValue) return;
    const t = setTimeout(() => {
      setPulsing(true);
      try { sessionStorage.setItem(NUDGE_KEY, "1"); } catch { /* ignore */ }
    }, 15_000);
    return () => clearTimeout(t);
  }, [location.pathname, open]);

  useEffect(() => {
    if (open) {
      setPulsing(false);
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [open]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  // ── Send ───────────────────────────────────────────────────────────────────
  const sendMessage = async (text?: string) => {
    const msg = (text ?? input).trim();
    if (!msg || loading || sessionEnded) return;
    setInput("");
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", content: msg }]);

    // guests only get drawings that need no account (dilution maths)
    const want = drawFor(msg);
    const draw = want && (member || want.kind === "dilution") ? want : undefined;
    if (draw) trackEvent("gee_draw", { kind: draw.kind });
    if (!member) {
      const r = veeGuestAnswer(msg);
      setMessages((prev) => [...prev, { id: `g-${Date.now()}`, role: "assistant", content: r.reply, signInPrompt: r.suggest_sign_in, draw }]);
      return;
    }

    setLoading(true);
    try {
      const res = await askVee({ message: msg, conversationId, page: location.pathname, pageLabel: pageLabel(location.pathname) });
      if (res.conversation_id) setConversationId(res.conversation_id);
      setMessages((prev) => [...prev, { id: `b-${Date.now()}`, role: "assistant", content: res.reply, showEscalate: !!res.escalate_whatsapp, draw: res.task ? undefined : draw, task: res.task ?? undefined }]);
    } catch (err) {
      const e = err instanceof VeeError ? err : new VeeError("MyGee hit an unexpected problem — please try again.", "unavailable");
      if (e.code === "auth_required") setSessionEnded(true);
      setMessages((prev) => [...prev, {
        id: `e-${Date.now()}`,
        role: "assistant",
        content: e.message,
        showEscalate: e.code === "unavailable",
        signInPrompt: e.code === "auth_required",
      }]);
    } finally {
      setLoading(false);
    }
  };

  const startNewConversation = () => {
    setConversationId(null);
    setMessages([]);
  };

  const goToSignIn = () => {
    setOpen(false);
    navigate("/login");
  };

  if (HIDDEN_ON.some((re) => re.test(location.pathname))) return null;

  const chips = member ? memberChips(location.pathname) : VEE_GUEST_CHIPS;
  // Page-aware next step: the first unfinished step of the founder's path, unless they're on it.
  const nextStep = founderPath?.next && !location.pathname.startsWith(founderPath.next.href) ? founderPath.next : null;
  const showEmpty = messages.length === 0 && (!member || historyLoaded);
  const firstName = (user?.full_name || "").split(" ")[0];
  const greeting = member
    ? `Hey${firstName ? ` ${firstName}` : ""} — I'm MyGee, your co-founder. I know your profile and what's live on the platform. What are we working on?`
    : "Hi — I'm MyGee. I can answer questions about VenturePrep here. Sign in and I'll give you advice on your own startup.";

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            role="dialog"
            aria-label="Chat with MyGee"
            data-vee-panel
            className="vp-floating vee-panel fixed right-2 sm:right-6 z-[100] w-[calc(100vw-16px)] sm:w-[370px] max-w-[370px] flex flex-col rounded-[8px] overflow-hidden bg-card border border-border/40"
            style={{ ["--vee-bottom" as string]: `calc(${phoneBottom} + 56px)`, maxHeight: `min(540px, calc(100dvh - ${aboveTabBar ? 150 : 90}px))` }}
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-border/40 flex items-center gap-3 bg-card shrink-0">
              <div className="h-10 w-10 rounded-full bg-[#0F1419] border border-accent flex items-center justify-center shrink-0">
                <GAvatar onDark size="md" className="h-full w-full" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-foreground text-[15px] leading-none">MyGee</h3>
                  <span className={cn(
                    "text-xs px-1.5 py-0.5 rounded-full font-black uppercase tracking-wide",
                    member ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-muted text-muted-foreground",
                  )}>
                    {member ? "Signed in" : "Guest"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5 truncate">
                  {member ? "Your co-founder · history saved to your account" : "General questions · sign in for personal advice"}
                </p>
              </div>
              {member && messages.length > 0 && (
                <button
                  onClick={startNewConversation}
                  title="New conversation"
                  aria-label="Start a new conversation"
                  className="h-7 w-7 rounded-full flex items-center justify-center hover:bg-muted text-muted-foreground shrink-0 transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                onClick={() => setOpen(false)}
                aria-label="Close chat"
                className="h-7 w-7 rounded-full flex items-center justify-center hover:bg-muted text-muted-foreground shrink-0 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-background" style={{ minHeight: "180px" }}>
              {member && !historyLoaded && messages.length === 0 && (
                <p className="text-[12px] text-muted-foreground animate-pulse">Loading your conversation…</p>
              )}
              {showEmpty && (
                <div className="space-y-3">
                  <div className="bg-muted border border-border/30 px-4 py-3 rounded-[8px] rounded-bl-sm max-w-[90%]">
                    <p className="text-[13px] text-foreground leading-relaxed">{greeting}</p>
                  </div>
                  {nextStep && (
                    <button type="button" onClick={() => { setOpen(false); navigate(nextStep.href); }}
                      className="w-full text-left rounded-[8px] border border-accent/40 bg-accent/5 px-3 py-2.5 min-h-11" data-testid="vee-next-step">
                      <span className="block text-xs font-bold uppercase tracking-wider text-accent">Your next step</span>
                      <span className="block text-[13px] font-semibold">{nextStep.label} →</span>
                    </button>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {chips.map((chip) => (
                      <button
                        key={chip}
                        onClick={() => sendMessage(chip)}
                        className="text-xs px-2.5 py-1.5 rounded-full border border-border/50 bg-card hover:bg-primary/5 hover:border-primary/30 text-foreground/70 hover:text-foreground transition-all leading-none"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m) => (
                <div key={m.id} className={cn("flex flex-col gap-1", m.role === "user" ? "items-end" : "items-start")}>
                  <div className={cn(
                    "max-w-[88%] px-3.5 py-2.5 rounded-[8px] text-[13px] leading-relaxed whitespace-pre-wrap",
                    m.role === "user"
                      ? "bg-[#0F1419] text-white border border-accent/40 rounded-br-sm"
                      : "bg-muted text-foreground border border-border/30 rounded-bl-sm",
                  )}>
                    {m.content}
                  </div>
                  {m.draw && <GeeDrawing req={m.draw} />}
                  {m.task && <div className="w-full rounded-[8px] border border-accent/40 bg-card p-3"><GeeTaskCard task={m.task} compact /></div>}
                  {m.signInPrompt && (
                    <button onClick={goToSignIn} className="flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline ml-1 mt-0.5">
                      <LogIn className="h-3.5 w-3.5" /> {sessionEnded ? "Sign in again" : "Sign in for personal advice"}
                    </button>
                  )}
                  {m.showEscalate && WA_LINK && (
                    <a href={WA_LINK} target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline ml-1 mt-0.5">
                      <Phone className="h-3.5 w-3.5" /> Continue on WhatsApp
                    </a>
                  )}
                </div>
              ))}

              {loading && (
                <div className="flex gap-1 px-3.5 py-3 rounded-[8px] rounded-bl-sm bg-muted border border-border/30 w-fit" aria-label="MyGee is typing">
                  {[0, 150, 300].map((d) => (
                    <span key={d} className="h-1.5 w-1.5 rounded-full bg-muted-foreground/50 animate-bounce" style={{ animationDelay: `${d}ms` }} />
                  ))}
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Footer */}
            <div className="px-4 pb-4 pt-2.5 bg-background border-t border-border/40 shrink-0 space-y-2">
              {sessionEnded ? (
                <button onClick={goToSignIn}
                  className="w-full h-11 rounded-[8px] bg-accent text-black text-[13px] font-semibold flex items-center justify-center gap-2">
                  <LogIn className="h-4 w-4" /> Your session ended — sign in to continue
                </button>
              ) : (
                <div className="flex items-center bg-card border border-border hover:border-muted-foreground/40 rounded-[8px] overflow-hidden focus-within:border-accent focus-within:ring-1 focus-within:ring-accent transition-all">
                  <input
                    ref={inputRef}
                    disabled={loading}
                    value={input}
                    maxLength={2000}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && sendMessage()}
                    placeholder={member ? "Ask your co-founder anything..." : "Ask about VenturePrep..."}
                    aria-label="Message MyGee"
                    className="flex-1 bg-transparent border-none px-4 py-3 text-[16px] sm:text-[13px] outline-none text-foreground placeholder:text-muted-foreground"
                  />
                  {member && canTalk && (
                    <HoldToTalk where="chat" showNote={false} onStatus={setVoiceLine} className="mr-0.5"
                      onText={(t) => { setInput((prev) => (prev ? `${prev} ${t}` : t).slice(0, 2000)); inputRef.current?.focus(); }} />
                  )}
                  <button
                    onClick={() => sendMessage()}
                    disabled={loading || !input.trim()}
                    aria-label="Send"
                    className="h-10 w-10 flex items-center justify-center text-accent disabled:text-muted-foreground shrink-0 transition-colors"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              )}
              {voiceLine && <p className="px-0.5 text-xs text-muted-foreground" aria-live="polite" data-testid="chat-voice-line">{voiceLine}</p>}
              <div className="flex items-center justify-between px-0.5">
                <p className="text-xs text-muted-foreground">{member ? "Private to your account" : "Guest mode · nothing is saved"}</p>
                {WA_LINK && (
                  <a href={WA_LINK} target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline">
                    <Phone className="h-3 w-3" /> Talk to a human
                  </a>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <button
        data-tour="venture-chat"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Close chat with MyGee" : "Open chat with MyGee"}
        className={cn(
          "vp-floating vee-fab fixed right-3 sm:right-10 w-12 h-12 sm:w-[3.25rem] sm:h-[3.25rem] z-[98] flex items-center justify-center rounded-full transition-all duration-200 hover:scale-105 active:scale-95",
          pulsing && !open ? "animate-pulse" : "",
          tucked && !open ? "translate-y-24 opacity-0 pointer-events-none" : "",
        )}
        data-testid="vee-fab"
        style={{
          ["--vee-bottom" as string]: phoneBottom,
          background: "#0F1419",
          border: "2px solid hsl(var(--accent))",
          boxShadow: pulsing && !open ? "0 0 0 6px hsl(var(--accent) / 0.18), 0 6px 20px rgba(0,0,0,0.35)" : "0 6px 20px rgba(0,0,0,0.35)",
        }}
      >
        <GAvatar onDark size="lg" className="h-full w-full" />
      </button>
    </>
  );
}
