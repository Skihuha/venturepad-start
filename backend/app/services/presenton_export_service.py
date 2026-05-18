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

    Returns (pptx_bytes, error_message). On success error_message is None.
    """
    base = (base_url or "").strip().rstrip("/")
    if not base:
        return None, "PRESENTON_BASE_URL is not set"

    pack = PRESENTON_THEME_PACKS.get(export_theme)
    if not pack:
        return None, f"Unknown Presenton theme pack: {export_theme}"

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
                return None, f"Presenton generate HTTP {resp.status_code}: {detail}"

            try:
                data = resp.json()
            except json.JSONDecodeError:
                return None, "Presenton returned non-JSON response"

            path = data.get("path")
            if not path:
                return None, f"Presenton response missing path: {data!r}"

            dl = _download_url(base, path)
            async with httpx.AsyncClient(timeout=timeout_download) as dl_client:
                dl_resp = await dl_client.get(dl, headers=headers if key else {})
                if dl_resp.status_code >= 400:
                    return (
                        None,
                        f"Presenton download HTTP {dl_resp.status_code} from {dl!r}: {dl_resp.text[:300]}",
                    )
                return dl_resp.content, None
    except httpx.TimeoutException:
        return None, "Presenton request timed out (is the server running?)"
    except Exception as exc:
        return None, f"Presenton error: {type(exc).__name__}: {exc!s}"[:500]
