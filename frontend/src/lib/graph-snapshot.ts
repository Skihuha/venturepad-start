// ── Network background: snapshot loading ─────────────────────────────────────
// The server lays the whole network out nightly (graph-snapshot Edge Function);
// the browser only draws it. The snapshot is cached in localStorage and
// re-downloaded only when a newer one exists (one tiny call otherwise).
import { supabase } from "@/lib/supabase";

export interface GraphSnapshot {
  v: number;
  n: number;
  generated_at: string;
  id: string[]; nm: string[]; sl: string[];
  k: number[];       // 0 VenturePrep · 1 fund · 2 angel · 3 startup
  x: number[]; y: number[]; // [-1, 1]
  dp: number[]; dg: number[]; isl: number[];
  e: number[];       // flat pairs a0,b0,a1,b1…
  ek: number[];      // 0 spoke from VenturePrep · 1 invested · 2 affiliation
  stats: { investors: number; companies: number; links: number; rings: number; core_rings: number };
}

const CACHE_KEY = "vp-graph-snapshot-v1";

function readCache(): GraphSnapshot | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as GraphSnapshot) : null;
  } catch { return null; }
}
function writeCache(s: GraphSnapshot) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(s)); } catch { /* quota / private mode: fine, just refetch next time */ }
}

export async function loadGraphSnapshot(): Promise<GraphSnapshot | null> {
  const cached = readCache();
  const { data, error } = await supabase.rpc("get_graph_snapshot" as never, { _have: cached?.generated_at ?? null } as never);
  if (error) {
    if (error.code === "42501") return null; // not a graph viewer
    return cached;                            // offline / transient: keep showing the cached one
  }
  const d = data as (GraphSnapshot & { unchanged?: boolean }) | null;
  if (!d) return cached;
  if (d.unchanged) return cached;
  writeCache(d);
  return d;
}

/** Everything the renderer needs, precomputed once per snapshot. */
export interface PreparedGraph {
  snap: GraphSnapshot;
  byId: Map<string, number>;
  adj: number[][];
}
export function prepare(snap: GraphSnapshot): PreparedGraph {
  const byId = new Map<string, number>();
  snap.id.forEach((v, i) => byId.set(v, i));
  const adj: number[][] = Array.from({ length: snap.n }, () => []);
  for (let j = 0; j < snap.ek.length; j++) {
    if (snap.ek[j] === 0) continue; // spokes aren't "connections"
    const a = snap.e[2 * j], b = snap.e[2 * j + 1];
    adj[a].push(b); adj[b].push(a);
  }
  return { snap, byId, adj };
}

export const nodeHref = (snap: GraphSnapshot, i: number): string | null => {
  if (snap.k[i] === 0 || !snap.sl[i]) return null;
  return snap.k[i] === 3
    ? `/market-intelligence/company/${encodeURIComponent(snap.sl[i])}`
    : `/market-intelligence/investor/${encodeURIComponent(snap.sl[i])}`;
};
