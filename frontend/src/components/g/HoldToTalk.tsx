// ── Hold to talk (phones): press, speak, let go ─────────────────────────────
// Used in MyGee chat and Ask MyGee's "Need a hand?". The words are written down by
// gee-onboard (purpose "chat", lib/gee-onboard.ts; audio not kept) and handed
// to onText so the person can read them before sending. Phones only (touch, a
// microphone and a recorder); computers type.
import { useEffect, useRef, useState } from "react";
import { Loader2, Mic } from "@/components/icons";
import { transcribeAnswer, voiceAnswersOn, VoiceError } from "@/lib/gee-onboard";
import { G_WALK as C } from "@/content/g-copy";
import { trackEvent } from "@/lib/funnel";
import { cn } from "@/lib/utils";

const MAX_MS = 60_000;

export function canHoldToTalk(): boolean { return voiceAnswersOn(); }

export function HoldToTalk({ onText, where, className, showNote = true, onStatus }: {
  onText: (text: string) => void; where: "chat" | "ask"; className?: string; showNote?: boolean;
  /** The line to show elsewhere (e.g. above the chat box), when showNote is false. */
  onStatus?: (line: string) => void;
}) {
  const [state, setState] = useState<"off" | "starting" | "listening" | "writing">("off");
  const [note, setNote] = useState("");
  const rec = useRef<{ mr: MediaRecorder; stream: MediaStream; timer: number } | null>(null);
  const released = useRef(false);
  useEffect(() => () => { const r = rec.current; if (r) { clearTimeout(r.timer); r.stream.getTracks().forEach((t) => t.stop()); } }, []);

  const stop = () => {
    released.current = true;
    const r = rec.current;
    if (r && r.mr.state !== "inactive") { clearTimeout(r.timer); r.mr.stop(); }
  };
  const start = async () => {
    if (state !== "off") return;
    released.current = false;
    setNote(""); setState("starting");
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { setState("off"); setNote(C.holdBlocked); trackEvent("gee_voice", { where, ok: false, why: "blocked" }); return; }
    // let go while Chrome was still asking: nothing to record
    if (released.current) { stream.getTracks().forEach((t) => t.stop()); setState("off"); return; }
    const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t));
    const mr = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
    const chunks: Blob[] = [];
    mr.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      rec.current = null;
      const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
      if (blob.size < 2000) { setState("off"); setNote(C.holdNothing); return; }
      setState("writing");
      try {
        const said = await transcribeAnswer(blob, "chat");
        if (said) onText(said); else setNote(C.holdNothing);
        trackEvent("gee_voice", { where, ok: !!said });
      } catch (e) {
        setNote(e instanceof VoiceError ? e.message : C.holdNothing);
        trackEvent("gee_voice", { where, ok: false, why: "server" });
      } finally { setState("off"); }
    };
    rec.current = { mr, stream, timer: window.setTimeout(stop, MAX_MS) };
    mr.start();
    setState("listening");
  };

  const line = state === "listening" || state === "starting" ? C.holding : state === "writing" ? C.holdWriting : note;
  useEffect(() => { onStatus?.(line); }, [line, onStatus]);
  const busy = state === "writing";
  return (
    <span className={cn("inline-flex flex-col items-center", className)}>
      <button type="button" aria-label={C.holdLabel} aria-pressed={state === "listening"} data-testid={`hold-to-talk-${where}`}
        disabled={busy}
        onPointerDown={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); void start(); }}
        onPointerUp={stop} onPointerCancel={stop}
        onContextMenu={(e) => e.preventDefault()}
        className={cn("h-11 w-11 shrink-0 rounded-full border inline-flex items-center justify-center select-none touch-none disabled:opacity-40 transition-transform motion-reduce:transition-none",
          state === "listening" ? "border-destructive text-destructive bg-destructive/10 scale-110" : "border-border text-foreground")}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" />}
      </button>
      {showNote && line && <span aria-live="polite" className="mt-1 max-w-[240px] text-center text-xs text-muted-foreground">{line}</span>}
    </span>
  );
}
