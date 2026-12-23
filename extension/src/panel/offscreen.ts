// ── MyGee's recorder (offscreen page) ─────────────────────────────────────────
// "Say it" in an answer box records here, not in the page: the microphone is
// asked for once for MyGee (mic.html), never by each website, and the page never
// sees the audio. Only the service worker talks to this page. Stops by itself
// after three minutes.
type Cmd = { target: "gee-offscreen"; type: "start" | "stop" | "cancel" };

const MAX_MS = 3 * 60 * 1000;
let rec: MediaRecorder | null = null;
let chunks: Blob[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let finished: Promise<Blob> | null = null;

function release() {
  clearTimeout(timer);
  rec?.stream.getTracks().forEach((t) => t.stop());
  rec = null;
}

async function start(): Promise<{ ok: true } | { ok: false; reason: "denied" | "no_mic" | "busy" }> {
  if (rec) return { ok: false, reason: "busy" };
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (e) {
    const name = (e as DOMException)?.name;
    return { ok: false, reason: name === "NotFoundError" || name === "OverconstrainedError" ? "no_mic" : "denied" };
  }
  const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm";
  rec = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 32000 });
  chunks = [];
  const r = rec;
  finished = new Promise((resolve) => { r.onstop = () => resolve(new Blob(chunks, { type: "audio/webm" })); });
  r.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
  r.start(1000);
  timer = setTimeout(() => { if (rec?.state === "recording") rec.stop(); }, MAX_MS);
  return { ok: true };
}

async function stop(): Promise<{ ok: true; audio: string; bytes: number } | { ok: false; reason: "not_recording" }> {
  if (!rec || !finished) return { ok: false, reason: "not_recording" };
  if (rec.state === "recording") rec.stop();
  const blob = await finished;
  release();
  finished = null;
  // base64: messages carry JSON only
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { ok: true, audio: btoa(bin), bytes: buf.length };
}

chrome.runtime.onMessage.addListener((msg: Cmd, sender, send) => {
  if (msg?.target !== "gee-offscreen" || sender.id !== chrome.runtime.id || sender.tab) return false;
  if (msg.type === "start") start().then(send);
  else if (msg.type === "stop") stop().then(send);
  else { if (rec?.state === "recording") rec.stop(); release(); finished = null; send({ ok: true }); }
  return true;
});
