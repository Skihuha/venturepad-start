#!/usr/bin/env python3
"""Sample decks for Deck Rewrite's tests (fictional company, made-up numbers).

  pip install python-pptx pillow
  python3 scripts/deck/make-fixtures.py

Writes supabase/tests/deck-fixtures/:
  placeholders.pptx  PowerPoint's default template: placeholders that inherit their size from
                     the layout, bullets at two levels, a bold number inside a sentence,
                     shrink-to-fit, a table, a chart, a group, a picture slide with its words
                     in the picture, a hidden slide, a slide-number field, speaker notes.
  textboxes.pptx     Canva-style: free text boxes only, Montserrat and an unknown font,
                     one box that doesn't wrap, no notes master.
"""
from __future__ import annotations

import copy
import io
from pathlib import Path

from lxml import etree
from PIL import Image, ImageDraw
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE
from pptx.util import Emu, Inches, Pt

OUT = Path(__file__).resolve().parents[2] / "supabase/tests/deck-fixtures"
A = "http://schemas.openxmlformats.org/drawingml/2006/main"


def bullets(tf, items):
    tf.text = items[0][0]
    tf.paragraphs[0].level = items[0][1]
    for text, level in items[1:]:
        p = tf.add_paragraph()
        p.text = text
        p.level = level


def placeholders() -> None:
    prs = Presentation()
    # 1. title slide (geometry inherited from the layout)
    s = prs.slides.add_slide(prs.slide_layouts[0])
    s.shapes.title.text = "Shamba Pay"
    s.placeholders[1].text = "Payments for smallholder farmers"
    s.notes_slide.notes_text_frame.text = "Open with the farmer story."

    # 2. problem: bullets, two levels
    s = prs.slides.add_slide(prs.slide_layouts[1])
    s.shapes.title.text = "Problem"
    bullets(s.placeholders[1].text_frame, [
        ("Farmers wait 60 days to be paid for their crop", 0),
        ("Middlemen take a big cut of the price", 0),
        ("Most have no bank account", 1),
        ("Cash is unsafe and slow", 0),
    ])

    # 3. traction: a bold number inside a sentence, shrink-to-fit
    s = prs.slides.add_slide(prs.slide_layouts[1])
    s.shapes.title.text = "Traction"
    tf = s.placeholders[1].text_frame
    p = tf.paragraphs[0]
    r1 = p.add_run(); r1.text = "We grew "
    r2 = p.add_run(); r2.text = "40%"; r2.font.bold = True
    r3 = p.add_run(); r3.text = " month on month since launch in March"
    p2 = tf.add_paragraph(); p2.text = "2,300 farmers paid through the app"
    body = tf._txBody.find(f"{{{A}}}bodyPr")
    for c in list(body):
        body.remove(c)
    na = etree.SubElement(body, f"{{{A}}}normAutofit"); na.set("fontScale", "85000"); na.set("lnSpcReduction", "10000")

    # 4. business model: a table
    s = prs.slides.add_slide(prs.slide_layouts[5])
    s.shapes.title.text = "Business model"
    t = s.shapes.add_table(3, 3, Inches(0.5), Inches(1.8), Inches(9), Inches(1.5)).table
    for i, row in enumerate([["Metric", "Value", "Note"], ["CAC", "KES 450", "field agents"], ["Payback", "4 months", "per farmer"]]):
        for j, v in enumerate(row):
            t.cell(i, j).text = v

    # 5. market: a chart and a group with a label
    s = prs.slides.add_slide(prs.slide_layouts[5])
    s.shapes.title.text = "Market"
    cd = CategoryChartData(); cd.categories = ["2024", "2025", "2026"]; cd.add_series("Farmers (k)", (1.2, 2.3, 4.0))
    s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(0.5), Inches(1.6), Inches(5), Inches(3.5), cd)
    g = s.shapes.add_group_shape()
    tb = g.shapes.add_textbox(Inches(6), Inches(2), Inches(3), Inches(1))
    tb.text_frame.text = "6 million smallholder farmers in Kenya"
    tb.text_frame.word_wrap = True
    # 6. a picture with the words inside it
    s = prs.slides.add_slide(prs.slide_layouts[6])
    img = Image.new("RGB", (1000, 750), (30, 90, 60)); ImageDraw.Draw(img).text((100, 300), "OUR TEAM", fill=(255, 255, 255))
    buf = io.BytesIO(); img.save(buf, "PNG"); buf.seek(0)
    s.shapes.add_picture(buf, 0, 0, prs.slide_width, prs.slide_height)

    # 7. hidden slide with a slide-number field
    s = prs.slides.add_slide(prs.slide_layouts[1])
    s.shapes.title.text = "Appendix"
    s._element.set("show", "0")
    tf = s.placeholders[1].text_frame
    tf.text = "Detailed numbers"
    p = tf.add_paragraph()
    fld = etree.SubElement(p._p, f"{{{A}}}fld"); fld.set("id", "{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}"); fld.set("type", "slidenum")
    etree.SubElement(fld, f"{{{A}}}t").text = "7"

    prs.save(OUT / "placeholders.pptx")


def textboxes() -> None:
    prs = Presentation()
    prs.slide_width, prs.slide_height = Emu(12192000), Emu(6858000)
    blank = prs.slide_layouts[6]

    def box(slide, x, y, w, h, text, size, font, bold=False, wrap=True):
        tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
        tf = tb.text_frame
        tf.word_wrap = wrap
        lines = text.split("\n")
        for i, line in enumerate(lines):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            r = p.add_run(); r.text = line
            r.font.size = Pt(size); r.font.name = font; r.font.bold = bold
        return tb

    s = prs.slides.add_slide(blank)
    box(s, 0.8, 0.6, 11, 1.2, "Farmers wait two months to get paid", 40, "Montserrat", True)
    box(s, 0.8, 2.2, 5.5, 3, "Buyers pay late\nCash gets lost\nNo records for loans", 20, "Montserrat")
    box(s, 7, 2.2, 5, 1, "60 days", 54, "Century Gothic", True, wrap=False)

    s = prs.slides.add_slide(blank)
    box(s, 0.8, 0.6, 11, 1.2, "How it works", 40, "Montserrat", True)
    box(s, 0.8, 2.2, 3.4, 2, "Buyer pays into Shamba Pay", 18, "Poppins")
    box(s, 4.4, 2.2, 3.4, 2, "Farmer gets M-Pesa the same day", 18, "Poppins")
    box(s, 8.0, 2.2, 3.4, 2, "Both get a record they can use", 18, "Poppins")

    s = prs.slides.add_slide(blank)
    box(s, 0.8, 0.6, 11, 1.2, "The ask", 40, "Montserrat", True)
    box(s, 0.8, 2.2, 11, 2, "Raising USD 500k pre-seed to reach 20,000 farmers", 24, "Montserrat")
    prs.save(OUT / "textboxes.pptx")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    placeholders()
    textboxes()
    for f in sorted(OUT.glob("*.pptx")):
        print(f.name, f.stat().st_size)
