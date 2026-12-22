// ── graph-snapshot: lay out the whole network for the app background ─────────
// Nightly (and on demand). Reads every linked investor / angel / startup, builds
// a radial tree with VenturePrep at the centre:
//   ring 1  investors in our curated directory (most connected first)
//   ring 2  the startups they backed
//   ring 3  those startups' other investors (co-investors) … and so on outward
// Clusters not reachable from the directory form an outer halo.
// Each branch gets angular space in proportion to its size; small deterministic
// offsets keep it organic. Output: one compact JSON document in graph_snapshots.
import { serviceKey as getServiceKey } from "../_shared/keys.ts";
import { serve } from "../_shared/trace.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";

import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("graph-snapshot");
type Src = {
  investors: [string, string, string, boolean, boolean][]; // id, name, slug, isPerson, curated
  companies: [string, string, string][];                   // id, name, slug
  invested: [string, string][];                            // investor_id, company_id
  affiliations: [string, string][];                        // person_id, org_id
};

// deterministic pseudo-random in [0,1) from an index (stable between runs)
const rand = (i: number, salt: number) => {
  let h = (i * 2654435761 + salt * 40503) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};
const r4 = (v: number) => Math.round(v * 10000) / 10000;

function build(src: Src) {
  // ── nodes ──────────────────────────────────────────────────────────────────
  const id: string[] = ["venture-prep"], nm: string[] = ["VenturePrep"], sl: string[] = [""];
  const k: number[] = [0]; // 0 root · 1 fund · 2 angel · 3 startup
  const curated: boolean[] = [false];
  const index = new Map<string, number>();
  for (const [iid, name, slug, person, cur] of src.investors) {
    index.set("i:" + iid, id.length); id.push(iid); nm.push(name); sl.push(slug); k.push(person ? 2 : 1); curated.push(cur);
  }
  for (const [cid, name, slug] of src.companies) {
    index.set("c:" + cid, id.length); id.push(cid); nm.push(name); sl.push(slug); k.push(3); curated.push(false);
  }
  const n = id.length;
  const adj: number[][] = Array.from({ length: n }, () => []);
  const edges: number[] = [], kinds: number[] = [];
  const link = (a: number | undefined, b: number | undefined, kind: number) => {
    if (a === undefined || b === undefined || a === b) return;
    adj[a].push(b); adj[b].push(a); edges.push(a, b); kinds.push(kind);
  };
  for (const [i, c] of src.invested) link(index.get("i:" + i), index.get("c:" + c), 1);
  for (const [p, o] of src.affiliations) link(index.get("i:" + p), index.get("i:" + o), 2);
  const deg = adj.map((a) => a.length);

  // ── BFS tree from VenturePrep ──────────────────────────────────────────────
  const parent = new Int32Array(n).fill(-1), depth = new Int32Array(n).fill(-1);
  const island = new Uint8Array(n);
  const order: number[] = [0];
  depth[0] = 0;
  const bfs = (starts: number[], startDepth: number, isIsland: boolean) => {
    const q: number[] = [];
    for (const s of starts) {
      if (depth[s] >= 0) continue;
      depth[s] = startDepth; parent[s] = 0; island[s] = isIsland ? 1 : 0; q.push(s); order.push(s);
    }
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      // visit higher-degree neighbours first so hubs claim their branches
      for (const v of [...adj[u]].sort((a, b) => deg[b] - deg[a])) {
        if (depth[v] >= 0) continue;
        depth[v] = depth[u] + 1; parent[v] = u; island[v] = island[u]; q.push(v); order.push(v);
      }
    }
  };
  const seeds = [...Array(n).keys()].filter((i) => curated[i] && deg[i] > 0).sort((a, b) => deg[b] - deg[a]);
  bfs(seeds, 1, false);
  const coreMax = Math.max(1, ...Array.from(depth).filter((d) => d >= 0));
  // remaining clusters: their best-connected node starts an outer-halo branch
  const rest = [...Array(n).keys()].filter((i) => depth[i] < 0 && deg[i] > 0).sort((a, b) => deg[b] - deg[a]);
  for (const s of rest) if (depth[s] < 0) bfs([s], coreMax + 1, true);
  const maxDepth = Math.max(1, ...Array.from(depth));

  // ── radial tree: angular span ∝ subtree size ───────────────────────────────
  const children: number[][] = Array.from({ length: n }, () => []);
  for (const v of order) if (parent[v] >= 0) children[parent[v]].push(v);
  const weight = new Float64Array(n);
  for (let j = order.length - 1; j >= 0; j--) {
    const v = order[j];
    weight[v] = 1 + children[v].reduce((s, c) => s + weight[c], 0);
  }
  const a0 = new Float64Array(n), a1 = new Float64Array(n), ang = new Float64Array(n);
  a0[0] = 0; a1[0] = Math.PI * 2;
  // Softened size: big branches get more room, small ones still get visible room.
  const share = (c: number) => Math.pow(weight[c], 0.6);
  // Interleave big and small branches (largest, smallest, 2nd largest, …) so the
  // network spreads evenly around the circle instead of one heavy side.
  const interleave = (list: number[]) => {
    const sorted = [...list].sort((a, b) => weight[b] - weight[a]);
    const out: number[] = [];
    for (let lo = 0, hi = sorted.length - 1; lo <= hi; lo++, hi--) {
      out.push(sorted[lo]);
      if (lo !== hi) out.push(sorted[hi]);
    }
    return out;
  };
  for (const v of order) {
    let kids = children[v];
    if (v === 0) {
      // VenturePrep's branches: directory investors and outer clusters, mixed evenly
      const core = interleave(kids.filter((c) => !island[c]));
      const isl = interleave(kids.filter((c) => island[c]));
      const mixed: number[] = [];
      const step = isl.length ? Math.max(1, Math.floor(core.length / isl.length)) : Infinity;
      let ii = 0;
      core.forEach((c, i) => { mixed.push(c); if (ii < isl.length && (i + 1) % step === 0) mixed.push(isl[ii++]); });
      while (ii < isl.length) mixed.push(isl[ii++]);
      kids = mixed;
    } else {
      kids = interleave(kids);
    }
    const total = kids.reduce((s, c) => s + share(c), 0) || 1;
    let cur = a0[v];
    for (const c of kids) {
      const span = ((a1[v] - a0[v]) * share(c)) / total;
      a0[c] = cur; a1[c] = cur + span; ang[c] = cur + span / 2; cur += span;
    }
  }

  // ── positions in [-1, 1] ───────────────────────────────────────────────────
  const x: number[] = new Array(n), y: number[] = new Array(n);
  const ringGap = 1 / maxDepth;
  for (let i = 0; i < n; i++) {
    if (i === 0) { x[i] = 0; y[i] = 0; continue; }
    if (depth[i] < 0) { x[i] = 0; y[i] = 0; continue; } // unlinked (filtered out by the source query)
    const base = 0.1 + 0.88 * Math.pow(depth[i] / maxDepth, 0.8);
    const r = Math.min(0.99, base + (rand(i, 1) - 0.5) * ringGap * 0.7);
    const span = a1[i] - a0[i];
    const a = ang[i] + (rand(i, 2) - 0.5) * Math.min(span, 0.08) * 0.8;
    x[i] = r4(Math.cos(a) * r); y[i] = r4(Math.sin(a) * r);
  }
  // spokes from VenturePrep to the directory investors
  for (const s of seeds) { edges.push(0, s); kinds.push(0); }

  return {
    v: 1, n,
    id, nm, sl, k, x, y,
    dp: Array.from(depth), dg: deg, isl: Array.from(island),
    e: edges, ek: kinds,
    stats: { investors: src.investors.length, companies: src.companies.length, links: kinds.filter((t) => t > 0).length, rings: maxDepth, core_rings: coreMax },
  };
}

serve(async (req) => {
  const denied = authenticateScheduledRequest(req);
  if (denied) return denied;
  const t0 = Date.now();
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, getServiceKey(), { auth: { persistSession: false } });
  const { data: src, error } = await admin.rpc("graph_snapshot_source");
  if (error) return new Response(JSON.stringify({ error: error.message, code: "server_error" }), { status: 500 });
  const snap = build(src as Src);
  const { error: insErr } = await admin.from("graph_snapshots").insert({ node_count: snap.n, edge_count: snap.ek.length, data: snap });
  if (insErr) return new Response(JSON.stringify({ error: insErr.message, code: "server_error" }), { status: 500 });
  // keep the last 3 snapshots
  const { data: keep } = await admin.from("graph_snapshots").select("id").order("created_at", { ascending: false }).limit(3);
  const ids = (keep ?? []).map((r) => r.id);
  if (ids.length === 3) await admin.from("graph_snapshots").delete().lt("id", Math.min(...ids));
  return new Response(JSON.stringify({ ms: Date.now() - t0, ...snap.stats, nodes: snap.n, edges: snap.ek.length }), {
    headers: { "Content-Type": "application/json" },
  });
});
