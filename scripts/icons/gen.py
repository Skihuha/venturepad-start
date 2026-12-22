import re, sys, json
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
FLIP = {"ThumbsDown"}  # no thumbs-down glyph: the thumbs-up turned over
# Run from a folder where the npm package is unpacked:
#   npm pack @flaticon/flaticon-uicons && mkdir x && tar -xzf flaticon-uicons-*.tgz -C x
#   pip install fonttools brotli && python3 path/to/gen.py
import os
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '../../frontend/src/components/icons/glyphs.ts')
OUT_CORE = os.path.join(HERE, '../../frontend/src/components/icons/glyphs-core.ts')
exec(open(os.path.join(HERE, 'map.py')).read())
P = 'x/package/css/'
def codes(css, prefix):
    s = open(P+css).read()
    return {m.group(1): int(m.group(2),16) for m in re.finditer(r'\.'+prefix+r'([a-z0-9-]+):before\{content:"\\([0-9a-f]+)"', s)}
rr = codes('regular/rounded.css','fi-rr-'); br = codes('brands/all.css','fi-brands-')
def font(name):
    import glob; return TTFont(glob.glob(P+name+'-*.woff2')[0])
F = {'rr': font('uicons-regular-rounded'), 'brands': font('uicons-brands')}
def path(fkey, cp, flip=False):
    f = F[fkey]; gs = f.getGlyphSet(); cmap = f.getBestCmap(); g = cmap[cp]
    upm = f['head'].unitsPerEm; asc = f['hhea'].ascent; desc = f['hhea'].descent
    h = asc - desc
    pen = SVGPathPen(gs, lambda v: ('%.1f' % v).rstrip('0').rstrip('.'))
    # font y goes up; SVG y goes down. Fit the em box into a square viewBox.
    adv = gs[g].width
    t = (-1,0,0,1,adv,-desc) if flip else (1,0,0,-1,0,asc)
    gs[g].draw(TransformPen(pen, t))
    return pen.getCommands(), adv, h
HEAD = ['// Generated from Flaticon UIcons (regular rounded; LinkedIn from UIcons brands).',
       '// Icons: "Uicons by Flaticon" — https://www.flaticon.com/uicons (credited in the site footer).',
       '// Regenerate with scripts/icons/gen.py; do not edit by hand.',
       'import { makeIcon } from "./make-icon";', '']
rest, core = [], []
for lucide, ui in sorted(MAP.items()):
    if ui.startswith('brands:'):
        d, w, h = path('brands', br[ui[7:]])
    else:
        d, w, h = path('rr', rr[ui], lucide in FLIP)
    (core if lucide in CORE else rest).append(f'export const {lucide} = /*#__PURE__*/ makeIcon("{lucide}", "{ui}", {w}, {h}, "{d}");')
open(OUT,'w').write('\n'.join(HEAD+rest)+'\n')
open(OUT_CORE,'w').write('\n'.join(['// The icons on the homepage, sign-in, Home and the app shell: they load with the app (CORE in map.py).']+HEAD+core)+'\n')
print(len(MAP), 'icons;', sum(len(l) for l in rest)//1024, 'KB +', sum(len(l) for l in core)//1024, 'KB core')
