"""Deck Rewrite's visual check: did the new words stay inside their boxes?

The founder's deck and the rewritten deck are drawn the same way (LibreOffice → PDF →
PNG). Text boxes are masked out; any pixel that changed *outside* every text box means
the design moved, which for a words-only rewrite means text spilled out of its box (or a
box grew). Changed pixels are attributed to the nearest changed box below or beside them,
and those boxes are reported so their changes can be withdrawn.
"""
from __future__ import annotations

from dataclasses import dataclass

from PIL import Image, ImageChops, ImageDraw

DIFF_LEVEL = 48            # per-pixel change (0-255, greyscale) that counts as changed
MARGIN = 0.012             # mask margin around each box, as a share of slide width (anti-aliasing)
NOISE = 0.0004             # share of the slide that may differ outside boxes without meaning anything
SPILL_DOWN = 0.35          # how far below a box spilled text is looked for (share of slide height)
SPILL_SIDE = 0.04


@dataclass
class BoxRect:
    id: str
    x: float  # all as shares of the slide (0..1)
    y: float
    w: float
    h: float
    changed: bool


def _mask(size: tuple[int, int], boxes: list[BoxRect]) -> Image.Image:
    w, h = size
    m = Image.new("L", size, 0)
    d = ImageDraw.Draw(m)
    pad = MARGIN * w
    for b in boxes:
        d.rectangle([b.x * w - pad, b.y * h - pad, (b.x + b.w) * w + pad, (b.y + b.h) * h + pad], fill=255)
    return m


def _count(img: Image.Image) -> int:
    return img.histogram()[255]


def compare(before: Image.Image, after: Image.Image, boxes: list[BoxRect]) -> dict:
    """{outside: share of the slide changed outside text boxes, overflow: [ids of changed boxes that spilled]}"""
    if after.size != before.size:
        after = after.resize(before.size)
    w, h = before.size
    diff = ImageChops.difference(before.convert("RGB"), after.convert("RGB")).convert("L").point(lambda v: 255 if v > DIFF_LEVEL else 0)
    outside = ImageChops.multiply(diff, ImageChops.invert(_mask(before.size, boxes)))
    total = _count(outside)
    share = total / (w * h)
    overflow: list[str] = []
    if share > NOISE:
        for b in boxes:
            if not b.changed:
                continue
            zone = Image.new("L", before.size, 0)
            ImageDraw.Draw(zone).rectangle([
                (b.x - SPILL_SIDE) * w, b.y * h, (b.x + b.w + SPILL_SIDE) * w, (b.y + b.h + SPILL_DOWN) * h], fill=255)
            if _count(ImageChops.multiply(outside, zone)) > NOISE * w * h * 0.5:
                overflow.append(b.id)
    return {"outside": round(share, 5), "overflow": overflow}
