// ── Network background: snapshot loading ─────────────────────────────────────
// The server lays the whole network out nightly (graph-snapshot Edge Function);
// the browser only draws it. The snapshot is cached in localStorage and
// re-downloaded only when a newer one exists (one tiny call otherwise).
import { supabase } from "@/lib/supabase";
import { investorHref, companyHref } from "@/lib/profile-links";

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
  /** false: names and slugs are blank and are looked up a few at a time (fillNames, searchGraph). */
  named?: boolean;
}

const CACHE_KEY = "vp-graph-snapshot-v2";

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
    ? companyHref(snap.sl[i])
    : investorHref(snap.sl[i]);
};

// ── Names on demand ──────────────────────────────────────────────────────────
// Without a data plan the snapshot has no names (review 2026-12, D1): the canvas
// asks for the ones it shows, at most 60 at a time, from a daily allowance.
const asked = new Set<string>();

/** Fills in names and slugs of these nodes (in place). True when any arrived. */
export async function fillNames(snap: GraphSnapshot, idxs: number[]): Promise<boolean> {
  const want = idxs.filter((i) => i > 0 && i < snap.n && !snap.nm[i] && !asked.has(snap.id[i])).slice(0, 60);
  if (!want.length) return false;
  want.forEach((i) => asked.add(snap.id[i]));
  const { data, error } = await supabase.rpc("graph_node_names" as never, { _ids: want.map((i) => snap.id[i]) } as never);
  if (error || !data) { want.forEach((i) => asked.delete(snap.id[i])); return false; }
  const names = data as Record<string, [string, string]>;
  let any = false;
  for (const i of want) {
    const hit = names[snap.id[i]];
    if (hit) { snap.nm[i] = hit[0] ?? ""; snap.sl[i] = hit[1] ?? ""; any = true; }
  }
  return any;
}

/** Nodes whose name contains q, found on the server (names filled in). */
export async function searchGraph(snap: GraphSnapshot, byId: Map<string, number>, q: string): Promise<number[]> {
  const { data, error } = await supabase.rpc("graph_name_search" as never, { _q: q } as never);
  if (error || !Array.isArray(data)) return [];
  const out: number[] = [];
  for (const r of data as { id: string; name: string; slug: string }[]) {
    const i = byId.get(r.id);
    if (i == null) continue;
    snap.nm[i] = r.name; snap.sl[i] = r.slug;
    out.push(i);
  }
  return out;
}
