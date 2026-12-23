"""Generate MyGee's giraffe coat (patches, mane, hooves, face details).

Reads the outline paths from frontend/src/components/g/g-art.ts and writes
frontend/src/components/g/g-coat.ts. The patches come from one Voronoi field
laid over the whole body, so where parts overlap (neck over body, legs over
body) the patches line up. Each part only gets the pieces inside it, so they
move with that part and never change its bounding box (poses pivot on it).

Needs: pip install scipy shapely svgpathtools
Run from the repository root:  python3 scripts/g/gen-coat.py
"""
import json, math, random, re
from pathlib import Path
import numpy as np
from scipy.spatial import Voronoi
from shapely.geometry import Polygon, MultiPolygon, LineString, Point, box
from shapely.ops import unary_union
from shapely import affinity
from svgpathtools import parse_path

ROOT = Path(__file__).resolve().parents[2]
ART = (ROOT / "frontend/src/components/g/g-art.ts").read_text()
P = dict(re.findall(r'^  (\w+): "([^"]+)",$', ART, re.M))
rng = random.Random(7)


def poly(d, n=600):
    p = parse_path(d)
    pts = [p.point(i / n) for i in range(n)]
    g = Polygon([(z.real, z.imag) for z in pts]).buffer(0)
    return g


def to_d(geom, nd=1):
    if geom.is_empty:
        return ""
    geoms = geom.geoms if hasattr(geom, "geoms") else [geom]
    out = []
    for g in geoms:
        if g.geom_type != "Polygon" or g.area < 0.25:
            continue
        rings = [g.exterior] + list(g.interiors)
        for r in rings:
            c = list(r.coords)[:-1]
            if len(c) < 3:
                continue
            f = lambda v: (f"{v:.{nd}f}").rstrip("0").rstrip(".")
            out.append("M" + " ".join(f"{f(x)},{f(y)}" for x, y in c) + "Z")
    return "".join(out)


parts = {k: poly(P[k]) for k in ["head", "neck", "torso", "legFN", "legFF", "legRN", "legRF"]}
body = unary_union([parts[k] for k in ["neck", "torso", "legFN", "legFF", "legRN", "legRF"]])


def radius(x, y):
    """Patch size by place: small up the neck, big on the body, small on the legs."""
    if y < 112:  # neck
        return 3.4 + (y - 38) / (112 - 38) * 4.6
    if y < 160:
        return 8.0
    return max(3.6, 5.6 - (y - 160) * 0.07)


# Poisson-disc points with a varying radius.
minx, miny, maxx, maxy = body.bounds
from shapely.prepared import prep
near_body = prep(body.buffer(6))
pts = []
for _ in range(60000):
    x, y = rng.uniform(minx - 6, maxx + 6), rng.uniform(miny - 6, maxy + 6)
    if not near_body.contains(Point(x, y)):
        continue
    r = radius(x, y)
    if all((x - a) ** 2 + (y - b) ** 2 >= (0.82 * min(r, radius(a, b))) ** 2 for a, b in pts):
        pts.append((x, y))
far = [(-500, -500), (600, -500), (-500, 800), (600, 800)]
vor = Voronoi(np.array(pts + far))

cells = []  # (shape, shade)
for i, (x, y) in enumerate(pts):
    reg = vor.regions[vor.point_region[i]]
    if -1 in reg or not reg:
        continue
    cell = Polygon([vor.vertices[j] for j in reg])
    r = radius(x, y)
    gap, rnd = 0.05 * r + 0.18, 0.2 * r  # thin cream lines, softened corners
    c = cell.buffer(-gap).buffer(-rnd).buffer(rnd, quad_segs=3)
    # Legs: patches shrink towards the knee and stop below it.
    if y > 166:
        f = max(0.45, 1 - (y - 166) / 30)
        c = affinity.scale(c, f, f, origin=(x, y))
    if c.is_empty or y > 186:
        continue
    cells.append((c, rng.random() < 0.5))

coat = {}
for k in ["neck", "torso", "legFN", "legFF", "legRN", "legRF"]:
    # Legs: patches stop below the knee, and reach only a short way up into the body,
    # past the base colour's edge (enough to hide the join) but not so far that a
    # swinging leg shows doubled patches over the body's own.
    shape = parts[k] if k in ("neck", "torso") else parts[k].intersection(box(-20, 0, 120, 188)).difference(parts["torso"].buffer(-3.4))
    a = unary_union([c for c, s in cells if s]).intersection(shape).simplify(0.12)
    b = unary_union([c for c, s in cells if not s]).intersection(shape).simplify(0.12)
    coat[k] = [to_d(a), to_d(b)]
    # Base colour only where the part shows (plus a small overlap): the patches,
    # which run past it into the body, then hide the join, so no seam line shows.
    if k != "torso":
        coat[k + "Base"] = to_d(parts[k].difference(parts["torso"].buffer(-1.6)).simplify(0.05), 2)
    coat[k + "Hoof"] = to_d(parts[k].intersection(box(-20, 215.2, 120, 230)).simplify(0.05)) if k.startswith("leg") else None
coat = {k: v for k, v in coat.items() if v is not None}

# Mane: a wavy strip along the back of the neck, sticking out a little.
back = parse_path("M61,118 C54,110 47.5,97 42.5,83 C38.5,70 34.5,54 29.8,38")
outer, inner = [], []
N = 90
for i in range(N + 1):
    t = 0.12 + 0.86 * i / N  # from the withers up to just behind the head
    z, dz = back.point(t), back.derivative(t)
    nx, ny = dz.imag, -dz.real  # normal pointing outwards (away from the throat)
    l = math.hypot(nx, ny); nx, ny = nx / l, ny / l
    w = 1.25 + 0.45 * math.sin(i * 1.7)
    outer.append((z.real + nx * (0.55 + 0.35 * math.sin(i * 2.3 + 1)), z.imag + ny * (0.55 + 0.35 * math.sin(i * 2.3 + 1))))
    inner.append((z.real - nx * w, z.imag - ny * w))
mane = Polygon(outer + inner[::-1]).buffer(0)
mane = mane.intersection(parts["neck"].buffer(0.9)).buffer(0.2).buffer(-0.2).simplify(0.06)
coat["mane"] = to_d(mane, 2)

# Head: a few small spots on the forehead, horn tips, ears, muzzle and nostrils.
head = parts["head"]
spots = []
for (x, y, r) in [(22.3, 31.6, 1.05), (25.0, 32.6, 1.25), (27.6, 31.4, 0.95), (24.1, 35.0, 0.8), (26.6, 34.8, 0.75), (21.2, 37.8, 0.6), (28.4, 37.6, 0.65)]:
    spots.append(affinity.rotate(Point(x, y).buffer(r, quad_segs=4), rng.uniform(0, 90)).buffer(0))
coat["headSpots"] = to_d(unary_union(spots).intersection(head).simplify(0.05), 2)
coat["horns"] = to_d(head.intersection(box(0, 0, 60, 26.7)).simplify(0.03), 2)
ears = unary_union([head.intersection(box(0, 0, 19.8, 60)), head.intersection(box(30.4, 0, 60, 60))]).buffer(-0.45)
coat["ears"] = to_d(ears.simplify(0.03), 2)
coat["muzzle"] = to_d(head.intersection(affinity.scale(Point(25.1, 44.2).buffer(1, quad_segs=8), 5.4, 3.6)).simplify(0.03), 2)
coat["nostrils"] = to_d(unary_union([affinity.scale(Point(23.3, 42.4).buffer(1, quad_segs=4), 0.5, 0.36), affinity.scale(Point(26.9, 42.4).buffer(1, quad_segs=4), 0.5, 0.36)]), 2)

body_txt = json.dumps(coat, indent=2)
out = f"""// ── MyGee artwork: the giraffe coat ──────────────────────────────────────────────
// GENERATED by scripts/g/gen-coat.py from the outlines in g-art.ts. Do not edit by
// hand: change the script and run it again (python3 scripts/g/gen-coat.py).
// Each body part has two shades of patches [a, b]; legs also have hooves. Every
// shape lies inside its part, so poses and the walk move them with the part.
// "...Base" is a part's base colour, trimmed where the body covers it, so the
// patches hide the join and no seam line shows.

// COAT-JSON-START
export const G_COAT = {body_txt} as const;
// COAT-JSON-END
"""
(ROOT / "frontend/src/components/g/g-coat.ts").write_text(out)
print("patches:", len(cells), "bytes:", len(out))
