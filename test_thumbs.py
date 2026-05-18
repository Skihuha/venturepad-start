import fitz, os

pdf_path = r"C:\Users\Admin\Downloads\Thatcher X- A Good Drone Company Profile - Draft 2.pdf"
doc = fitz.open(pdf_path)

thumb_dir = r"C:\Users\Admin\Desktop\test_thumbs"
os.makedirs(thumb_dir, exist_ok=True)

for i, page in enumerate(doc):
    mat = fitz.Matrix(2.0, 2.0)
    pix = page.get_pixmap(matrix=mat, alpha=False)
    path = os.path.join(thumb_dir, f"slide_{i+1}.png")
    pix.save(path)
    size_kb = os.path.getsize(path) // 1024
    print(f"Slide {i+1}: {pix.width}x{pix.height}px  {size_kb}KB  saved to {path}")

doc.close()
print(f"\nAll thumbnails saved to {thumb_dir}")
print("Verify: all sizes should be well under 4096KB")
