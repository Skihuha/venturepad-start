"""python3 -m pytest services/render/test_deck_compare.py  (or: python3 services/render/test_deck_compare.py)"""
from PIL import Image, ImageDraw

from deck_compare import BoxRect, compare

W, H = 1200, 675


def slide(lines: int, bar: bool = True) -> Image.Image:
    im = Image.new("RGB", (W, H), "white")
    d = ImageDraw.Draw(im)
    if bar:
        d.rectangle([0, 600, W, H], fill=(30, 90, 60))           # the design: a footer bar
    for i in range(lines):                                        # "text": dark lines inside / below the box
        d.rectangle([120, 200 + i * 40, 560, 220 + i * 40], fill=(20, 20, 20))
    return im


BOX = BoxRect("s1:3", 100 / W, 180 / H, 480 / W, 140 / H, True)   # 3 lines fit (200..320)


def test_same_words_count_nothing():
    assert compare(slide(3), slide(3), [BOX]) == {"outside": 0.0, "overflow": []}


def test_new_words_inside_the_box_are_fine():
    assert compare(slide(3), slide(2), [BOX])["overflow"] == []


def test_words_spilling_below_the_box_are_caught():
    r = compare(slide(3), slide(7), [BOX])
    assert r["overflow"] == ["s1:3"] and r["outside"] > 0


def test_a_design_change_is_reported_but_not_blamed_on_far_boxes():
    far = BoxRect("s1:9", 900 / W, 20 / H, 200 / W, 60 / H, True)
    r = compare(slide(3), slide(3, bar=False), [BOX, far])
    assert r["outside"] > 0.05 and r["overflow"] == []


def test_unchanged_boxes_are_never_blamed():
    still = BoxRect("s1:3", BOX.x, BOX.y, BOX.w, BOX.h, False)
    assert compare(slide(3), slide(7), [still])["overflow"] == []


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok ", name)
