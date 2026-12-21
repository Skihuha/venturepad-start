// ── NetworkCanvas: the whole investor ↔ startup network, drawn like a neural net
// VenturePrep sits at the centre; rings of investors, their startups, their
// co-investors… spread outward (positions come pre-computed from the server).
//   mode="background": cached bitmap, slow rotation, signal pulses along links,
//                      glides to and lights up the page's focus node. No input.
//   mode="explore":    full-screen and interactive: zoom/pan, hover names,
//                      click to open a profile, search.
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Minus, Plus, Search, X, LocateFixed } from "@/components/icons";
import { fillNames, nodeHref, prepare, searchGraph, type PreparedGraph, type GraphSnapshot } from "@/lib/graph-snapshot";

type Mode = "background" | "explore";
interface Camera { cx: number; cy: number; z: number; rot: number }

// ── colours from the theme's CSS variables ──────────────────────────────────
interface Palette { fund: string; angel: string; startup: string; core: string; edge: string; spoke: string; text: string; halo: string }
function palette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    fund: v("--info", "217 91% 60%"),
    angel: v("--warning", "38 92% 50%"),
    startup: v("--success", "160 84% 39%"),
    core: v("--accent", "96 66% 58%"),
    edge: v("--muted-foreground", "215 14% 47%"),
    spoke: v("--accent", "96 66% 58%"),
    text: v("--foreground", "210 25% 8%"),
    halo: v("--background", "0 0% 100%"),
  };
}
const hsl = (triplet: string, a = 1) => `hsl(${triplet} / ${a})`;
const kindColour = (p: Palette, k: number) => (k === 1 ? p.fund : k === 2 ? p.angel : k === 3 ? p.startup : p.core);
const nodeRadiusPx = (deg: number) => Math.min(6, 1.1 + Math.sqrt(deg) * 0.55);

// Draw every edge and node. ctx must already map world units → pixels with `scale` px per world unit.
function drawGraph(ctx: CanvasRenderingContext2D, g: PreparedGraph, p: Palette, scale: number, dark: boolean, sizeBoost = 1) {
  const s = g.snap;
  const lw = 0.7 / scale;
  // edges, batched by kind
  const batches: [number, string][] = [
    [0, hsl(p.spoke, dark ? 0.1 : 0.08)],
    [1, hsl(p.edge, dark ? 0.16 : 0.14)],
    [2, hsl(p.angel, dark ? 0.32 : 0.28)],
  ];
  for (const [kind, colour] of batches) {
    ctx.beginPath();
    for (let j = 0; j < s.ek.length; j++) {
      if (s.ek[j] !== kind) continue;
      const a = s.e[2 * j], b = s.e[2 * j + 1];
      ctx.moveTo(s.x[a], s.y[a]); ctx.lineTo(s.x[b], s.y[b]);
    }
    ctx.strokeStyle = colour; ctx.lineWidth = kind === 2 ? lw * 1.2 : lw; ctx.stroke();
  }
  // nodes, batched by kind
  for (const kind of [3, 1, 2]) {
    ctx.beginPath();
    for (let i = 1; i < s.n; i++) {
      if (s.k[i] !== kind) continue;
      const r = (nodeRadiusPx(s.dg[i]) * sizeBoost) / scale;
      ctx.moveTo(s.x[i] + r, s.y[i]); ctx.arc(s.x[i], s.y[i], r, 0, Math.PI * 2);
    }
    ctx.fillStyle = hsl(kindColour(p, kind), 0.85); ctx.fill();
  }
}

// Spatial grid for hover / click lookup in world space.
function buildGrid(s: GraphSnapshot, cell = 0.02) {
  const grid = new Map<string, number[]>();
  for (let i = 0; i < s.n; i++) {
    const key = `${Math.floor(s.x[i] / cell)},${Math.floor(s.y[i] / cell)}`;
    (grid.get(key) ?? grid.set(key, []).get(key)!).push(i);
  }
  return (wx: number, wy: number, radiusWorld: number) => {
    const cx = Math.floor(wx / cell), cy = Math.floor(wy / cell), reach = Math.ceil(radiusWorld / cell);
    let best = -1, bestD = radiusWorld * radiusWorld;
    for (let dx = -reach; dx <= reach; dx++) for (let dy = -reach; dy <= reach; dy++) {
      for (const i of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
        const d = (s.x[i] - wx) ** 2 + (s.y[i] - wy) ** 2;
        if (d < bestD) { bestD = d; best = i; }
      }
    }
    return best;
  };
}

export function NetworkCanvas({ snapshot, mode, focusId, onClose }: {
  snapshot: GraphSnapshot; mode: Mode; focusId: string | null; onClose?: () => void;
}) {
  const navigate = useNavigate();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const g = useMemo(() => prepare(snapshot), [snapshot]);
  const find = useMemo(() => buildGrid(snapshot), [snapshot]);
  const cam = useRef<Camera>({ cx: 0, cy: 0, z: 1, rot: 0 });
  const target = useRef<Camera>({ cx: 0, cy: 0, z: 1, rot: 0 });
  const hoverRef = useRef(-1);
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number>(-1);
  const interactive = mode === "explore";

  const focusIndex = focusId ? g.byId.get(focusId) ?? -1 : -1;
  const active = interactive && selected >= 0 ? selected : focusIndex;

  // Names on demand when the snapshot has none (no data plan): labels, hover, the open card.
  const needNames = useRef(new Set<number>());
  const [, setNamesVersion] = useState(0);
  const redraw = () => (canvasRef.current as unknown as { __setActive?: (n: number) => void } | null)?.__setActive?.(active);
  useEffect(() => {
    if (!interactive || snapshot.named !== false) return;
    const t = setInterval(async () => {
      if (!needNames.current.size) return;
      const ask = [...needNames.current].slice(0, 60);
      ask.forEach((i) => needNames.current.delete(i));
      if (await fillNames(snapshot, ask)) { setNamesVersion((v) => v + 1); redraw(); }
    }, 700);
    return () => clearInterval(t);
  }, [interactive, snapshot]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (snapshot.named !== false) return;
    const want = [hover?.i ?? -1, active].filter((i) => i > 0 && !snapshot.nm[i]);
    if (want.length) void fillNames(snapshot, want).then((ok) => { if (ok) setNamesVersion((v) => v + 1); });
  }, [hover?.i, active, snapshot]);
  const [remote, setRemote] = useState<number[]>([]);
  useEffect(() => {
    const q = query.trim();
    if (snapshot.named !== false || q.length < 2) { setRemote([]); return; }
    const t = setTimeout(() => { void searchGraph(snapshot, g.byId, q).then(setRemote); }, 350);
    return () => clearTimeout(t);
  }, [query, snapshot, g]);

  // glide to the focus node (or back to the whole network)
  useEffect(() => {
    if (active >= 0) {
      target.current = { ...target.current, cx: snapshot.x[active], cy: snapshot.y[active], z: interactive ? 4 : 1.7 };
    } else {
      target.current = { ...target.current, cx: 0, cy: 0, z: interactive ? 1 : 1 };
    }
  }, [active, interactive, snapshot]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const mobile = window.matchMedia?.("(max-width: 768px)").matches ?? false;
    let dark = document.documentElement.classList.contains("dark");
    let pal = palette();
    let w = 0, h = 0, dpr = 1;
    let cache: HTMLCanvasElement | null = null;
    const CACHE_PX = mobile ? 1600 : 3000;

    const baseR = () => (interactive ? 0.46 * Math.min(w, h) : 0.62 * Math.max(w, h));
    const buildCache = () => {
      if (interactive) { cache = null; return; }
      const c = document.createElement("canvas");
      c.width = c.height = CACHE_PX;
      const cx = c.getContext("2d")!;
      const scale = CACHE_PX / 2;
      cx.setTransform(scale, 0, 0, scale, CACHE_PX / 2, CACHE_PX / 2);
      drawGraph(cx, g, pal, scale, dark, mobile ? 1.6 : 1.3);
      cache = c;
    };
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    };
    resize(); buildCache();

    // world → screen (CSS px)
    const toScreen = (wx: number, wy: number) => {
      const c = cam.current, R = baseR() * c.z;
      const dx = (wx - c.cx) * R, dy = (wy - c.cy) * R;
      const cos = Math.cos(c.rot), sin = Math.sin(c.rot);
      return [w / 2 + dx * cos - dy * sin, h / 2 + dx * sin + dy * cos];
    };
    const toWorld = (sx: number, sy: number) => {
      const c = cam.current, R = baseR() * c.z;
      const dx = sx - w / 2, dy = sy - h / 2;
      const cos = Math.cos(-c.rot), sin = Math.sin(-c.rot);
      return [c.cx + (dx * cos - dy * sin) / R, c.cy + (dx * sin + dy * cos) / R];
    };

    // the loop reads the latest focus from here (updated via __setActive below)
    const activeRef = { current: active };

    // signal pulses travelling along investment / affiliation links
    const linkIdx: number[] = [];
    for (let j = 0; j < snapshot.ek.length; j++) if (snapshot.ek[j] !== 0) linkIdx.push(j);
    type Pulse = { j: number; t0: number; dur: number; rev: boolean };
    const pulses: Pulse[] = [];
    const MAX_PULSES = reduceMotion ? 0 : mobile ? 18 : 48;
    const newPulse = (now: number): Pulse => {
      // half the pulses run near the focus node when there is one
      const f = activeRef.current;
      if (f >= 0 && g.adj[f].length && Math.random() < 0.5) {
        const nb = g.adj[f][Math.floor(Math.random() * g.adj[f].length)];
        for (let j = 0; j < snapshot.ek.length; j++) {
          const a = snapshot.e[2 * j], b = snapshot.e[2 * j + 1];
          if ((a === f && b === nb) || (b === f && a === nb)) return { j, t0: now, dur: 1400 + Math.random() * 1400, rev: a !== f };
        }
      }
      return { j: linkIdx[Math.floor(Math.random() * linkIdx.length)], t0: now, dur: 2200 + Math.random() * 2600, rev: Math.random() < 0.5 };
    };

    let raf = 0, last = 0, running = true;
    const frame = (now: number) => {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      const minGap = interactive ? 16 : mobile ? 66 : 42; // ~60 explore · 15 phone · 24 desktop background
      if (now - last < minGap) return;
      const dt = Math.min(100, now - (last || now));
      last = now;

      // camera easing (+ slow drift in the background)
      const c = cam.current, t = target.current;
      const ease = 1 - Math.pow(0.0015, dt / 1000);
      c.cx += (t.cx - c.cx) * ease; c.cy += (t.cy - c.cy) * ease; c.z += (t.z - c.z) * ease;
      if (!interactive && !reduceMotion) c.rot += (dt / 1000) * (activeRef.current >= 0 ? 0.004 : 0.012);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const R = baseR() * c.z;

      if (cache) {
        ctx.save();
        ctx.translate(w / 2, h / 2); ctx.rotate(c.rot);
        ctx.scale((R * 2) / CACHE_PX, (R * 2) / CACHE_PX);
        ctx.translate(-((c.cx + 1) / 2) * CACHE_PX, -((c.cy + 1) / 2) * CACHE_PX);
        ctx.drawImage(cache, 0, 0);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(w / 2, h / 2); ctx.rotate(c.rot); ctx.scale(R, R); ctx.translate(-c.cx, -c.cy);
        drawGraph(ctx, g, pal, R, dark, 1 + Math.min(1.5, c.z / 6));
        ctx.restore();
      }

      // VenturePrep core: breathing glow at the centre
      const [ox, oy] = toScreen(0, 0);
      const breathe = reduceMotion ? 1 : 1 + 0.15 * Math.sin(now / 900);
      const coreR = (interactive ? 9 : 14) * breathe * Math.min(2, 0.8 + c.z * 0.2);
      const grad = ctx.createRadialGradient(ox, oy, 0, ox, oy, coreR * 3);
      grad.addColorStop(0, hsl(pal.core, 0.95)); grad.addColorStop(0.35, hsl(pal.core, 0.45)); grad.addColorStop(1, hsl(pal.core, 0));
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(ox, oy, coreR * 3, 0, Math.PI * 2); ctx.fill();
      if (interactive) {
        ctx.font = "600 12px 'DM Sans', system-ui, sans-serif"; ctx.textAlign = "center";
        ctx.lineWidth = 3; ctx.strokeStyle = hsl(pal.halo, 0.9); ctx.strokeText("VenturePrep", ox, oy + coreR + 16);
        ctx.fillStyle = hsl(pal.text, 0.95); ctx.fillText("VenturePrep", ox, oy + coreR + 16);
      }

      // focus: its links and neighbours light up
      const f = activeRef.current;
      if (f >= 0) {
        const [fx, fy] = toScreen(snapshot.x[f], snapshot.y[f]);
        const nbrs = g.adj[f].slice(0, 200);
        ctx.beginPath();
        for (const nb of nbrs) { const [nx, ny] = toScreen(snapshot.x[nb], snapshot.y[nb]); ctx.moveTo(fx, fy); ctx.lineTo(nx, ny); }
        ctx.strokeStyle = hsl(pal.core, 0.55); ctx.lineWidth = 1.2; ctx.stroke();
        for (const nb of nbrs) {
          const [nx, ny] = toScreen(snapshot.x[nb], snapshot.y[nb]);
          ctx.beginPath(); ctx.arc(nx, ny, 3.2, 0, Math.PI * 2); ctx.fillStyle = hsl(kindColour(pal, snapshot.k[nb]), 1); ctx.fill();
        }
        const pulse = reduceMotion ? 1 : 1 + 0.25 * Math.sin(now / 500);
        const fg = ctx.createRadialGradient(fx, fy, 0, fx, fy, 22 * pulse);
        fg.addColorStop(0, hsl(pal.core, 0.9)); fg.addColorStop(1, hsl(pal.core, 0));
        ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(fx, fy, 22 * pulse, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(fx, fy, 5, 0, Math.PI * 2); ctx.fillStyle = hsl(kindColour(pal, snapshot.k[f]), 1); ctx.fill();
      }

      // pulses
      while (pulses.length < MAX_PULSES) pulses.push(newPulse(now - Math.random() * 2000));
      for (let p = 0; p < pulses.length; p++) {
        const pu = pulses[p];
        let tt = (now - pu.t0) / pu.dur;
        if (tt >= 1) { pulses[p] = newPulse(now); continue; }
        if (pu.rev) tt = 1 - tt;
        const a = snapshot.e[2 * pu.j], b = snapshot.e[2 * pu.j + 1];
        const [ax, ay] = toScreen(snapshot.x[a], snapshot.y[a]);
        const [bx, by] = toScreen(snapshot.x[b], snapshot.y[b]);
        const px = ax + (bx - ax) * tt, py = ay + (by - ay) * tt;
        if (px < -20 || py < -20 || px > w + 20 || py > h + 20) continue;
        const colour = snapshot.ek[pu.j] === 2 ? pal.angel : pal.core;
        const pg = ctx.createRadialGradient(px, py, 0, px, py, 7);
        pg.addColorStop(0, hsl(colour, 0.95)); pg.addColorStop(1, hsl(colour, 0));
        ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, py, 7, 0, Math.PI * 2); ctx.fill();
      }

      // explore: labels for big hubs (more as you zoom in) + hovered node
      if (interactive) {
        const minDeg = c.z < 1.5 ? 40 : c.z < 3 ? 15 : c.z < 6 ? 6 : 2;
        ctx.font = "500 11px 'DM Sans', system-ui, sans-serif"; ctx.textAlign = "left";
        let drawn = 0;
        for (let i = 1; i < snapshot.n && drawn < 90; i++) {
          if (snapshot.dg[i] < minDeg && i !== f) continue;
          const [sx, sy] = toScreen(snapshot.x[i], snapshot.y[i]);
          if (sx < 0 || sy < 0 || sx > w || sy > h) continue;
          if (!snapshot.nm[i]) { needNames.current.add(i); continue; }
          const label = snapshot.nm[i].length > 26 ? snapshot.nm[i].slice(0, 25) + "…" : snapshot.nm[i];
          ctx.lineWidth = 3; ctx.strokeStyle = hsl(pal.halo, 0.85); ctx.strokeText(label, sx + 6, sy + 4);
          ctx.fillStyle = hsl(pal.text, 0.9); ctx.fillText(label, sx + 6, sy + 4);
          drawn++;
        }
        const hv = hoverRef.current;
        if (hv >= 0) {
          const [hx, hy] = toScreen(snapshot.x[hv], snapshot.y[hv]);
          ctx.beginPath(); ctx.arc(hx, hy, 8, 0, Math.PI * 2); ctx.strokeStyle = hsl(pal.text, 0.9); ctx.lineWidth = 2; ctx.stroke();
        }
      }
      if (reduceMotion && !interactive && Math.abs(c.z - t.z) < 0.001 && Math.abs(c.cx - t.cx) < 0.0001) {
        // still image: stop the loop until something changes
        running = false;
      }
    };
    const start = () => { if (!running) { running = true; last = 0; } cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); };
    start();

    const onVis = () => { if (document.hidden) { running = false; cancelAnimationFrame(raf); } else start(); };
    const onResize = () => { resize(); buildCache(); start(); };
    const themeObs = new MutationObserver(() => {
      const d = document.documentElement.classList.contains("dark");
      if (d !== dark) { dark = d; pal = palette(); buildCache(); start(); }
    });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("resize", onResize);

    // ── explore-mode input ───────────────────────────────────────────────────
    let dragging: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch: { d: number; z: number } | null = null;
    const rectXY = (e: PointerEvent | WheelEvent) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const [sx, sy] = rectXY(e);
      const [wx, wy] = toWorld(sx, sy);
      const z = Math.min(40, Math.max(0.6, target.current.z * (e.deltaY < 0 ? 1.15 : 0.87)));
      // zoom towards the cursor
      const k = 1 - target.current.z / z;
      target.current = { ...target.current, z, cx: target.current.cx + (wx - target.current.cx) * k, cy: target.current.cy + (wy - target.current.cy) * k };
      start();
    };
    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [p1, p2] = [...pointers.values()];
        pinch = { d: Math.hypot(p1.x - p2.x, p1.y - p2.y), z: target.current.z };
        dragging = null;
      } else {
        dragging = { x: e.clientX, y: e.clientY, cx: target.current.cx, cy: target.current.cy, moved: false };
        // touch has no hover: pick the node under the finger now
        const [sx, sy] = rectXY(e);
        const [wx, wy] = toWorld(sx, sy);
        hoverRef.current = find(wx, wy, (e.pointerType === "touch" ? 22 : 12) / (baseR() * cam.current.z));
      }
    };
    const onMove = (e: PointerEvent) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        const [p1, p2] = [...pointers.values()];
        const d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        target.current = { ...target.current, z: Math.min(40, Math.max(0.6, pinch.z * (d / pinch.d))) };
        cam.current.z = target.current.z;
        start();
        return;
      }
      if (dragging) {
        const dx = e.clientX - dragging.x, dy = e.clientY - dragging.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) dragging.moved = true;
        const R = baseR() * cam.current.z;
        const cos = Math.cos(-cam.current.rot), sin = Math.sin(-cam.current.rot);
        target.current = { ...target.current, cx: dragging.cx - (dx * cos - dy * sin) / R, cy: dragging.cy - (dx * sin + dy * cos) / R };
        cam.current.cx = target.current.cx; cam.current.cy = target.current.cy;
        start();
        return;
      }
      const [sx, sy] = rectXY(e);
      const [wx, wy] = toWorld(sx, sy);
      const i = find(wx, wy, 12 / (baseR() * cam.current.z));
      if (i !== hoverRef.current) {
        hoverRef.current = i;
        setHover(i >= 0 ? { i, x: sx, y: sy } : null);
        canvas.style.cursor = i > 0 ? "pointer" : "grab";
      } else if (i >= 0) setHover({ i, x: sx, y: sy });
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      const wasDrag = dragging?.moved;
      dragging = null;
      if (wasDrag) return;
      const i = hoverRef.current;
      if (i > 0) {
        if (activeRef.current === i) {
          const href = nodeHref(snapshot, i);
          if (href) { onClose?.(); navigate(href); }
        } else {
          setSelected(i);
        }
      }
    };
    if (interactive) {
      canvas.addEventListener("wheel", onWheel, { passive: false });
      canvas.addEventListener("pointerdown", onDown);
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerup", onUp);
      canvas.addEventListener("pointercancel", onUp);
    }

    // expose the latest focus to the loop without restarting it
    (canvas as unknown as { __setActive?: (n: number) => void }).__setActive = (n: number) => { activeRef.current = n; start(); };

    return () => {
      running = false; cancelAnimationFrame(raf);
      themeObs.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("resize", onResize);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
    };
    // the loop reads focus via __setActive; rebuild only when the data or mode changes
  }, [g, find, snapshot, interactive, navigate, onClose]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    (canvasRef.current as unknown as { __setActive?: (n: number) => void } | null)?.__setActive?.(active);
  }, [active]);

  // Esc closes explore mode
  useEffect(() => {
    if (!interactive) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose?.(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [interactive, onClose]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    if (snapshot.named === false) return remote;
    const out: number[] = [];
    for (let i = 1; i < snapshot.n && out.length < 40; i++) if (snapshot.nm[i].toLowerCase().includes(q)) out.push(i);
    return out.sort((a, b) => snapshot.dg[b] - snapshot.dg[a]).slice(0, 8);
  }, [query, snapshot, remote]);

  const kindName = (i: number) => (snapshot.k[i] === 3 ? "Startup" : snapshot.k[i] === 2 ? "Angel" : "Investor");

  if (!interactive) {
    return <canvas ref={canvasRef} className="w-full h-full block" aria-hidden />;
  }
  return (
    <div className="fixed inset-0 z-[60] bg-background/95 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Explore the VenturePrep network">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block touch-none cursor-grab" />

      {/* top bar: search + close */}
      <div className="absolute top-3 left-3 right-3 flex items-start gap-2">
        <div className="relative w-full max-w-sm">
          <label className="flex items-center gap-2 rounded-md border bg-card/95 px-3 h-10 shadow-sm focus-within:ring-2 focus-within:ring-ring">
            <Search className="h-4 w-4 text-muted-foreground shrink-0" />
            <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${snapshot.n.toLocaleString()} investors, angels, startups…`}
              aria-label="Search the network" className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
          </label>
          {results.length > 0 && (
            <ul className="absolute mt-1 w-full rounded-md border bg-popover shadow-lg overflow-hidden">
              {results.map((i) => (
                <li key={i}>
                  <button type="button" onClick={() => { setSelected(i); setQuery(""); }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted">
                    <span className="truncate font-medium">{snapshot.nm[i]}</span>
                    <span className="text-xs text-muted-foreground shrink-0">{kindName(i)} · {snapshot.dg[i]} links</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="ml-auto flex gap-1">
          {[
            { icon: Plus, label: "Zoom in", run: () => { target.current = { ...target.current, z: Math.min(40, target.current.z * 1.4) }; } },
            { icon: Minus, label: "Zoom out", run: () => { target.current = { ...target.current, z: Math.max(0.6, target.current.z / 1.4) }; } },
            { icon: LocateFixed, label: "Back to VenturePrep", run: () => { setSelected(-1); target.current = { ...target.current, cx: 0, cy: 0, z: 1 }; } },
            { icon: X, label: "Close (Esc)", run: () => onClose?.() },
          ].map(({ icon: Icon, label, run }) => (
            <button key={label} type="button" onClick={run} aria-label={label} title={label}
              className="h-10 w-10 grid place-items-center rounded-md border bg-card/95 shadow-sm hover:bg-muted">
              <Icon className="h-4 w-4" />
            </button>
          ))}
        </div>
      </div>

      {/* hover tooltip */}
      {hover && hover.i > 0 && (
        <div className="pointer-events-none absolute rounded-md border bg-popover px-2.5 py-1.5 text-xs shadow-md"
          style={{ left: Math.min(hover.x + 14, window.innerWidth - 220), top: hover.y + 14 }}>
          <p className="font-semibold text-sm">{snapshot.nm[hover.i] || "…"}</p>
          <p className="text-muted-foreground">{kindName(hover.i)} · {snapshot.dg[hover.i]} connections · ring {snapshot.dp[hover.i]}</p>
          <p className="text-muted-foreground">{active === hover.i ? "Click again to open the profile" : "Click to focus"}</p>
        </div>
      )}

      {/* selected node card */}
      {active > 0 && (
        <div className="absolute bottom-20 left-3 right-3 sm:right-auto sm:w-80 rounded-lg border bg-card/95 p-3 shadow-lg">
          <p className="font-semibold">{snapshot.nm[active] || "…"}</p>
          <p className="text-xs text-muted-foreground">{kindName(active)} · {snapshot.dg[active]} connections · {snapshot.dp[active]} steps from VenturePrep</p>
          {nodeHref(snapshot, active) && (
            <button type="button" onClick={() => { onClose?.(); navigate(nodeHref(snapshot, active)!); }}
              className="mt-2 w-full rounded-md bg-primary text-primary-foreground text-sm font-semibold h-9 hover:opacity-90">
              Open profile
            </button>
          )}
        </div>
      )}

      {/* legend */}
      <div className="absolute bottom-3 left-3 flex flex-wrap gap-x-3 gap-y-1 rounded-md border bg-card/95 px-2.5 py-1.5 text-xs text-muted-foreground">
        {[["Investor", "--info"], ["Angel", "--warning"], ["Startup", "--success"], ["VenturePrep", "--accent"]].map(([l, v]) => (
          <span key={l} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: `hsl(var(${v}))` }} />{l}</span>
        ))}
        <span className="hidden sm:inline">· {snapshot.n.toLocaleString()} nodes · {snapshot.stats.links.toLocaleString()} links</span>
      </div>
    </div>
  );
}
