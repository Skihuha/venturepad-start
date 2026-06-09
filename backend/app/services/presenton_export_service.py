"""
Export Deck Architect builds through Presenton (https://github.com/presenton/presenton).

Presenton runs as a separate service (Docker: ghcr.io/presenton/presenton). Configure:
  PRESENTON_BASE_URL=http://localhost:5000
  PRESENTON_API_KEY=          # optional; required for Presenton Cloud (Bearer sk-presenton-…)
"""

from __future__ import annotations

import json
from typing import Any

import httpx

# Maps VenturePrep export_theme -> Presenton API template + tone (see Presenton docs).
PRESENTON_THEME_PACKS: dict[str, dict[str, Any]] = {
    "presenton_general": {
        "template": "general",
        "tone": "professional",
        "verbosity": "standard",
        "instructions": (
            "Investor-grade pitch deck: bold slide titles, evidence-led bullets, "
            "no fluff. Suitable for VC or accelerator review."
        ),
    },
    "presenton_modern": {
        "template": "modern",
        "tone": "professional",
        "verbosity": "concise",
        "instructions": (
            "Modern SaaS / product pitch layout: tight copy, clear hierarchy, "
            "emphasis on traction and differentiation."
        ),
    },
    "presenton_swift": {
        "template": "swift",
        "tone": "sales_pitch",
        "verbosity": "concise",
        "instructions": (
            "High-energy live pitch: punchy headlines, momentum, clear ask. "
            "Optimize for on-stage or demo-day storytelling."
        ),
    },
}


def _parse_business_type(raw: str) -> tuple[str, str]:
    """DeckBuildSession.business_type may be 'intense:Fintech' or plain 'Fintech'."""
    if not raw:
        return "light", "startup"
    if ":" in raw:
        mode, biz = raw.split(":", 1)
        return mode.strip(), biz.strip() or "startup"
    return "light", raw.strip() or "startup"


def build_pitch_content(business_type: str, investor_type: str) -> str:
    """Main `content` string for Presenton (deck-level brief)."""
    mode, biz = _parse_business_type(business_type or "")
    parts = [
        f"Startup / sector: {biz}.",
        f"Primary audience: {investor_type or 'investors'}.",
        f"Deck mode: {mode}.",
        "Generate a cohesive fundraising narrative; each slide markdown block is authoritative.",
    ]
    return " ".join(parts)


def slides_to_presenton_markdown(slides: list[dict]) -> list[str]:
    """One markdown string per slide (used as slides_markdown[])."""
    ordered = sorted(slides, key=lambda s: int(s.get("slide_number") or 0))
    out: list[str] = []
    for s in ordered:
        title = (s.get("title") or f"Slide {s.get('slide_number', '')}").strip()
        hl = (s.get("headline") or "").strip()
        bullets = s.get("bullets") or []
        lines: list[str] = [f"# {title}"]
        if hl:
            lines.append(f"## {hl}")
        for b in bullets:
            b = str(b).strip()
            if b:
                lines.append(f"- {b}")
        vd = (s.get("visual_direction") or "").strip()
        if vd:
            lines.append("")
            lines.append(f"_Visual direction: {vd}_")
        out.append("\n".join(lines))
    return out


def _download_url(base_url: str, path: str) -> str:
    path = (path or "").strip()
    if path.startswith("http://") or path.startswith("https://"):
        return path
    base = base_url.rstrip("/")
    if path.startswith("/"):
        return f"{base}{path}"
    return f"{base}/{path}"


def _generate_native_pptx(slides: list[dict], export_theme: str) -> bytes:
    import io
    from pptx import Presentation
    from pptx.util import Inches, Pt
    from pptx.dml.color import RGBColor

    prs = Presentation()
    prs.slide_width = Inches(13.33)
    prs.slide_height = Inches(7.5)

    title_layout = prs.slide_layouts[0]
    content_layout = prs.slide_layouts[1]

    palettes = {
        "presenton_general": {
            "bg": RGBColor(244, 244, 240),
            "title": RGBColor(10, 10, 10),
            "body": RGBColor(51, 51, 51),
        },
        "presenton_modern": {
            "bg": RGBColor(15, 23, 42),
            "title": RGBColor(226, 232, 240),
            "body": RGBColor(148, 163, 184),
        },
        "presenton_swift": {
            "bg": RGBColor(255, 255, 255),
            "title": RGBColor(17, 17, 17),
            "body": RGBColor(64, 64, 64),
        },
    }
    pal = palettes.get(export_theme) or palettes["presenton_general"]

    for slide_data in slides:
        is_first = slide_data.get("slide_number", 2) == 1
        slide = prs.slides.add_slide(title_layout if is_first else content_layout)

        try:
            slide.background.fill.solid()
            slide.background.fill.fore_color.rgb = pal["bg"]
        except Exception:
            pass

        if slide.shapes.title:
            slide.shapes.title.text = slide_data.get("title", "")
            try:
                tf0 = slide.shapes.title.text_frame
                tf0.paragraphs[0].font.color.rgb = pal["title"]
                tf0.paragraphs[0].font.size = Pt(32)
            except Exception:
                pass

        body_lines = []
        headline = slide_data.get("headline", "")
        if headline:
            body_lines.append(headline)
        bullets = slide_data.get("bullets", [])
        if bullets:
            body_lines.extend(bullets)
        elif slide_data.get("content_draft"):
            body_lines.append(slide_data["content_draft"])

        try:
            tf = slide.placeholders[1].text_frame
            tf.clear()
            for i, line in enumerate(body_lines):
                if i == 0:
                    tf.paragraphs[0].text = line
                    try:
                        tf.paragraphs[0].font.color.rgb = pal["body"]
                        tf.paragraphs[0].font.size = Pt(18 if i == 0 else 14)
                    except Exception:
                        pass
                else:
                    p = tf.add_paragraph()
                    p.text = line
                    p.level = 1 if bullets and i > 0 else 0
                    try:
                        p.font.color.rgb = pal["body"]
                        p.font.size = Pt(14)
                    except Exception:
                        pass
        except Exception:
            pass

    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


async def export_deck_with_presenton(
    base_url: str,
    api_key: str | None,
    export_theme: str,
    slides: list[dict],
    business_type: str,
    investor_type: str,
    timeout_generate: float = 300.0,
    timeout_download: float = 120.0,
) -> tuple[bytes | None, str | None]:
    """
    Call Presenton generate API and download PPTX bytes.
    If Presenton is unconfigured or fails, fall back to native python-pptx generation.

    Returns (pptx_bytes, error_message). On success error_message is None.
    """
    base = (base_url or "").strip().rstrip("/")
    if not base:
        print("[DECK] Presenton base URL not set. Falling back to native pptx generation.", flush=True)
        try:
            pptx_bytes = _generate_native_pptx(slides, export_theme)
            return pptx_bytes, None
        except Exception as e:
            return None, f"Presenton base URL not configured, and native pptx fallback failed: {e}"

    pack = PRESENTON_THEME_PACKS.get(export_theme)
    if not pack:
        print(f"[DECK] Unknown Presenton theme pack: {export_theme}. Falling back to native pptx.", flush=True)
        try:
            pptx_bytes = _generate_native_pptx(slides, export_theme)
            return pptx_bytes, None
        except Exception as e:
            return None, f"Unknown Presenton theme {export_theme}, and native pptx fallback failed: {e}"

    slides_md = slides_to_presenton_markdown(slides)
    if not slides_md:
        return None, "No slides to export"

    content = build_pitch_content(business_type, investor_type)
    url = f"{base}/api/v1/ppt/presentation/generate"
    body: dict[str, Any] = {
        "content": content,
        "slides_markdown": slides_md,
        "instructions": pack["instructions"],
        "tone": pack["tone"],
        "verbosity": pack["verbosity"],
        "n_slides": len(slides_md),
        "language": "English",
        "template": pack["template"],
        "include_table_of_contents": False,
        "include_title_slide": False,
        "export_as": "pptx",
    }

    headers: dict[str, str] = {"Content-Type": "application/json"}
    key = (api_key or "").strip()
    if key:
        headers["Authorization"] = f"Bearer {key}"

    try:
        async with httpx.AsyncClient(timeout=timeout_generate) as client:
            resp = await client.post(url, json=body, headers=headers)
            if resp.status_code >= 400:
                try:
                    detail = resp.json()
                except Exception:
                    detail = resp.text[:500]
                print(f"[DECK] Presenton generate failed (HTTP {resp.status_code}): {detail}. Falling back to native pptx.", flush=True)
                try:
                    pptx_bytes = _generate_native_pptx(slides, export_theme)
                    return pptx_bytes, None
                except Exception as fallback_err:
                    return None, f"Presenton generate failed (HTTP {resp.status_code}) and native fallback failed: {fallback_err}"

            try:
                data = resp.json()
            except json.JSONDecodeError:
                print("[DECK] Presenton returned non-JSON response. Falling back to native pptx.", flush=True)
                try:
                    pptx_bytes = _generate_native_pptx(slides, export_theme)
                    return pptx_bytes, None
                except Exception as fallback_err:
                    return None, f"Presenton non-JSON response and native fallback failed: {fallback_err}"

            path = data.get("path")
            if not path:
                print(f"[DECK] Presenton response missing path: {data!r}. Falling back to native pptx.", flush=True)
                try:
                    pptx_bytes = _generate_native_pptx(slides, export_theme)
                    return pptx_bytes, None
                except Exception as fallback_err:
                    return None, f"Presenton missing path and native fallback failed: {fallback_err}"

            dl = _download_url(base, path)
            async with httpx.AsyncClient(timeout=timeout_download) as dl_client:
                dl_resp = await dl_client.get(dl, headers=headers if key else {})
                if dl_resp.status_code >= 400:
                    print(f"[DECK] Presenton download HTTP {dl_resp.status_code} from {dl!r}. Falling back to native pptx.", flush=True)
                    try:
                        pptx_bytes = _generate_native_pptx(slides, export_theme)
                        return pptx_bytes, None
                    except Exception as fallback_err:
                        return None, f"Presenton download failed and native fallback failed: {fallback_err}"
                return dl_resp.content, None
    except httpx.TimeoutException:
        print("[DECK] Presenton request timed out. Falling back to native pptx.", flush=True)
        try:
            pptx_bytes = _generate_native_pptx(slides, export_theme)
            return pptx_bytes, None
        except Exception as fallback_err:
            return None, f"Presenton timeout and native fallback failed: {fallback_err}"
    except Exception as exc:
        print(f"[DECK] Presenton error: {type(exc).__name__}: {exc!s}. Falling back to native pptx.", flush=True)
        try:
            pptx_bytes = _generate_native_pptx(slides, export_theme)
            return pptx_bytes, None
        except Exception as fallback_err:
            return None, f"Presenton error and native fallback failed: {fallback_err}"
