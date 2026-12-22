// ── Onboarding parts shared by every audience's first-sign-in questions ─────
// Chip: one tappable answer. TypeBox: a typed answer, or on phones a spoken one
// written down by gee-onboard (lib/gee-onboard.ts).
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, Mic, Send, StopCircle } from "@/components/icons";
import { transcribeAnswer, voiceAnswersOn, VoiceError } from "@/lib/gee-onboard";
import { G_ONBOARD as C } from "@/content/g-copy";
import { trackEvent } from "@/lib/funnel";
import { cn } from "@/lib/utils";

export function Chip({ label, onClick, selected }: { label: string; onClick: () => void; selected?: boolean }) {
  return (
    <button aria-pressed={!!selected} type="button" onClick={onClick}
      className={cn("min-h-[44px] rounded-full border px-4 py-2 text-sm font-semibold text-left transition-colors",
        selected ? "border-primary bg-primary/10 text-primary" : "border-border bg-card hover:border-primary/50 hover:bg-primary/5")}>
      {label}
    </button>
  );
}

const MAX_RECORDING_MS = 45_000;

export function TypeBox({ placeholder, onSend, max = 300, busy = false, step }: {
  placeholder: string; onSend: (text: string) => void; max?: number; busy?: boolean; step: string;
}) {
  const [text, setText] = useState("");
  const [voice, setVoice] = useState<"off" | "listening" | "writing">("off");
  const [voiceNote, setVoiceNote] = useState("");
  const rec = useRef<{ mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; timer: number } | null>(null);
  const canSpeak = useRef(voiceAnswersOn()).current;
  useEffect(() => () => { const r = rec.current; if (r) { clearTimeout(r.timer); r.stream.getTracks().forEach((t) => t.stop()); } }, []);

  const submit = (e: FormEvent) => { e.preventDefault(); const t = text.trim(); if (t && !busy && voice === "off") onSend(t); };

  const stop = () => { const r = rec.current; if (r && r.mr.state !== "inactive") { clearTimeout(r.timer); r.mr.stop(); } };
  const start = async () => {
    setVoiceNote("");
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { setVoiceNote(C.micBlocked); trackEvent("onboard_voice", { step, ok: false, why: "blocked" }); return; }
    const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t));
    const mr = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
    const chunks: Blob[] = [];
    mr.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      rec.current = null;
      const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
      if (blob.size < 2000) { setVoice("off"); setVoiceNote(C.noSpeech); return; }
      setVoice("writing");
      try {
        const said = await transcribeAnswer(blob);
        if (said) setText((prev) => (prev ? `${prev} ${said}` : said).slice(0, max));
        else setVoiceNote(C.noSpeech);
        trackEvent("onboard_voice", { step, ok: !!said });
      } catch (e) {
        setVoiceNote(e instanceof VoiceError ? e.message : C.noSpeech);
        trackEvent("onboard_voice", { step, ok: false, why: "server" });
      } finally {
        setVoice("off");
      }
    };
    rec.current = { mr, stream, chunks, timer: window.setTimeout(stop, MAX_RECORDING_MS) };
    mr.start();
    setVoice("listening");
  };

  return (
    <div className="mt-3">
      <form onSubmit={submit} className="flex items-center gap-2">
        <input value={text} onChange={(e) => setText(e.target.value.slice(0, max))} placeholder={voice === "listening" ? C.listening : placeholder} aria-label={placeholder}
          disabled={busy || voice !== "off"}
          className="flex-1 min-w-0 h-11 rounded-full border border-border bg-background px-4 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60" />
        {canSpeak && (
          <button type="button" onClick={voice === "listening" ? stop : () => void start()} disabled={busy || voice === "writing"}
            aria-label={voice === "listening" ? C.stop : C.speak} aria-pressed={voice === "listening"} data-testid="onboard-voice"
            className={cn("h-11 w-11 shrink-0 rounded-full border inline-flex items-center justify-center disabled:opacity-40",
              voice === "listening" ? "border-destructive text-destructive bg-destructive/10" : "border-border text-foreground")}>
            {voice === "writing" ? <Loader2 className="h-4 w-4 animate-spin" /> : voice === "listening" ? <StopCircle className="h-5 w-5" /> : <Mic className="h-4 w-4" />}
          </button>
        )}
        <button type="submit" disabled={!text.trim() || busy || voice !== "off"} aria-label={C.send}
          className="h-11 w-11 shrink-0 rounded-full bg-primary text-primary-foreground inline-flex items-center justify-center disabled:opacity-40">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
      <p className="mt-1.5 min-h-[1rem] text-xs text-muted-foreground" aria-live="polite" data-testid="onboard-voice-note">
        {voice === "writing" ? C.transcribing : voice === "listening" ? C.listening : voiceNote}
      </p>
    </div>
  );
}

