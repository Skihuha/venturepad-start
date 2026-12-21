// ── safe-fetch ──────────────────────────────────────────────────────────────
// Fetch a web page whose address came from a person or from data we read
// (a founder's "website" field, a fund's site, a link in an article) without
// letting that address reach our own network: only http/https on the normal
// ports, never a private, loopback, link-local or metadata address, checked
// again after DNS and on every redirect (review 2026-12, B2).

const MAX_REDIRECTS = 5;

const BLOCKED_HOSTS = /^(localhost|metadata|metadata\.google\.internal|instance-data)$|\.(localhost|local|internal|intranet|lan|home|corp)$/i;

function v4Private(a: number[]): boolean {
  const [x, y] = a;
  return x === 0 || x === 10 || x === 127 ||
    (x === 100 && y >= 64 && y <= 127) ||   // carrier-grade NAT
    (x === 169 && y === 254) ||             // link-local, cloud metadata
    (x === 172 && y >= 16 && y <= 31) ||
    (x === 192 && y === 168) ||
    (x === 192 && y === 0) ||
    (x === 198 && (y === 18 || y === 19)) ||
    x >= 224;                               // multicast, reserved, broadcast
}

function parseV4(s: string): number[] | null {
  const m = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const a = m.slice(1).map(Number);
  return a.every((n) => n <= 255) ? a : null;
}

/** True for an IP address (v4 or v6, brackets allowed) that is not on the public internet. */
export function isPrivateIp(ip: string): boolean {
  const s = ip.replace(/^\[|\]$/g, "").toLowerCase();
  const v4 = parseV4(s);
  if (v4) return v4Private(v4);
  if (!s.includes(":")) return false;
  if (s === "::" || s === "::1") return true;
  const mapped = s.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) { const a = parseV4(mapped[1]); return a ? v4Private(a) : true; }
  const hexMapped = s.match(/::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hexMapped) {
    const hi = parseInt(hexMapped[1], 16), lo = parseInt(hexMapped[2], 16);
    return v4Private([hi >> 8, hi & 255, lo >> 8, lo & 255]);
  }
  return /^(fc|fd|fe[89ab]|ff)/.test(s) || s.startsWith("64:ff9b:") || s.startsWith("2001:db8");
}

/** Why this address may not be fetched, or null when it may. Checks the text only (no DNS). */
export function urlProblem(raw: string): string | null {
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`); } catch { return "not a web address"; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return "only http and https";
  if (u.username || u.password) return "no user names in addresses";
  if (u.port && u.port !== "80" && u.port !== "443") return "only the normal web ports";
  const host = u.hostname.replace(/\.$/, "");
  if (!host || BLOCKED_HOSTS.test(host)) return "a private address";
  if (isPrivateIp(host)) return "a private address";
  if (!host.includes(".") && !host.includes(":")) return "a private address";
  return null;
}

type Resolver = (host: string) => Promise<string[]>;

async function defaultResolve(host: string): Promise<string[]> {
  // deno-lint-ignore no-explicit-any
  const d = (globalThis as any).Deno;
  if (!d?.resolveDns) return [];
  const out: string[] = [];
  for (const t of ["A", "AAAA"]) {
    try { out.push(...(await d.resolveDns(host, t)) as string[]); } catch { /* no such record */ }
  }
  return out;
}

let resolver: Resolver = defaultResolve;
/** Tests only. */
export function setResolverForTests(r: Resolver | null) { resolver = r ?? defaultResolve; }

/** Checks the address and where its name points. */
export async function addressProblem(raw: string): Promise<string | null> {
  const p = urlProblem(raw);
  if (p) return p;
  const host = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`).hostname.replace(/^\[|\]$/g, "");
  if (parseV4(host) || host.includes(":")) return null;
  const ips = await resolver(host);
  if (ips.some(isPrivateIp)) return "a private address";
  return null;
}

/** fetch() for addresses we don't control. Follows up to 5 redirects, checking each hop.
 *  Throws on a blocked address, like a network error would. */
export async function safeFetch(raw: string, init: RequestInit = {}): Promise<Response> {
  let url = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const problem = await addressProblem(url);
    if (problem) throw new Error(`safeFetch: refused (${problem})`);
    const res = await fetch(url, { ...init, redirect: "manual" });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      try { await res.body?.cancel(); } catch { /* ignore */ }
      url = new URL(res.headers.get("location")!, url).toString();
      continue;
    }
    return res; // res.url is the last hop's address

  }
  throw new Error("safeFetch: too many redirects");
}
