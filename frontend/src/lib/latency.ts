// ── Latency measurement helpers (admin Speed Test page) ──────────────────────
// All timings are taken in the user's own browser, so they reflect the real
// distance between the founder's phone/laptop and each backend.

export interface Stats { samples: number[]; first: number | null; median: number | null; p90: number | null; errors: number; note?: string }

export function summarize(samples: number[], errors = 0, note?: string): Stats {
  if (!samples.length) return { samples, first: null, median: null, p90: null, errors, note };
  // The first sample includes DNS + TLS setup ("cold"); median/p90 use the rest when we have enough.
  const warm = samples.length > 2 ? samples.slice(1) : samples;
  const sorted = [...warm].sort((a, b) => a - b);
  const pick = (q: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
  return { samples, first: Math.round(samples[0]), median: Math.round(pick(0.5)), p90: Math.round(pick(0.9)), errors, note };
}

/** Run `fn` n times sequentially, timing each call. Failed calls count as errors. */
export async function sample(n: number, fn: () => Promise<unknown>): Promise<Stats> {
  const times: number[] = [];
  let errors = 0;
  let note: string | undefined;
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    try {
      await fn();
      times.push(performance.now() - t0);
    } catch (e: any) {
      errors++;
      note = e?.message || String(e);
    }
  }
  return summarize(times, errors, note);
}

/** A URL that defeats HTTP caches without changing what the server does. */
export function bust(url: string) {
  return `${url}${url.includes("?") ? "&" : "?"}_t=${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Time-to-first-word of an OpenAI-style SSE stream: resolves with the ms until
 * the first non-empty `content` delta arrives, then cancels the stream.
 */
export async function timeToFirstToken(res: Response, startedAt: number): Promise<{ ms: number; text: string }> {
  if (!res.ok || !res.body) {
    let detail = "";
    try { detail = (await res.json())?.error ?? ""; } catch { /* not JSON */ }
    throw new Error(detail || `HTTP ${res.status}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const token = firstContent(buffer);
      if (token !== null) return { ms: performance.now() - startedAt, text: token };
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  throw new Error("Stream ended without any text");
}

/** Extracts the first non-empty delta content from raw SSE text, or null. */
export function firstContent(sse: string): string | null {
  for (const line of sse.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") continue;
    try {
      const j = JSON.parse(payload);
      const c = j?.choices?.[0]?.delta?.content;
      if (typeof c === "string" && c.length > 0) return c;
    } catch {
      /* partial line — wait for more data */
    }
  }
  return null;
}

export type Verdict = "good" | "ok" | "slow" | "n/a";
export function verdict(median: number | null, target: number): Verdict {
  if (median === null) return "n/a";
  if (median <= target) return "good";
  if (median <= target * 2) return "ok";
  return "slow";
}
