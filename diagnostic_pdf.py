import sys
sys.path.insert(0, r"C:\Users\Admin\Desktop\VprepClaude\backend")

try:
    import fitz
    print(f"PyMuPDF version: {fitz.version}")

    pdf_path = r"C:\Users\Admin\Downloads\Thatcher X- A Good Drone Company Profile - Draft 2.pdf"
    doc = fitz.open(pdf_path)
    print(f"Pages: {len(doc)}")

    # Test first 3 pages
    for page_num in range(min(3, len(doc))):
        page = doc[page_num]
        print(f"\n{'='*60}")
        print(f"PAGE {page_num + 1}  size={page.rect}")

        # Method 1: get_text("text") - basic
        raw = page.get_text("text").strip()
        print(f"\n[Method 1 - plain text] ({len(raw)} chars):")
        print(raw[:500] if raw else "  (EMPTY)")

        # Method 2: get_text("dict") - spans with font sizes
        page_dict = page.get_text("dict")
        blocks = page_dict.get("blocks", [])
        text_spans = []
        image_count = 0
        for block in blocks:
            if block.get("type") == 1:
                image_count += 1
            elif block.get("type") == 0:
                for line in block.get("lines", []):
                    for span in line.get("spans", []):
                        t = span.get("text", "").strip()
                        if t:
                            text_spans.append({
                                "text": t,
                                "size": round(span.get("size", 0), 1),
                                "flags": span.get("flags", 0),
                                "font": span.get("font", ""),
                                "color": span.get("color", 0),
                            })

        print(f"\n[Method 2 - dict spans] {len(text_spans)} spans, {image_count} image blocks:")
        for s in text_spans[:20]:
            print(f"  size={s['size']:5.1f}pt  font={s['font'][:30]:<30}  text={repr(s['text'][:60])}")

        # Method 3: get_text("words") - word-level with bboxes
        words = page.get_text("words")
        print(f"\n[Method 3 - words] {len(words)} words:")
        for w in words[:10]:
            # w = (x0, y0, x1, y1, word, block_no, line_no, word_no)
            print(f"  bbox=({w[0]:.0f},{w[1]:.0f},{w[2]:.0f},{w[3]:.0f})  word={repr(w[4])}")

        # Method 4: get_text("rawdict") - with transform info
        raw_dict = page.get_text("rawdict")
        raw_spans = []
        for block in raw_dict.get("blocks", []):
            if block.get("type") == 0:
                for line in block.get("lines", []):
                    wmode = line.get("wmode", 0)
                    for span in line.get("spans", []):
                        chars = span.get("chars", [])
                        if chars:
                            text = "".join(c.get("c", "") for c in chars).strip()
                            if text:
                                raw_spans.append({
                                    "text": text,
                                    "size": round(span.get("size", 0), 1),
                                    "origin": span.get("origin", (0,0)),
                                })
        print(f"\n[Method 4 - rawdict] {len(raw_spans)} spans:")
        for s in raw_spans[:10]:
            print(f"  size={s['size']:5.1f}pt  origin={s['origin']}  text={repr(s['text'][:60])}")

    doc.close()
    print("\n[DIAGNOSTIC COMPLETE]")

except ImportError as e:
    print(f"PyMuPDF not installed: {e}")
    print("Run: pip install pymupdf")
except Exception as e:
    import traceback
    print(f"Error: {e}")
    traceback.print_exc()
