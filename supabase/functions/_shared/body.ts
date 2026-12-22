// ── readJson: read and size-cap a JSON request body ─────────────────────────
// Deno buffers the whole body before req.json() resolves, so a function with no
// cap will read an arbitrarily large payload into memory before it can reject it.
// This caps by the content-length header (cheap, early) and again by the bytes
// actually read, then parses. On a problem it throws BodyError, which carries the
// status and a short code each function maps to its own error responder
// (Audit 01, B6). Default cap 1 MiB — pass a smaller one for small-payload routes.

export class BodyError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export async function readJson<T = Record<string, unknown>>(req: Request, maxBytes = 1_048_576): Promise<T> {
  const declared = Number(req.headers.get("content-length") ?? NaN);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new BodyError(413, "too_large", "The request is too large.");
  }
  const raw = await req.text();
  // text().length counts UTF-16 code units; bytes are never fewer, so this never
  // over-admits. It is a guard, not an exact byte count.
  if (raw.length > maxBytes) throw new BodyError(413, "too_large", "The request is too large.");
  if (!raw) return {} as T;
  try { return JSON.parse(raw) as T; }
  catch { throw new BodyError(400, "invalid_json", "The request body isn't valid JSON."); }
}
