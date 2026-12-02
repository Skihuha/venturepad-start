// ── NetworkGraph: ego network of an investor or startup ──────────────────────
// Radial layout: the focus node in the middle, direct connections on the inner
// ring, second-degree connections on the outer ring placed next to the inner
// nodes they connect through (fewer crossings than a free-floating force
// layout, and stable between renders). Plain SVG, no graph library.
import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import { Minus, Plus, LocateFixed } from "lucide-react";
import type { GraphLink, GraphNode, Neighborhood } from "@/lib/graph";

const COLORS = {
  company: "hsl(var(--success))",
  fund: "hsl(var(--info))",
  angel: "hsl(var(--warning))",
};
const nodeColor = (n: GraphNode) => (n.type === "company" ? COLORS.company : n.kind === "person" ? COLORS.angel : COLORS.fund);
const radius = (n: GraphNode, center: boolean) => (center ? 15 : Math.min(13, 4 + Math.sqrt(Math.max(1, n.degree)) * 1.5));

interface Placed extends GraphNode { x: number; y: number; angle: number }

// Inner ring radius: roomier for big hubs, wider when there's no outer ring.
function innerRadius(data: Neighborhood): number {
  const ring1 = data.nodes.filter((n) => n.hop === 1).length;
  const hasRing2 = data.nodes.some((n) => n.hop === 2);
  return hasRing2 ? (ring1 > 30 ? 170 : 150) : 190;
}

function layout(data: Neighborhood): Map<string, Placed> {
  const placed = new Map<string, Placed>();
  const center = data.nodes.find((n) => n.key === data.center);
  if (!center) return placed;
  placed.set(center.key, { ...center, x: 0, y: 0, angle: 0 });

  const ring1 = data.nodes.filter((n) => n.hop === 1).sort((a, b) => b.degree - a.degree || a.name.localeCompare(b.name));
  const ring2 = data.nodes.filter((n) => n.hop === 2);
  const r1 = innerRadius(data);
  const r2 = 300;
  ring1.forEach((n, i) => {
    const a = (i / Math.max(1, ring1.length)) * Math.PI * 2 - Math.PI / 2;
    placed.set(n.key, { ...n, x: Math.cos(a) * r1, y: Math.sin(a) * r1, angle: a });
  });

  // outer ring: order by the mean angle of the inner nodes each one links to
  const neighbours = new Map<string, string[]>();
  for (const l of data.links) {
    neighbours.set(l.source, [...(neighbours.get(l.source) ?? []), l.target]);
    neighbours.set(l.target, [...(neighbours.get(l.target) ?? []), l.source]);
  }
  const withAngle = ring2.map((n) => {
    const angles = (neighbours.get(n.key) ?? []).map((k) => placed.get(k)).filter((p): p is Placed => !!p && p.hop === 1).map((p) => p.angle);
    const mean = angles.length
      ? Math.atan2(angles.reduce((s, a) => s + Math.sin(a), 0), angles.reduce((s, a) => s + Math.cos(a), 0))
      : 0;
    return { n, mean };
  }).sort((a, b) => a.mean - b.mean);
  withAngle.forEach(({ n }, i) => {
    const a = (i / Math.max(1, withAngle.length)) * Math.PI * 2 - Math.PI / 2 + (withAngle[0]?.mean ?? 0) + Math.PI / 2;
    placed.set(n.key, { ...n, x: Math.cos(a) * r2, y: Math.sin(a) * r2, angle: a });
  });
  return placed;
}

const short = (s: string, n = 22) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

export function NetworkGraph({
  data, height = 440, onSelect, selectedKey,
}: { data: Neighborhood; height?: number; onSelect?: (n: GraphNode) => void; selectedKey?: string }) {
  const placed = useMemo(() => layout(data), [data]);
  const [hover, setHover] = useState<string | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);

  const focus = hover ?? selectedKey ?? null;
  const linked = useMemo(() => {
    const s = new Set<string>();
    if (!focus) return s;
    s.add(focus);
    for (const l of data.links) {
      if (l.source === focus) s.add(l.target);
      if (l.target === focus) s.add(l.source);
    }
    return s;
  }, [focus, data.links]);

  // Crowded inner ring: label only its most connected nodes; the rest on hover/focus.
  const labelled = useMemo(() => {
    const ring1 = [...placed.values()].filter((n) => n.hop === 1).sort((a, b) => b.degree - a.degree);
    return new Set((ring1.length <= 24 ? ring1 : ring1.slice(0, 14)).map((n) => n.key));
  }, [placed]);
  const showLabel = (n: Placed) => n.hop === 0 || (focus ? linked.has(n.key) : labelled.has(n.key));

  const onWheel = (e: ReactWheelEvent) => {
    e.preventDefault();
    setView((v) => ({ ...v, k: Math.min(3, Math.max(0.4, v.k * (e.deltaY < 0 ? 1.12 : 0.89))) }));
  };
  const onDown = (e: ReactPointerEvent) => { drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false }; };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    setView((v) => ({ ...v, x: d.vx + dx / v.k, y: d.vy + dy / v.k }));
  };
  const onUp = () => { setTimeout(() => { drag.current = null; }, 0); };

  const center = placed.get(data.center);
  const label = center ? `Network of ${center.name}: ${data.totals.direct} direct and ${data.totals.second} second-degree connections` : "Network";

  return (
    <div className="relative rounded-lg border bg-card overflow-hidden select-none" style={{ height }}>
      <svg
        role="img" aria-label={label} viewBox="-400 -340 800 680" className="w-full h-full touch-none cursor-grab active:cursor-grabbing"
        onWheel={onWheel} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}
      >
        <g transform={`scale(${view.k}) translate(${view.x} ${view.y})`}>
          {/* rings */}
          <circle r={innerRadius(data)} fill="none" stroke="hsl(var(--border))" strokeDasharray="2 6" />
          {data.nodes.some((n) => n.hop === 2) && <circle r={300} fill="none" stroke="hsl(var(--border))" strokeDasharray="2 6" />}
          {/* links */}
          {data.links.map((l: GraphLink, i) => {
            const a = placed.get(l.source), b = placed.get(l.target);
            if (!a || !b) return null;
            const on = focus ? linked.has(l.source) && linked.has(l.target) && (l.source === focus || l.target === focus) : false;
            return (
              <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                stroke={l.kind === "affiliation" ? COLORS.angel : "hsl(var(--muted-foreground))"}
                strokeOpacity={focus ? (on ? 0.85 : 0.06) : a.hop + b.hop <= 1 ? 0.45 : 0.18}
                strokeWidth={on ? 1.8 : 1} strokeDasharray={l.kind === "affiliation" ? "4 3" : undefined} />
            );
          })}
          {/* nodes */}
          {[...placed.values()].sort((a, b) => b.hop - a.hop).map((n) => {
            const isCenter = n.key === data.center;
            const dim = focus && !linked.has(n.key);
            const r = radius(n, isCenter);
            const lx = n.x >= 0 ? r + 4 : -(r + 4);
            return (
              <g key={n.key} transform={`translate(${n.x} ${n.y})`} opacity={dim ? 0.18 : 1}
                className={onSelect ? "cursor-pointer" : undefined}
                onPointerEnter={() => setHover(n.key)} onPointerLeave={() => setHover(null)}
                onClick={() => { if (!drag.current?.moved) onSelect?.(n); }}
                tabIndex={0} role="button" aria-label={`${n.name}, ${n.type === "company" ? "startup" : n.kind === "person" ? "angel" : "investor"}, ${n.degree} connections`}
                onKeyDown={(e) => { if (e.key === "Enter") onSelect?.(n); }}
                onFocus={() => setHover(n.key)} onBlur={() => setHover(null)}>
                <circle r={r} fill={nodeColor(n)} stroke={isCenter ? "hsl(var(--foreground))" : "hsl(var(--card))"} strokeWidth={isCenter ? 3 : 1.5} />
                {showLabel(n) && (
                  <text x={isCenter ? 0 : lx} y={isCenter ? r + 16 : 4} textAnchor={isCenter ? "middle" : n.x >= 0 ? "start" : "end"}
                    fontSize={isCenter ? 14 : 11} fontWeight={isCenter ? 700 : 500}
                    fill="hsl(var(--foreground))" stroke="hsl(var(--card))" strokeWidth={3} paintOrder="stroke">
                    {short(n.name, isCenter ? 34 : 22)}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* controls */}
      <div className="absolute top-2 right-2 flex flex-col gap-1">
        {[
          { icon: Plus, label: "Zoom in", run: () => setView((v) => ({ ...v, k: Math.min(3, v.k * 1.25) })) },
          { icon: Minus, label: "Zoom out", run: () => setView((v) => ({ ...v, k: Math.max(0.4, v.k / 1.25) })) },
          { icon: LocateFixed, label: "Reset view", run: () => setView({ x: 0, y: 0, k: 1 }) },
        ].map(({ icon: Icon, label: l, run }) => (
          <button key={l} type="button" onClick={run} aria-label={l} title={l}
            className="h-8 w-8 grid place-items-center rounded-md border bg-card/90 backdrop-blur hover:bg-muted">
            <Icon className="h-4 w-4" />
          </button>
        ))}
      </div>

      {/* legend */}
      <div className="absolute bottom-2 left-2 flex flex-wrap gap-x-3 gap-y-1 rounded-md bg-card/90 backdrop-blur px-2 py-1 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS.fund }} />Investor</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS.angel }} />Angel</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS.company }} />Startup</span>
        <span className="hidden sm:inline">· size = connections</span>
      </div>
    </div>
  );
}
