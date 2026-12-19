#!/usr/bin/env python3
"""Character widths for Deck Rewrite's text-fit check.

Writes supabase/functions/_shared/font-metrics.ts: for each font family a deck commonly
uses, the advance width of every character we measure (in 1/1000 em), regular and bold.
Office fonts are measured through their metric-compatible open twins (Calibri = Carlito,
Cambria = Caladea, Arial/Helvetica = Liberation Sans, Times New Roman = Liberation Serif),
which have the same widths by design. Google fonts come from Fontsource's npm packages.

  pip install fonttools brotli
  npm i @fontsource/montserrat ...   (into some folder; pass it as FONTSOURCE)
  python3 scripts/deck/gen-font-metrics.py /path/to/node_modules/@fontsource
"""
from __future__ import annotations

import sys
from pathlib import Path

from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "supabase/functions/_shared/font-metrics.ts"

CHARS = [*range(32, 127), *range(160, 256),
         0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x20AC, 0x20A6, 0x2192, 0x2191, 0x2193, 0x2248, 0x2264, 0x2265]

SYSTEM = {
    # family key: (regular, bold)
    "carlito": ("/usr/share/fonts/truetype/crosextra/Carlito-Regular.ttf", "/usr/share/fonts/truetype/crosextra/Carlito-Bold.ttf"),
    "caladea": ("/usr/share/fonts/truetype/crosextra/Caladea-Regular.ttf", "/usr/share/fonts/truetype/crosextra/Caladea-Bold.ttf"),
    "liberation sans": ("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"),
    "liberation serif": ("/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf", "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"),
    "dejavu sans": ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    "dejavu serif": ("/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"),
    "inter": ("/usr/share/fonts/opentype/inter/Inter-Regular.otf", "/usr/share/fonts/opentype/inter/Inter-Bold.otf"),
}
FONTSOURCE = ["montserrat", "poppins", "open-sans", "roboto", "lato", "raleway", "nunito", "playfair-display", "dm-sans",
              "work-sans", "source-sans-3", "oswald", "merriweather", "plus-jakarta-sans", "manrope", "noto-sans",
              "league-spartan", "rubik"]


def widths(path: str) -> list[int]:
    f = TTFont(path)
    upm = f["head"].unitsPerEm
    cmap = f.getBestCmap()
    hmtx = f["hmtx"]
    space = hmtx[cmap[32]][0] if 32 in cmap else upm // 4
    known = [hmtx[cmap[c]][0] for c in CHARS if c in cmap]
    avg = sum(known) / max(len(known), 1)
    out = []
    for c in CHARS:
        adv = hmtx[cmap[c]][0] if c in cmap else (space if c == 160 else avg)
        out.append(round(adv * 1000 / upm))
    return out


def main() -> None:
    fs = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    table: dict[str, tuple[list[int], list[int]]] = {}
    for key, (reg, bold) in SYSTEM.items():
        table[key] = (widths(reg), widths(bold))
    if fs:
        for name in FONTSOURCE:
            files = fs / name / "files"
            reg, bold = files / f"{name}-latin-400-normal.woff2", files / f"{name}-latin-700-normal.woff2"
            if not reg.exists():
                print("missing", name, file=sys.stderr)
                continue
            table[name.replace("-", " ")] = (widths(str(reg)), widths(str(bold if bold.exists() else reg)))
    lines = [
        "// ── Font widths for Deck Rewrite (generated: scripts/deck/gen-font-metrics.py) ──",
        "// Advance width of each character in FONT_CHARS, in 1/1000 em, regular then bold.",
        "// Do not edit by hand.",
        "export const FONT_CHARS: string = String.fromCodePoint(" + ", ".join(str(c) for c in CHARS) + ");",
        "export const FONT_WIDTHS: Record<string, [string, string]> = {",
    ]
    for key, (reg, bold) in sorted(table.items()):
        lines.append(f'  "{key}": ["{",".join(map(str, reg))}", "{",".join(map(str, bold))}"],')
    lines.append("};")
    OUT.write_text("\n".join(lines) + "\n")
    print(f"wrote {OUT} ({len(table)} families)")


if __name__ == "__main__":
    main()
