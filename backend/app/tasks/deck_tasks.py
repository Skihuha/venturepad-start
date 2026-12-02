"""
Deck Studio Tasks
- async_analyse_deck:
    Phase 1 - extract PDF slides (text + layout + thumbnails)
    Phase 2 - call Claude ONCE PER SLIDE via deck_reviewer.txt prompt
    Phase 3 - call Claude for a final full-deck summary
    Phase 4 - save final results; set upload.status = "completed"

- async_export_deck: accepted slides -> PPTX file

Both tasks run as Celery tasks OR directly via a background thread.
The DB is updated after every slide so the poll endpoint can stream real progress.

NOTE: All print() calls in this file use ASCII-only characters intentionally.
On Windows the default stdout encoding is cp1252, which cannot encode Unicode
box-drawing or arrow characters. A UnicodeEncodeError in a background task
crashes silently -- the status never updates and the frontend polls forever.
"""

import asyncio
import json
import os
import threading
import traceback
import uuid
from celery import shared_task
from sqlalchemy import desc
from sqlalchemy.future import select
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.pool import NullPool
from sqlalchemy.orm.attributes import flag_modified
from anthropic import AsyncAnthropic

from app.database import AsyncSessionLocal
from app.models.decks import DeckUpload, DeckAnalysis, DeckBuildSession
from app.services.llm_service import llm_service   # kept for non-bg-thread callers
from app.services.error_log_service import log_founder_error
from app.utils.prompt_loader import load_prompt


def _create_bg_session_factory():
    """
    Create a fresh NullPool async session factory for background thread use.

    WHY THIS IS REQUIRED:
    The main app engine uses AsyncAdaptedQueuePool. When the pool is first used
    inside uvicorn's event loop, its internal asyncio.Queue becomes bound to that
    loop. Background threads run asyncio.run() which creates a NEW event loop.
    Attempting to use the main pool from that new loop raises:
        RuntimeError: Task <Task ...> attached to a different loop
    The background task dies silently -- no logs, status stays "processing" forever.

    NullPool creates a fresh asyncpg connection per session with zero shared asyncio
    state, so it works correctly in any event loop regardless of the main app's pool.

    IMPORTANT: Must include prepared_statement_name_func to avoid PgBouncer/Supabase
    prepared statement conflicts — same fix as the main engine in database.py.
    """
    import uuid as _uuid
    from app.config import settings

    def _stmt_name():
        return f"__asyncpg_{_uuid.uuid4().hex}__"

    bg_engine = create_async_engine(
        settings.DATABASE_URL,
        poolclass=NullPool,
        connect_args={
            "timeout": 30,
            "statement_cache_size": 0,
            "prepared_statement_cache_size": 0,
            "prepared_statement_name_func": _stmt_name,
        },
    )
    return async_sessionmaker(bg_engine, class_=AsyncSession, expire_on_commit=False)


async def _merge_build_session_meta(
    db_factory, session_uuid: uuid.UUID, patch: dict
) -> None:
    async with db_factory() as db:
        sess = (
            await db.execute(
                select(DeckBuildSession).where(DeckBuildSession.id == session_uuid)
            )
        ).scalars().first()
        if not sess:
            return
        base = dict(sess.meta or {})
        base.update(patch)
        sess.meta = base
        flag_modified(sess, "meta")
        await db.commit()


def spawn_isolated_async(coro_maker, thread_name: str) -> None:
    """Run async deck work in a fresh event loop (unified pattern for Doctor + Architect + export).

    On Windows, Python 3.8+ defaults to ProactorEventLoop which asyncpg does NOT support.
    We explicitly switch to SelectorEventLoop in the background thread so asyncpg connections
    work correctly. On Linux/macOS this is a no-op (SelectorEventLoop is already default).
    """

    def runner() -> None:
        import sys
        try:
            # asyncpg requires SelectorEventLoop; ProactorEventLoop (Windows default) is unsupported
            if sys.platform == "win32":
                asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
            asyncio.run(coro_maker())
        except Exception as exc:
            print(f"[DECK_BG] Thread {thread_name} error: {exc}", flush=True)
            traceback.print_exc()

    threading.Thread(target=runner, daemon=True, name=thread_name).start()


# ---------------------------------------------------------------------------
# JSON templates injected into the deck_reviewer.txt prompt
# ---------------------------------------------------------------------------

# Used for each individual slide call
PER_SLIDE_TEMPLATE = """{
  "slide_number": 1,
  "slide_title": "Exact title from the slide",
  "verdict": "pass",
  "reaction": "First-person investor reaction to this slide (1-2 sentences). Brutally honest - say what you actually think.",
  "fixes": [
    {"id": "fix-1", "description": "Specific concrete concern this slide must address", "resolved": false}
  ],
  "suggested_rewrite": "The investor's actual draft of what this slide should say - a real headline and real bullet points with specifics. Empty string ONLY if the slide fully passes.",
  "brutal_check": {
    "what_you_think_you_said": "The polished version you think you are presenting vs what the investor actually hears. Name the gap clearly.",
    "broken_reasoning": "The specific part of the logic that a smart investor will immediately challenge. Show the assumption, why it breaks, and what happens when it collapses.",
    "what_youre_avoiding": "The uncomfortable truth, risk, or hard question this slide is dancing around. What is the price of avoiding it?",
    "expert_version": "What a top-tier founder who has done this before would put on this slide instead. Concrete, specific, investor-grade."
  }
}

verdict options: "pass" | "concern" | "fail"
Return ONLY valid JSON for this one slide. No extra commentary."""


# Used for the final deck-level summary call after all slides are done
FINAL_SUMMARY_TEMPLATE = """{
  "overall_score": 72.0,
  "investor_verdict": "Final 2-3 sentence verdict on whether this deck is fundable and why",
  "key_strengths": ["Strength 1", "Strength 2"],
  "critical_gaps": ["Critical gap 1", "Critical gap 2"],
  "fundability": "concern",
  "recommendation": "The single most important thing the founder must fix before pitching",
  "deck_spine": {
    "spine_score": 68,
    "narrative_verdict": "One paragraph: does the deck tell one coherent funding story across slides?",
    "story_order_issues": ["Any slide order or flow problems", "Missing bridge between sections"],
    "repetition_and_clarity": "Where the deck repeats itself or dilutes the core claim",
    "ask_slide_alignment": "Does the ask/financial story match what earlier slides proved?"
  }
}

fundability: "pass" | "concern" | "fail"
Return ONLY valid JSON."""


# ---------------------------------------------------------------------------
# PDF extraction - rich layout map + thumbnails (PyMuPDF optional)
# ---------------------------------------------------------------------------

def _extract_pdf_slides(file_path: str) -> tuple[str, int, list[dict]]:
    """
    Extract text, layout hierarchy, and render thumbnails from a PDF.

    Returns (combined_layout_text, page_count, slides_list).
    slides_list entries contain:
      slide_number, extracted_text, layout_description, thumbnail_path
    """
    try:
        import fitz

        doc = fitz.open(file_path)
        page_count = len(doc)

        upload_base = os.path.splitext(file_path)[0]
        thumb_dir = f"{upload_base}_thumbs"
        os.makedirs(thumb_dir, exist_ok=True)

        combined_parts: list[str] = []
        slides_list: list[dict] = []

        for i, page in enumerate(doc):
            slide_num = i + 1
            plain_text = ""
            layout_parts: list[str] = []

            try:
                page_dict = page.get_text("dict")
                blocks = page_dict.get("blocks", [])
                image_count = 0
                text_spans: list[dict] = []

                for block in blocks:
                    btype = block.get("type", -1)
                    if btype == 1:
                        image_count += 1
                    elif btype == 0:
                        for line in block.get("lines", []):
                            for span in line.get("spans", []):
                                text = span.get("text", "").strip()
                                if text:
                                    size = round(span.get("size", 12))
                                    text_spans.append({"text": text, "size": size})

                if image_count:
                    layout_parts.append(
                        f"[{image_count} visual element(s) detected - chart/image/diagram]"
                    )

                if text_spans:
                    # Preserving reading order instead of scrambling by font size descending
                    for span in text_spans:
                        size = span["size"]
                        text = span["text"]
                        if size >= 32:
                            role = "TITLE"
                        elif size >= 24:
                            role = "HEADLINE"
                        elif size >= 18:
                            role = "SUBHEADING"
                        elif size >= 12:
                            role = "BODY"
                        else:
                            role = "CAPTION"
                        layout_parts.append(f"  {role} ({size}pt): {text}")
                    plain_text = "\n".join(s["text"] for s in text_spans)
                else:
                    layout_parts.append("  [No text - likely image/graphic-only slide]")
                    plain_text = "[Visual slide - no extractable text]"

            except Exception as span_err:
                print(f"[DECK] Rich extract failed slide {slide_num}: {span_err}", flush=True)
                raw = page.get_text("text").strip()
                plain_text = raw if raw else "[Visual slide - no extractable text]"
                layout_parts.append(plain_text)

            layout_description = "\n".join(layout_parts)
            combined_parts.append(f"=== SLIDE {slide_num} ===\n{layout_description}")

            thumbnail_path = None
            try:
                mat = fitz.Matrix(2.0, 2.0)
                pix = page.get_pixmap(matrix=mat, alpha=False)
                thumb_path = os.path.join(thumb_dir, f"slide_{slide_num}.png")
                pix.save(thumb_path)
                thumbnail_path = thumb_path
            except Exception as thumb_err:
                print(f"[DECK] Thumbnail failed slide {slide_num}: {thumb_err}", flush=True)

            slides_list.append({
                "slide_number": slide_num,
                "extracted_text": plain_text,
                "layout_description": layout_description,
                "thumbnail_path": thumbnail_path,
            })

        doc.close()
        combined = "\n\n".join(combined_parts) if combined_parts else "No text found in PDF."
        return combined, page_count, slides_list

    except ImportError:
        basename = os.path.basename(file_path)
        combined = (
            f"PDF: {basename}\n"
            "PyMuPDF not installed - run: pip install pymupdf\n"
            "Common slides: Hook, Problem, Solution, Market Size, Business Model, "
            "Traction, Competition, Team, Financials, The Ask."
        )
        return combined, 10, []
    except Exception as exc:
        print(f"[DECK] PDF extraction error: {exc}", flush=True)
        traceback.print_exc()
        return f"Could not extract text from PDF: {exc}", 0, []


def _extract_pdf_text(file_path: str) -> tuple[str, int]:
    text, count, _ = _extract_pdf_slides(file_path)
    return text, count


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _safe_float(val, default: float = 60.0) -> float:
    try:
        return float(val) if val is not None else default
    except (TypeError, ValueError):
        return default


def _safe_int(val, default: int = 1) -> int:
    try:
        return int(val) if val is not None else default
    except (TypeError, ValueError):
        return default


def _parse_json_response(text: str) -> dict | None:
    """Extract the first JSON object from a Claude response string."""
    try:
        clean = text.strip()
        if "```json" in clean:
            clean = clean.split("```json")[1].split("```")[0].strip()
        elif "```" in clean:
            clean = clean.split("```")[1].split("```")[0].strip()
        start = clean.find("{")
        end = clean.rfind("}") + 1
        if start != -1 and end > start:
            return json.loads(clean[start:end])
    except Exception:
        pass
    return None


def _strip_vision_content(messages: list[dict]) -> list[dict]:
    """Strip image blocks from multimodal messages for providers that don't support vision."""
    out = []
    for msg in messages:
        content = msg.get("content", "")
        if isinstance(content, list):
            text_parts = [
                p.get("text", "") for p in content
                if isinstance(p, dict) and p.get("type") == "text"
            ]
            content = "\n".join(text_parts)
        out.append({**msg, "content": content})
    return out


# Providers that just failed with a billing/quota error are skipped for a few
# minutes. Process-local (a plain dict) because these calls run on background
# threads with their own event loops, where the shared async cache can't be used.
# Without this, every slide of every deck paid ~3 s for guaranteed failures
# (Claude Sonnet, Claude Haiku, DeepSeek) before reaching a working provider.
_DEAD_PROVIDERS: dict[str, float] = {}
_DEAD_TTL_SECONDS = 300
_BILLING_MARKERS = ("credit balance", "insufficient balance", "insufficient_quota", "payment required",
                    "exceeded your current quota", "no credits remaining")


def _provider_dead(name: str) -> bool:
    import time as _t
    until = _DEAD_PROVIDERS.get(name, 0.0)
    return until > _t.monotonic()


def _note_provider_error(name: str, err: Exception) -> None:
    import time as _t
    text = f"{type(err).__name__} {err}".lower()
    if any(m in text for m in _BILLING_MARKERS) or " 402" in text:
        if not _provider_dead(name):
            print(f"[DECK] {name} out of credit — skipping it for {_DEAD_TTL_SECONDS // 60} min", flush=True)
        _DEAD_PROVIDERS[name] = _t.monotonic() + _DEAD_TTL_SECONDS


async def _call_claude(messages: list[dict], system_prompt: str) -> str:
    """
    Call LLM with full fallback chain for deck analysis.

    Fallback order: claude-sonnet-4-5 -> claude-haiku-4-5 -> DeepSeek -> Groq

    CRITICAL: Creates a FRESH client on every call — never reuse the shared
    llm_service clients from a background thread (different event loop).
    """
    from app.config import settings
    from openai import AsyncOpenAI

    # ── 1. Claude Sonnet (best quality for deck review JSON) ──────────────────
    anthropic_key = settings.ANTHROPIC_API_KEY or ""
    if anthropic_key and anthropic_key != "placeholder" and not _provider_dead("anthropic"):
        for model_name in ["claude-sonnet-4-5", "claude-haiku-4-5"]:
            if _provider_dead("anthropic"):
                break
            try:
                client = AsyncAnthropic(api_key=anthropic_key, timeout=90.0)
                response = await client.messages.create(
                    model=model_name,
                    max_tokens=4096,
                    temperature=0.3,
                    system=system_prompt,
                    messages=messages,
                )
                await client.close()
                resp = response.content[0].text
                if resp and not resp.startswith("Mock"):
                    print(f"[DECK] {model_name} succeeded", flush=True)
                    return resp
                print(f"[DECK] {model_name} returned empty, trying next", flush=True)
            except Exception as e:
                print(f"[DECK] {model_name} failed: {type(e).__name__}: {e}", flush=True)
                _note_provider_error("anthropic", e)

    # Strip vision (image) content for text-only providers
    text_messages = _strip_vision_content(messages)

    # ── 2. DeepSeek fallback ──────────────────────────────────────────────────
    deepseek_key = getattr(settings, "DEEPSEEK_API_KEY", "") or ""
    if deepseek_key and deepseek_key != "placeholder" and not _provider_dead("deepseek"):
        try:
            ds_client = AsyncOpenAI(
                api_key=deepseek_key,
                base_url="https://api.deepseek.com",
            )
            api_messages = [{"role": "system", "content": system_prompt}] + text_messages
            response = await ds_client.chat.completions.create(
                model="deepseek-chat",
                messages=api_messages,
                temperature=0.3,
                max_tokens=4096,
            )
            await ds_client.close()
            resp = response.choices[0].message.content or ""
            if resp:
                print(f"[DECK] DeepSeek fallback succeeded", flush=True)
                return resp
        except Exception as e:
            print(f"[DECK] DeepSeek fallback failed: {type(e).__name__}: {e}", flush=True)
            _note_provider_error("deepseek", e)

    # ── 3. Groq fallback ──────────────────────────────────────────────────────
    groq_key = getattr(settings, "GROQ_API_KEY", "") or ""
    if groq_key and groq_key != "placeholder":
        try:
            groq_client = AsyncOpenAI(
                api_key=groq_key,
                base_url="https://api.groq.com/openai/v1",
            )
            api_messages = [{"role": "system", "content": system_prompt}] + text_messages
            response = await groq_client.chat.completions.create(
                model="openai/gpt-oss-120b",
                messages=api_messages,
                temperature=0.3,
                max_tokens=4096,
                timeout=60.0,
            )
            await groq_client.close()
            resp = response.choices[0].message.content or ""
            if resp:
                print(f"[DECK] Groq fallback succeeded", flush=True)
                return resp
        except Exception as e:
            print(f"[DECK] Groq fallback failed: {type(e).__name__}: {e}", flush=True)

    return ""


# ---------------------------------------------------------------------------
# Per-slide analysis
# ---------------------------------------------------------------------------

async def _analyse_single_slide(
    slide_info: dict,
    total_slides: int,
    filename: str,
    upload_id: str,
    system_prompt: str,
) -> dict:
    """
    Call Claude once for a single slide using the deck_reviewer.txt prompt.
    Sends the rendered PNG thumbnail to Claude's vision API when available -
    this works for any PDF regardless of how text is stored internally
    (Canva exports, InDesign, scanned docs, etc.).
    Falls back to text-only extraction if no thumbnail exists.
    Returns the normalised slide analysis dict.
    """
    import base64 as _b64
    import mimetypes

    slide_num = slide_info["slide_number"]
    layout_desc = slide_info.get("layout_description") or slide_info.get("extracted_text", "")
    thumbnail_path = slide_info.get("thumbnail_path")

    # Self-heal: local disk is ephemeral — if this call is running after a
    # restart (or in a different process than the one that rendered the
    # thumbnail), pull it back from durable storage first.
    if thumbnail_path and not os.path.exists(thumbnail_path):
        from app.services import storage_service
        await storage_service.ensure_local_copy(thumbnail_path, f"deck-thumbs/{upload_id}/slide_{slide_num}.png")

    # -- Build message - vision preferred, text-only fallback -----------------
    vision_used = False
    user_message: dict

    if thumbnail_path and os.path.exists(thumbnail_path):
        try:
            img_size_bytes = os.path.getsize(thumbnail_path)
            img_size_kb = img_size_bytes // 1024

            if img_size_bytes <= 4 * 1024 * 1024:  # 4 MB per-image safety cap
                with open(thumbnail_path, "rb") as fh:
                    img_b64 = _b64.b64encode(fh.read()).decode("utf-8")

                # Detect media type from extension
                media_type, _ = mimetypes.guess_type(thumbnail_path)
                media_type = media_type or "image/png"

                # Include PDF-extracted text only as supplementary context
                # (it may be incomplete or empty for design-heavy PDFs)
                text_supplement = ""
                _skip = {
                    "[Visual slide - no extractable text]",
                    "[No text - likely image/graphic-only slide]",
                }
                if layout_desc and layout_desc.strip() and layout_desc not in _skip:
                    text_supplement = (
                        f"\n\nFor reference, text extracted from the PDF source "
                        f"(may be incomplete for design-heavy decks):\n{layout_desc}"
                    )

                user_message = {
                    "role": "user",
                    "content": [
                        {
                            "type": "image",
                            "source": {
                                "type": "base64",
                                "media_type": media_type,
                                "data": img_b64,
                            },
                        },
                        {
                            "type": "text",
                            "text": (
                                f"Slide {slide_num} of {total_slides} - deck: '{filename}'.\n"
                                "The image above is the actual rendered slide. "
                                "Read all visible text and assess the full visual layout."
                                + text_supplement
                                + "\n\nReturn ONLY valid JSON."
                            ),
                        },
                    ],
                }
                vision_used = True
                print(
                    f"[DECK] -> Claude vision slide {slide_num}/{total_slides} "
                    f"({img_size_kb} KB image)",
                    flush=True,
                )
            else:
                print(
                    f"[DECK] Thumbnail {img_size_kb}KB exceeds 4MB cap - "
                    f"using text for slide {slide_num}",
                    flush=True,
                )

        except Exception as img_err:
            print(
                f"[DECK] Vision prep failed slide {slide_num}: {img_err} - "
                "falling back to text extraction",
                flush=True,
            )

    if not vision_used:
        user_message = {
            "role": "user",
            "content": (
                f"Reviewing Slide {slide_num} of {total_slides} from '{filename}'.\n\n"
                f"SLIDE CONTENT:\n{layout_desc}\n\n"
                "Analyse this single slide. Return ONLY valid JSON."
            ),
        }
        print(f"[DECK] -> Claude text   slide {slide_num}/{total_slides}", flush=True)

    raw = await _call_claude([user_message], system_prompt)

    result = _parse_json_response(raw) or {}

    if not result:
        # Claude unavailable (no API credits, network error, etc.).
        # Surface the extracted text so the founder can still read their slides.
        extracted = slide_info.get("extracted_text", "").strip()
        layout = slide_info.get("layout_description", "").strip()
        _skip = {
            "[Visual slide - no extractable text]",
            "[No text - likely image/graphic-only slide]",
        }
        has_text = bool(extracted and extracted not in _skip)
        print(f"[DECK] Slide {slide_num} - AI unavailable, using text fallback (has_text={has_text})", flush=True)

        if has_text:
            reaction = (
                "AI analysis requires Anthropic API credits (console.anthropic.com). "
                "Extracted slide text shown below for manual review."
            )
        else:
            reaction = (
                "AI analysis requires Anthropic API credits (console.anthropic.com). "
                "This is an image-only slide with no extractable text - "
                "view the thumbnail to review content."
            )

        result = {
            "slide_number": slide_num,
            "slide_title": (
                layout.split("\n")[0].replace("TITLE:", "").strip()
                if layout else f"Slide {slide_num}"
            ),
            "verdict": "concern",
            "reaction": reaction,
            "fixes": [
                {
                    "id": f"fix-{slide_num}-1",
                    "description": "Add Anthropic API credits at console.anthropic.com to enable full AI review",
                    "resolved": False,
                }
            ],
            "suggested_rewrite": "",
            "extracted_text": extracted,
            "layout_description": layout,
        }

    # Normalise fields
    result["slide_number"] = slide_num
    result.setdefault("slide_title", f"Slide {slide_num}")
    verdict = str(result.get("verdict", "concern")).strip().lower()
    result["verdict"] = verdict if verdict in ("pass", "concern", "fail") else "concern"
    result.setdefault("reaction", "")
    result.setdefault("fixes", [])
    result.setdefault("suggested_rewrite", "")

    for j, fix in enumerate(result["fixes"]):
        fix.setdefault("id", f"fix-{slide_num}-{j + 1}")
        fix.setdefault("description", "")
        fix["resolved"] = bool(fix.get("resolved", False))

    # Merge extracted display content
    result["extracted_text"] = slide_info.get("extracted_text", "")
    result["layout_description"] = slide_info.get("layout_description", "")

    thumb_path = slide_info.get("thumbnail_path")
    if thumb_path and os.path.exists(thumb_path):
        result["thumbnail_url"] = f"/decks/thumbnail/{upload_id}/{slide_num}"
    else:
        result["thumbnail_url"] = ""

    print(f"[DECK] <- Slide {slide_num} done - verdict={result['verdict']}", flush=True)
    return result


# ---------------------------------------------------------------------------
# Final deck summary
# ---------------------------------------------------------------------------

async def _generate_deck_summary(slides_analyzed: list[dict], filename: str) -> dict:
    """
    After all slides are analysed, call Claude once more for a final
    overall deck verdict and fundability assessment.
    """
    fail_count = sum(1 for s in slides_analyzed if s.get("verdict") == "fail")
    concern_count = sum(1 for s in slides_analyzed if s.get("verdict") == "concern")
    pass_count = sum(1 for s in slides_analyzed if s.get("verdict") == "pass")

    slides_summary = "\n".join(
        f"  Slide {s['slide_number']} ({s.get('slide_title', '')}) [{s['verdict'].upper()}]: "
        f"{s.get('reaction', '')}"
        for s in slides_analyzed
    )

    system_prompt = (
        "You are a senior venture capital partner who has just finished a rigorous "
        "slide-by-slide review of a startup's pitch deck. "
        "Your job is to give a final, honest overall verdict - would you keep reading? "
        "Would you take a meeting? Be direct. The founder needs truth, not encouragement. "
        f"\nReturn ONLY valid JSON:\n{FINAL_SUMMARY_TEMPLATE}"
    )

    user_message = (
        f"I've just reviewed all {len(slides_analyzed)} slides from '{filename}'.\n"
        f"Score breakdown: {pass_count} pass . {concern_count} concern . {fail_count} fail\n\n"
        f"Per-slide results:\n{slides_summary}\n\n"
        f"Give your final overall deck verdict."
    )

    print(f"[DECK] Generating final deck summary...", flush=True)
    raw = await _call_claude([{"role": "user", "content": user_message}], system_prompt)
    summary = _parse_json_response(raw)

    if not summary:
        print(f"[DECK] Final summary parse failed - using computed fallback", flush=True)
        total = max(len(slides_analyzed), 1)
        score = 40.0 + (pass_count / total) * 40.0 - (fail_count / total) * 20.0
        fundability = "fail" if fail_count > total // 2 else "concern" if concern_count >= pass_count else "pass"
        summary = {
            "overall_score": round(score, 1),
            "investor_verdict": (
                f"The deck has {pass_count} strong slide(s) and {fail_count + concern_count} "
                "that need significant work before a VC meeting."
            ),
            "key_strengths": [],
            "critical_gaps": [],
            "fundability": fundability,
            "recommendation": "Address all 'fail' slides before pitching.",
            "deck_spine": {
                "spine_score": round(score, 1),
                "narrative_verdict": "Automated fallback: refine slide order and remove repetition manually.",
                "story_order_issues": [],
                "repetition_and_clarity": "",
                "ask_slide_alignment": "",
            },
        }

    # Ensure required fields
    summary.setdefault("overall_score", 60.0)
    summary.setdefault("investor_verdict", "")
    summary.setdefault("key_strengths", [])
    summary.setdefault("critical_gaps", [])
    summary.setdefault("recommendation", "")
    spine = summary.get("deck_spine")
    if not isinstance(spine, dict):
        spine = {}
    spine.setdefault("spine_score", float(summary.get("overall_score", 60.0)))
    spine.setdefault("narrative_verdict", "")
    spine.setdefault("story_order_issues", [])
    spine.setdefault("repetition_and_clarity", "")
    spine.setdefault("ask_slide_alignment", "")
    summary["deck_spine"] = spine
    verdict = str(summary.get("fundability", "concern")).lower()
    summary["fundability"] = verdict if verdict in ("pass", "concern", "fail") else "concern"

    print(
        f"[DECK] Final summary done - score={summary['overall_score']}, "
        f"fundability={summary['fundability']}",
        flush=True,
    )
    return summary


# ---------------------------------------------------------------------------
# Main analysis task
# ---------------------------------------------------------------------------

async def async_analyse_deck(upload_id: str):
    """
    Full deck analysis pipeline:
    1. Read upload + extract PDF (text, layout, thumbnails)
    2. Analyse EACH SLIDE individually using deck_reviewer.txt prompt
    3. Generate a final full-deck summary
    4. Save everything; set status = completed
    """
    try:
        upload_uuid = uuid.UUID(upload_id)
    except (ValueError, AttributeError) as e:
        print(f"[DECK] Invalid upload_id '{upload_id}': {e}", flush=True)
        return

    # Sanity-check the API key early so misconfig is obvious in logs
    from app.config import settings
    _key = settings.ANTHROPIC_API_KEY or ""
    if not _key or _key == "placeholder":
        print(f"[DECK] WARNING: ANTHROPIC_API_KEY is not configured - slides will use fallback data", flush=True)
    else:
        print(f"[DECK] ANTHROPIC_API_KEY configured (ends ...{_key[-4:]})", flush=True)

    print(f"[DECK] === Starting analysis for {upload_id} ===", flush=True)

    # Create a NullPool session factory for THIS background thread's event loop.
    # The main app pool is bound to uvicorn's loop -- using it from a different
    # loop raises RuntimeError. NullPool has no shared asyncio state.
    db_factory = _create_bg_session_factory()

    # Outer safety net: any unhandled exception sets status -> "failed" so the
    # frontend poll stops waiting instead of spinning forever.
    try:
        await _run_analysis(upload_uuid, upload_id, db_factory)
    except Exception as fatal:
        print(f"[DECK] Fatal unhandled error: {fatal}", flush=True)
        traceback.print_exc()
        founder_id_for_log = None
        try:
            async with db_factory() as db:
                up = (await db.execute(
                    select(DeckUpload).where(DeckUpload.id == upload_uuid)
                )).scalars().first()
                if up:
                    founder_id_for_log = up.founder_id
                if up and up.status not in ("completed", "failed"):
                    up.status = "failed"
                    await db.commit()
        except Exception:
            pass
        await log_founder_error(
            feature="deck_analysis",
            message=f"Deck analysis failed unexpectedly: {fatal}",
            user_id=str(founder_id_for_log) if founder_id_for_log else None,
            detail=traceback.format_exc()[-4000:],
        )


async def _run_analysis(upload_uuid: uuid.UUID, upload_id: str, db_factory):
    """Inner implementation - called by async_analyse_deck's safety wrapper."""

    # -- Phase 1: Read upload record from DB ----------------------------------
    original_filename = "deck.pdf"
    founder_id = None
    file_path = ""
    slides_list: list[dict] = []
    founder_stage = "seed"

    async with db_factory() as db:
        try:
            result = await db.execute(select(DeckUpload).where(DeckUpload.id == upload_uuid))
            upload = result.scalars().first()
            if not upload:
                print(f"[DECK] Upload {upload_id} not found", flush=True)
                return

            original_filename = upload.original_filename or "deck.pdf"
            founder_id = upload.founder_id
            file_path = (upload.file_url or "").lstrip("/")

            # Fetch founder stage
            from app.models.users import FounderProfile
            f_result = await db.execute(select(FounderProfile).where(FounderProfile.id == founder_id))
            founder = f_result.scalars().first()
            if founder and founder.stage:
                founder_stage = founder.stage
        except Exception as e:
            print(f"[DECK] Phase 1 DB read error: {e}", flush=True)
            traceback.print_exc()
            return

    # -- Phase 1b: Extract PDF outside DB session ------------------------------
    # PyMuPDF is synchronous and can take several seconds for large decks.
    # Running it outside the DB session avoids blocking the event loop while
    # holding a database connection.
    from app.services import storage_service
    # Self-heal: local disk is ephemeral (wiped on redeploy/restart) — if the
    # upload endpoint's write didn't survive to this point, pull the durable
    # copy back from Supabase Storage before falling back to placeholders.
    await storage_service.ensure_local_copy(file_path, f"decks/{upload_id}.pdf")
    try:
        if os.path.exists(file_path):
            print(f"[DECK] Extracting PDF: {file_path}", flush=True)
            _, page_count, slides_list = _extract_pdf_slides(file_path)
            print(f"[DECK] Extracted {len(slides_list)} slides", flush=True)

            # Push each rendered thumbnail to durable storage too — same
            # ephemeral-disk problem as the source PDF. Local thumbnail_path
            # is left as the primary field (fast in-process reads keep
            # working unchanged); the storage copy is what the thumbnail
            # route and Claude-vision read self-heal from after a restart.
            for slide in slides_list:
                local_thumb = slide.get("thumbnail_path")
                if local_thumb and os.path.exists(local_thumb):
                    with open(local_thumb, "rb") as tf:
                        thumb_bytes = tf.read()
                    await storage_service.upload_bytes(
                        f"deck-thumbs/{upload_id}/slide_{slide['slide_number']}.png",
                        thumb_bytes, "image/png",
                    )
        else:
            print(f"[DECK] PDF not found at '{file_path}' - using structural fallback", flush=True)
            slides_list = []
    except Exception as e:
        print(f"[DECK] Phase 1 PDF extraction error: {e} - falling back to structural placeholders", flush=True)
        traceback.print_exc()
        slides_list = []

    # Apply standard structural fallback if extraction returned zero slides
    if not slides_list or len(slides_list) == 0:
        print(f"[DECK] Empty slides list - applying standard pitch deck structural fallback", flush=True)
        slides_list = [
            {
                "slide_number": i + 1,
                "extracted_text": slide_name,
                "layout_description": f"TITLE: {slide_name}",
                "thumbnail_path": None,
            }
            for i, slide_name in enumerate([
                "Hook / Cover", "Problem", "Solution", "Market Size",
                "Business Model", "Traction", "Competition", "Team",
                "Financial Projections", "The Ask",
            ])
        ]

    # Update slide count so poll endpoint can show progress denominator
    print(f"[DECK] Phase 1c: updating slide count to {len(slides_list)}", flush=True)
    async with db_factory() as db:
        try:
            up = (await db.execute(
                select(DeckUpload).where(DeckUpload.id == upload_uuid)
            )).scalars().first()
            if up:
                up.slide_count = len(slides_list)
                await db.commit()
        except Exception as e:
            print(f"[DECK] Could not update slide_count: {e}", flush=True)
    print(f"[DECK] Phase 1c done", flush=True)

    # -- Phase 2: Load prompt + create in-progress analysis record ------------
    print(f"[DECK] Phase 2: loading prompt and creating progress record", flush=True)
    try:
        per_slide_system = load_prompt("deck_reviewer.txt", template=PER_SLIDE_TEMPLATE)
        
        # Apply stage-aware criteria
        stage_display = founder_stage.upper().replace("_", " ")
        if founder_stage in ["pre_seed", "pre-seed", "idea"]:
            criteria = (
                "Focus heavily on the problem definition, market size validation, product vision, "
                "and team credentials. Do not penalize the slide for not having historical financials, "
                "complex projections, or deep PMF metrics, as this is a pre-revenue/pre-product stage."
            )
        elif founder_stage in ["series_a", "series-a", "series_b", "series-b"]:
            criteria = (
                "Focus on product-market fit (PMF) indicators (customer retention, cohort analysis, "
                "LTV/CAC ratios, MRR/ARR growth), comprehensive financial models, competitive moats, "
                "and scalability. Demand rigorous numbers, a mature organizational structure, and clear capital efficiency."
            )
        else:  # seed/traction
            criteria = (
                "Focus on early traction (MVP, early customers, pilot metrics), customer acquisition strategy, "
                "unit economics, and clear use of funds. The slide must show concrete evidence of early market interest "
                "and a logical plan to reach the milestones required for the next round."
            )
            
        per_slide_system = per_slide_system.replace("{{FOUNDER_STAGE}}", stage_display)
        per_slide_system = per_slide_system.replace("{{STAGE_SPECIFIC_CRITERIA}}", criteria)

        print(f"[DECK] deck_reviewer.txt loaded OK ({len(per_slide_system)} chars) calibrated for '{stage_display}'", flush=True)
    except Exception as e:
        print(f"[DECK] Could not load/customize deck_reviewer.txt: {e} - using inline prompt", flush=True)
        per_slide_system = (
            "You are a senior VC investor doing a live slide-by-slide review of a pitch deck. "
            "Be brutally honest. Speak as a VC, not as an assistant. "
            f"For each slide return ONLY valid JSON:\n{PER_SLIDE_TEMPLATE}"
        )

    # Create the DeckAnalysis record early so poll endpoint can see progress
    print(f"[DECK] Phase 2: creating DeckAnalysis progress record", flush=True)
    async with db_factory() as db:
        try:
            existing = (await db.execute(
                select(DeckAnalysis).where(DeckAnalysis.deck_id == upload_uuid)
            )).scalars().first()

            progress_meta = {
                "in_progress": True,
                "slides_done": 0,
                "total": len(slides_list),
            }

            if existing:
                existing.slides_data = []
                existing.analysis_data = progress_meta
                existing.overall_score = 0.0
                flag_modified(existing, "slides_data")
                flag_modified(existing, "analysis_data")
            else:
                db.add(DeckAnalysis(
                    deck_id=upload_uuid,
                    founder_id=founder_id,
                    overall_score=0.0,
                    slides_data=[],
                    analysis_data=progress_meta,
                    version=1,
                ))
            await db.commit()
            print(f"[DECK] Phase 2 progress record committed OK", flush=True)
        except Exception as e:
            print(f"[DECK] Could not create progress record: {e}", flush=True)
            traceback.print_exc()

    # -- Phase 3: Analyse each slide individually ------------------------------
    print(f"[DECK] Phase 3: starting per-slide analysis ({len(slides_list)} slides)", flush=True)
    slides_analyzed: list[dict] = []

    for slide_info in slides_list:
        slide_num = slide_info["slide_number"]
        try:
            result = await _analyse_single_slide(
                slide_info,
                total_slides=len(slides_list),
                filename=original_filename,
                upload_id=upload_id,
                system_prompt=per_slide_system,
            )
            slides_analyzed.append(result)
        except Exception as e:
            print(f"[DECK] Slide {slide_num} analysis error: {e}", flush=True)
            traceback.print_exc()
            # Add a safe fallback for this slide
            slides_analyzed.append({
                "slide_number": slide_num,
                "slide_title": f"Slide {slide_num}",
                "verdict": "concern",
                "reaction": "Analysis error - review this slide manually.",
                "fixes": [{"id": f"fix-{slide_num}-1", "description": "Review manually", "resolved": False}],
                "suggested_rewrite": "",
                "extracted_text": slide_info.get("extracted_text", ""),
                "layout_description": slide_info.get("layout_description", ""),
                "thumbnail_url": "",
            })

        # Write partial progress to DB after each slide
        try:
            async with db_factory() as db:
                existing = (await db.execute(
                    select(DeckAnalysis).where(DeckAnalysis.deck_id == upload_uuid)
                )).scalars().first()
                if existing:
                    existing.slides_data = list(slides_analyzed)
                    existing.analysis_data = {
                        "in_progress": True,
                        "slides_done": len(slides_analyzed),
                        "total": len(slides_list),
                    }
                    flag_modified(existing, "slides_data")
                    flag_modified(existing, "analysis_data")
                    await db.commit()
                    print(
                        f"[DECK] Progress saved: {len(slides_analyzed)}/{len(slides_list)} slides",
                        flush=True,
                    )
        except Exception as e:
            print(f"[DECK] Progress save error (slide {slide_num}): {e}", flush=True)

    # -- Phase 4: Final deck summary -------------------------------------------
    try:
        deck_summary = await _generate_deck_summary(slides_analyzed, original_filename)
    except Exception as e:
        print(f"[DECK] Final summary error: {e}", flush=True)
        traceback.print_exc()
        deck_summary = {
            "overall_score": 60.0,
            "investor_verdict": "Analysis partially completed - review per-slide results above.",
            "key_strengths": [],
            "critical_gaps": [],
            "fundability": "concern",
            "recommendation": "Review all flagged slides before pitching.",
            "deck_spine": {
                "spine_score": 60.0,
                "narrative_verdict": "",
                "story_order_issues": [],
                "repetition_and_clarity": "",
                "ask_slide_alignment": "",
            },
        }

    overall_score = _safe_float(deck_summary.get("overall_score"), 60.0)

    # -- Phase 5: Save final results -------------------------------------------
    print(f"[DECK] Saving final results: {len(slides_analyzed)} slides, score={overall_score}", flush=True)

    async with db_factory() as db:
        try:
            existing = (await db.execute(
                select(DeckAnalysis).where(DeckAnalysis.deck_id == upload_uuid)
            )).scalars().first()

            score_history: dict = {}
            if founder_id:
                prev_row = await db.execute(
                    select(DeckAnalysis)
                    .where(
                        DeckAnalysis.founder_id == founder_id,
                        DeckAnalysis.deck_id != upload_uuid,
                    )
                    .order_by(desc(DeckAnalysis.created_at))
                    .limit(1)
                )
                prev_a = prev_row.scalars().first()
                if prev_a is not None and prev_a.overall_score is not None:
                    prev_score = float(prev_a.overall_score or 0.0)
                    score_history = {
                        "previous_overall_score": prev_score,
                        "previous_deck_id": str(prev_a.deck_id),
                        "delta_vs_last_deck": round(overall_score - prev_score, 1),
                    }

            final_analysis_data = {
                "in_progress": False,
                "slides_done": len(slides_analyzed),
                "total": len(slides_list),
                "deck_summary": deck_summary,
                "overall_score": overall_score,
                "score_history": score_history,
            }

            if existing:
                existing.overall_score = overall_score
                existing.slides_data = slides_analyzed
                existing.analysis_data = final_analysis_data
                existing.version = 1
                flag_modified(existing, "slides_data")
                flag_modified(existing, "analysis_data")
            else:
                db.add(DeckAnalysis(
                    deck_id=upload_uuid,
                    founder_id=founder_id,
                    overall_score=overall_score,
                    slides_data=slides_analyzed,
                    analysis_data=final_analysis_data,
                    version=1,
                ))

            upload_result = await db.execute(
                select(DeckUpload).where(DeckUpload.id == upload_uuid)
            )
            upload_obj = upload_result.scalars().first()
            if upload_obj:
                upload_obj.status = "completed"
                upload_obj.slide_count = len(slides_analyzed)

            await db.commit()
            print(f"[DECK] === Analysis complete OK ===", flush=True)

        except Exception as exc:
            print(f"[DECK] Final save failed: {exc}", flush=True)
            traceback.print_exc()
            await log_founder_error(
                feature="deck_analysis",
                message=f"Deck analysis failed: {exc}",
                user_id=str(founder_id) if founder_id else None,
                detail=traceback.format_exc()[-4000:],
            )
            try:
                await db.rollback()
                upload_result = await db.execute(
                    select(DeckUpload).where(DeckUpload.id == upload_uuid)
                )
                upload_obj = upload_result.scalars().first()
                if upload_obj:
                    upload_obj.status = "failed"
                    await db.commit()
            except Exception:
                pass


@shared_task(name="analyse_deck_task")
def analyse_deck_task(upload_id: str):
    try:
        asyncio.run(async_analyse_deck(upload_id))
        return f"Analysis completed for {upload_id}"
    except Exception as e:
        return f"Analysis failed for {upload_id}: {str(e)}"


# ---------------------------------------------------------------------------
# Deck Architect — template fallback (used when Claude API unavailable)
# ---------------------------------------------------------------------------

def _build_template_deck(
    business_type: str,
    investor_type: str,
    funding_stage: str,
    geography: str,
    one_liner: str,
    traction: str,
    risk: str,
    template: str = "classic_vc",
    api_error: str = "",
) -> list[dict]:
    """
    Build a structured template deck entirely from the founder's own inputs.
    Used when the Claude API is unavailable (no credits, network issue, etc.).
    Every slide has the founder's real data pre-filled so they can edit and
    export immediately rather than seeing a blank failure screen.
    """
    credit_note = ""
    if api_error == "no_credits":
        credit_note = "[AI draft unavailable - add Anthropic API credits to auto-fill this slide]"
    elif api_error:
        credit_note = "[AI draft unavailable - fill in your content here]"

    def slide(num, slide_type, title, headline, bullets, visual="", job=""):
        note = f" {credit_note}" if credit_note else ""
        return {
            "slide_number": num,
            "slide_type": slide_type,
            "title": title,
            "headline": headline + note,
            "bullets": bullets,
            "visual_direction": visual or f"Clean, professional {slide_type} slide",
            "slide_job": job or title,
            "quality_check": "Template - customize with your specific data and story",
            "status": "draft",
            "content_draft": "",
            "ai_unavailable": bool(api_error),
            "generation_source": "template_fallback",
        }

    if template == "story_first":
        return [
            slide(1, "founder_story", "Our Story", f"The day I discovered {one_liner}",
                  [f"Founder background relevant to {business_type}", "The personal experience that revealed the gap", "Why this team is uniquely positioned to solve it"],
                  "Founder portrait or defining moment photograph"),
            slide(2, "problem", "The Broken World", "Millions of people live with this problem every day",
                  [f"The pain point in {geography}", "How people cope today (badly)", "Why existing solutions fail"],
                  "Emotional, human imagery - show the pain"),
            slide(3, "solution", "Our Fix", f"{one_liner}",
                  ["How it works in plain language", "The 'aha' moment for users", "Why now is the right time"],
                  "Product screenshot or demo GIF"),
            slide(4, "market", "Who Else Hurts", f"A large and underserved market in {geography}",
                  [f"TAM: Total addressable market in {geography}", "SAM: Our serviceable slice", "SOM: Year 1-2 realistic target"],
                  "Market size pyramid or map"),
            slide(5, "traction", "Early Proof", traction if traction != "None yet" else "Early validation signals",
                  [traction, "Key user feedback / testimonials", "Growth trajectory"],
                  "Chart showing growth or key metric"),
            slide(6, "team", "The Team", "The right people for this problem",
                  [f"Founder 1 - background in {business_type}", "Founder 2 - complementary skill", "Key advisors"],
                  "Professional team photos"),
            slide(7, "ask", "Join Us", f"Raising {funding_stage} to reach the next milestone",
                  [f"Raising: [amount] {funding_stage}", "Use of funds: Product, GTM, Team", f"Key milestones at 12 months"],
                  "Clean, confident closing slide"),
        ]

    elif template == "traction_led":
        return [
            slide(1, "hook", "The Number", "Our headline metric that changes the conversation",
                  [traction if traction != "None yet" else "[Your best traction metric here]", "Month-over-month growth", "What this signals about the market"],
                  "Full-bleed chart - make the number impossible to ignore"),
            slide(2, "problem", "Why This Matters", f"The problem behind the number",
                  [f"The pain in {geography}", "Market gap we identified", "Urgency - why solve it now"],
                  "Data visualization of the problem"),
            slide(3, "solution", "How We Do It", f"{one_liner}",
                  ["Core product / service", "Key differentiator vs alternatives", "Technology or process moat"],
                  "Product demo or architecture diagram"),
            slide(4, "market", "The Market", f"Large, growing, and ripe for disruption in {geography}",
                  ["TAM/SAM/SOM breakdown", "Market tailwinds", f"Our beachhead in {geography}"],
                  "Market map showing our position"),
            slide(5, "model", "How We Make Money", "Unit economics that work",
                  ["Revenue model: [pricing structure]", "Current ARR/MRR", "Path to profitability"],
                  "Revenue model diagram"),
            slide(6, "competition", "Competition", "We understand the landscape",
                  ["Key competitors", "Our differentiation", "Defensible advantages"],
                  "Competitive matrix or 2x2 positioning map"),
            slide(7, "team", "The Team", f"Built for {business_type}",
                  ["Founders and their relevant experience", "Key hires planned", "Domain expertise"],
                  "Team photos with credentials"),
            slide(8, "ask", "The Ask", f"Raising {funding_stage} to scale what works",
                  [f"Raising: [amount] {funding_stage}", "18-month roadmap", "Key KPIs at next raise"],
                  "Milestone timeline"),
        ]

    elif template == "impact_first":
        return [
            slide(1, "impact", "The Impact We're Creating", f"Transforming {geography} through {business_type}",
                  [f"Mission: {one_liner}", f"Communities impacted in {geography}", "Scale of change we're creating"],
                  "Impactful imagery of change in the community"),
            slide(2, "problem", "The Challenge", "A systemic problem that demands a new approach",
                  [f"Root cause of the problem in {geography}", "Who bears the burden", "Why traditional approaches fail"],
                  "Human-centered imagery showing the challenge"),
            slide(3, "solution", "Our Approach", f"{one_liner}",
                  ["Theory of change", "Why this model works", "Evidence base for the approach"],
                  "Model diagram or impact pathway"),
            slide(4, "proof", "Evidence It Works", traction if traction != "None yet" else "Early results and validation",
                  [traction, "Impact metrics (beneficiaries, outcomes)", "Testimonials from the field"],
                  "Impact data visualization or field photos"),
            slide(5, "market", "The Opportunity", f"Scale of the challenge and market in {geography}",
                  ["Population / communities affected", "Funding gap", "Growth trajectory"],
                  "Geographic heat map or scale illustration"),
            slide(6, "model", "Sustainability", "Financial model that enables impact at scale",
                  ["Revenue streams", f"Target: {investor_type} investors", "Path to financial sustainability"],
                  "Sustainability model diagram"),
            slide(7, "team", "Our Team", "Trusted by communities, driven by mission",
                  ["Leadership bios with field experience", "Board and advisors", "Community partnerships"],
                  "Team in the field"),
            slide(8, "ask", "Partner With Us", f"Seeking {funding_stage} investment",
                  [f"Raising: [amount] for {funding_stage}", "Use of funds for maximum impact", "Expected outcomes at 24 months"],
                  "Partnership and impact vision"),
        ]

    elif template == "product_demo":
        return [
            slide(1, "hook", "The Problem Everyone Recognizes", f"[Describe the problem with {business_type}]",
                  [f"Who experiences this in {geography}", "How bad the current experience is", "The cost of the status quo"],
                  "Screen recording or GIF of the broken experience"),
            slide(2, "solution", "Introducing Our Product", f"{one_liner}",
                  ["What the product does in one sentence", "Key user workflow", "Before/after comparison"],
                  "Clean product screenshot or demo video thumbnail"),
            slide(3, "demo", "See It In Action", "Three features investors always ask about",
                  ["Feature 1: [core capability]", "Feature 2: [differentiating feature]", "Feature 3: [moat-building capability]"],
                  "Product walkthrough screenshots - make it tangible"),
            slide(4, "traction", "Real Users Love It", traction if traction != "None yet" else "Early user validation",
                  [traction, "User testimonial or case study", "Retention / engagement metric"],
                  "User testimonials with photos or NPS data"),
            slide(5, "market", "The Market", f"A sizable market in {geography} ready for disruption",
                  ["TAM/SAM/SOM", f"Target customer in {geography}", "Go-to-market channel"],
                  "Market sizing visualization"),
            slide(6, "model", "Business Model", "How we make money",
                  ["Pricing model", "Current ARR/MRR", "Unit economics: LTV/CAC"],
                  "Revenue model or pricing table"),
            slide(7, "team", "Team", "Product builders with domain expertise",
                  ["CTO background", "CEO background", "Key engineers/designers"],
                  "Team photos"),
            slide(8, "risk", "Risks & Mitigations", "We understand what could go wrong",
                  [f"Main risk: {risk}", "How we're mitigating it", "Why we'll succeed despite it"],
                  "Risk matrix"),
            slide(9, "ask", "The Ask", f"Raising {funding_stage}",
                  [f"Amount: [specify] {funding_stage}", "18-month product roadmap", "Key milestones"],
                  "Product roadmap timeline"),
        ]

    else:  # classic_vc (default)
        return [
            slide(1, "problem", "The Problem", f"A critical unsolved problem in {geography}",
                  [f"Problem statement for {business_type}", "Who experiences this pain", "Scale / frequency / cost of the problem"],
                  "Data-driven visualization of the problem scale"),
            slide(2, "solution", "Our Solution", f"{one_liner}",
                  ["How the product/service solves the problem", "Key differentiator vs alternatives", "Why this approach is better"],
                  "Product screenshot, diagram, or process flow"),
            slide(3, "market", "Market Size", f"A large and growing opportunity in {geography}",
                  [f"TAM: Total addressable market in {geography}", "SAM: Serviceable available market", "SOM: Our realistic 3-year target"],
                  "Market sizing chart - TAM/SAM/SOM pyramid"),
            slide(4, "why_us", "Why Us", "Unique advantages that are hard to replicate",
                  ["Founder/team advantage: [domain expertise]", "Technical or process advantage", "Network or data advantage"],
                  "Competitive advantage visualization"),
            slide(5, "traction", "Traction", traction if traction != "None yet" else "Validation to date",
                  [traction, "Key partnerships or LOIs", "Pipeline / signed contracts"],
                  "Growth chart - show the curve"),
            slide(6, "model", "Business Model", "Clear path to revenue and profitability",
                  [f"Revenue model: [how we charge for {business_type}]", "Unit economics: LTV / CAC", "Gross margin target"],
                  "Business model canvas or revenue breakdown"),
            slide(7, "competition", "Competition", "We know the landscape",
                  ["3 main competitors", f"Our differentiation for {investor_type}", "Why we win"],
                  "2x2 competitive positioning matrix"),
            slide(8, "team", "Team", f"The right founders for this {business_type} problem",
                  ["Founder 1: [relevant experience]", "Founder 2: [relevant experience]", "Key advisors in the space"],
                  "Professional team photos with brief bios"),
            slide(9, "financials", "Financial Projections", "Conservative, credible projections",
                  ["Year 1: [revenue target]", "Year 2: [revenue target]", "Key assumptions driving the model"],
                  "Revenue and burn chart - 3 year projection"),
            slide(10, "ask", "The Ask", f"Raising {funding_stage} to reach the next milestone",
                  [f"Amount: [specify] for {funding_stage} round", f"Lead investor type: {investor_type}", "Use of funds: 40% Product, 40% GTM, 20% Team"],
                  "Clean, bold closing with contact info"),
        ]


# ---------------------------------------------------------------------------
# Deck Architect — background generation
# ---------------------------------------------------------------------------

async def async_generate_deck(session_id: str, payload_dict: dict):
    """
    Background deck generation for Deck Architect.
    Runs in a background thread via asyncio.run() -- uses NullPool so it
    never touches the main app pool's event-loop-bound asyncio.Queue.
    """
    try:
        session_uuid = uuid.UUID(session_id)
    except (ValueError, AttributeError) as e:
        print(f"[BUILD] Invalid session_id '{session_id}': {e}", flush=True)
        return

    print(f"[BUILD] === Starting deck generation for {session_id} ===", flush=True)

    from app.config import settings
    _key = settings.ANTHROPIC_API_KEY or ""
    if not _key or _key == "placeholder":
        print(f"[BUILD] WARNING: ANTHROPIC_API_KEY is not configured - generation will fail", flush=True)
    else:
        print(f"[BUILD] ANTHROPIC_API_KEY configured (ends ...{_key[-4:]})", flush=True)

    db_factory = _create_bg_session_factory()

    try:
        await _run_generation(session_uuid, session_id, payload_dict, db_factory)
    except Exception as fatal:
        print(f"[BUILD] Fatal unhandled error: {fatal}", flush=True)
        traceback.print_exc()
        try:
            async with db_factory() as db:
                sess = (await db.execute(
                    select(DeckBuildSession).where(DeckBuildSession.id == session_uuid)
                )).scalars().first()
                if sess and sess.status not in ("reviewing", "failed"):
                    sess.status = "failed"
                    await db.commit()
        except Exception:
            pass


async def _run_generation(
    session_uuid: uuid.UUID,
    session_id: str,
    payload_dict: dict,
    db_factory,
):
    """Inner generation implementation -- called by async_generate_deck."""

    investor_type = payload_dict.get("investor_type", "VC Fund")
    business_type = payload_dict.get("business_type", "startup")
    funding_stage = payload_dict.get("funding_stage", "Seed")
    geography = payload_dict.get("geography", "Sub-Saharan Africa")
    one_liner = payload_dict.get("one_liner") or f"A {business_type} startup"
    traction = payload_dict.get("traction_reality") or "None yet"
    risk = payload_dict.get("biggest_risk") or "Execution risk -- team needs to prove delivery speed"
    template = payload_dict.get("template", "classic_vc")
    deck_mode = payload_dict.get("deck_mode", "light")
    provider = payload_dict.get("model", "claude")
    if provider == "gemini":
        target_model = "gemini-1.5-pro"
    elif provider == "deepseek":
        target_model = "deepseek-chat"
    elif provider == "groq":
        target_model = "openai/gpt-oss-120b"
    else:
        target_model = "claude-sonnet-4-5"

    await _merge_build_session_meta(
        db_factory,
        session_uuid,
        {"build_progress": 6, "phase": "starting", "build_model": provider},
    )

    # Build optional extras block
    extra_context = ""
    if deck_mode == "intense":
        for key, label in [
            ("market_size", "market_size"),
            ("revenue_model", "revenue_model"),
            ("team_background", "team_background"),
            ("ask_amount", "ask_amount"),
        ]:
            val = payload_dict.get(key, "")
            if val:
                extra_context += f"\n- {label}: {val}"

    # Load system prompt
    try:
        system_prompt = load_prompt(
            "deck_architect.txt",
            investor_type=investor_type,
            business_type=business_type,
            funding_stage=funding_stage,
            geography=geography,
            one_liner=one_liner,
            traction_reality=traction,
            biggest_risk=risk,
            template=template,
        )
        await _merge_build_session_meta(
            db_factory, session_uuid, {"build_progress": 16, "phase": "prompt_ready"}
        )
    except Exception as e:
        print(f"[BUILD] Could not load deck_architect.txt: {e} - using inline fallback", flush=True)
        system_prompt = (
            f"You are a world-class pitch deck architect. "
            f"Create a {funding_stage} stage pitch deck for a {business_type} startup "
            f"targeting {investor_type} investors. "
            f"Return a JSON array of slides. Each slide: "
            f"slide_number, slide_type, title, headline, bullets[], visual_direction, slide_job, quality_check."
        )
        await _merge_build_session_meta(
            db_factory, session_uuid, {"build_progress": 16, "phase": "prompt_ready"}
        )

    user_message = (
        f"Build a pitch deck with these details:\n"
        f"- Business: {business_type}\n"
        f"- Investor: {investor_type}\n"
        f"- Stage: {funding_stage}\n"
        f"- Geography: {geography}\n"
        f"- What we do: {one_liner}\n"
        f"- Traction: {traction}\n"
        f"- Biggest risk: {risk}"
        + (f"\n- Additional context:{extra_context}" if extra_context else "")
    )

    print(f"[BUILD] Calling AI with fresh client (120s timeout)...", flush=True)

    # CRITICAL: fresh LLMService client bound to THIS thread's event loop.
    # See _call_claude() comment for the full explanation.
    from app.services.llm_service import LLMService
    local_llm = LLMService()

    await _merge_build_session_meta(
        db_factory, session_uuid, {"build_progress": 30, "phase": "llm_call"}
    )

    response = ""
    api_error_msg = ""

    try:
        response = await local_llm.generate_chat_response(
            messages=[{"role": "user", "content": user_message}],
            system_prompt=system_prompt,
            model=target_model,
            temperature=0.4,
            timeout=120.0,
            max_tokens=8192,
        )
        print(f"[BUILD] AI responded ({len(response)} chars)", flush=True)
    except Exception as e:
        err_str = str(e)
        print(f"[BUILD] AI call failed: {type(e).__name__}: {err_str}", flush=True)
        if "credit balance" in err_str.lower() or "insufficient_quota" in err_str.lower():
            api_error_msg = "no_credits"
            print(f"[BUILD] API credits exhausted - generating template deck", flush=True)
        else:
            api_error_msg = f"{type(e).__name__}: {err_str[:120]}"
            print(f"[BUILD] API error - generating template deck as fallback", flush=True)

    await _merge_build_session_meta(
        db_factory, session_uuid, {"build_progress": 52, "phase": "llm_done"}
    )

    print(f"[BUILD] Parsing Claude response / building template...", flush=True)

    # Parse JSON array from response
    slides_data: list = []
    if response:
        try:
            clean = response.strip()
            if "```json" in clean:
                clean = clean.split("```json")[1].split("```")[0].strip()
            elif "```" in clean:
                clean = clean.split("```")[1].split("```")[0].strip()
            start = clean.find("[")
            end = clean.rfind("]") + 1
            if start != -1:
                slides_data = json.loads(clean[start:end])
        except Exception as e:
            print(f"[BUILD] JSON parse error: {e}", flush=True)
            slides_data = []

    provider_warning: str | None = None
    if not slides_data and response and response.strip() and provider != "claude":
        provider_warning = (
            f"Model {provider} returned text that could not be parsed as slide JSON. "
            "Try Claude for the most reliable deck structure."
        )

    if not slides_data:
        # API unavailable or parse failed -- build a rich template from user's own inputs.
        # This gives the founder a complete, structured deck they can fill in immediately
        # rather than a blank failure screen.
        print(f"[BUILD] Building template deck from user inputs", flush=True)
        slides_data = _build_template_deck(
            business_type=business_type,
            investor_type=investor_type,
            funding_stage=funding_stage,
            geography=geography,
            one_liner=one_liner,
            traction=traction,
            risk=risk,
            template=template,
            api_error=api_error_msg,
        )
        await _merge_build_session_meta(
            db_factory,
            session_uuid,
            {
                "build_progress": 72,
                "phase": "template_fallback",
                "generation_mode": "template_fallback",
                "template_fallback_reason": api_error_msg or "parse_or_empty",
                "provider_warning": provider_warning,
            },
        )
    else:
        for _s in slides_data:
            _s["generation_source"] = "ai"
        await _merge_build_session_meta(
            db_factory,
            session_uuid,
            {
                "build_progress": 78,
                "phase": "parsed",
                "generation_mode": "ai",
                "provider_warning": provider_warning,
            },
        )

    for idx, s in enumerate(slides_data):
        s.setdefault("slide_number", idx + 1)
        s.setdefault("status", "draft")
        s.setdefault("title", f"Slide {idx + 1}")
        s.setdefault("headline", "")
        s.setdefault("bullets", [])
        s.setdefault("visual_direction", "")
        s.setdefault("slide_job", "")
        s.setdefault("quality_check", "")
        s.setdefault("slide_type", "")
        bullets_text = "\n".join(f"- {b}" for b in s.get("bullets", []))
        headline = s.get("headline", "")
        s["content_draft"] = (
            f"{headline}\n\n{bullets_text}".strip()
            if (headline or bullets_text)
            else ""
        )

    print(f"[BUILD] Saving {len(slides_data)} slides to session {session_id}", flush=True)

    async with db_factory() as db:
        try:
            sess = (await db.execute(
                select(DeckBuildSession).where(DeckBuildSession.id == session_uuid)
            )).scalars().first()
            if sess:
                sess.slides = slides_data
                sess.status = "reviewing"
                flag_modified(sess, "slides")
                meta = dict(sess.meta or {})
                meta["build_progress"] = 100
                meta["phase"] = "complete"
                any_fb = any(
                    (isinstance(x, dict) and x.get("generation_source") == "template_fallback")
                    for x in slides_data
                )
                meta["generation_mode"] = "template_fallback" if any_fb else "ai"
                if provider_warning:
                    meta["provider_warning"] = provider_warning
                sess.meta = meta
                flag_modified(sess, "meta")
                await db.commit()
                print(f"[BUILD] === Generation complete OK ===", flush=True)
            else:
                print(f"[BUILD] Session {session_id} not found in DB at save step", flush=True)
        except Exception as exc:
            print(f"[BUILD] Final save failed: {exc}", flush=True)
            traceback.print_exc()
            raise


# ---------------------------------------------------------------------------
# Partner memo (Deck Doctor) — deterministic markdown for accelerators
# ---------------------------------------------------------------------------

def build_partner_review_memo(filename: str, deck_summary: dict | None, slides: list) -> str:
    """One-page style memo from existing analysis (no extra LLM call)."""
    lines = [
        "# Partner review memo",
        "",
        f"**Deck file:** {filename}",
        "",
    ]
    ds = deck_summary or {}
    if ds:
        lines.append(f"## Overall score: {ds.get('overall_score', '')}")
        lines.append(f"**Fundability:** {ds.get('fundability', '')}")
        lines.append("")
        lines.append(str(ds.get("investor_verdict", "")).strip())
        lines.append("")
        spine = ds.get("deck_spine") or {}
        if isinstance(spine, dict) and (
            spine.get("narrative_verdict")
            or spine.get("story_order_issues")
            or spine.get("ask_slide_alignment")
        ):
            lines.append("## Narrative spine (cross-slide)")
            lines.append(f"- Spine score: {spine.get('spine_score', '')}")
            nv = str(spine.get("narrative_verdict", "")).strip()
            if nv:
                lines.append(f"- {nv}")
            for issue in spine.get("story_order_issues") or []:
                lines.append(f"  - {issue}")
            ra = str(spine.get("repetition_and_clarity", "")).strip()
            if ra:
                lines.append(f"- Repetition / clarity: {ra}")
            aa = str(spine.get("ask_slide_alignment", "")).strip()
            if aa:
                lines.append(f"- Ask alignment: {aa}")
            lines.append("")
        lines.append("## Strengths")
        for s in ds.get("key_strengths") or []:
            lines.append(f"- {s}")
        lines.append("")
        lines.append("## Critical gaps")
        for g in ds.get("critical_gaps") or []:
            lines.append(f"- {g}")
        lines.append("")
        rec = str(ds.get("recommendation", "")).strip()
        if rec:
            lines.append(f"## Recommendation\n{rec}\n")
    lines.append("## Slide scan")
    for s in slides or []:
        lines.append(
            f"- Slide {s.get('slide_number')}: [{s.get('verdict', '')}] {s.get('slide_title', '')}"
        )
    lines.append("")
    lines.append(
        "_VenturePrep Deck Doctor. For accelerator / partner use; not investment advice._"
    )
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Deck Export (PPTX)
# ---------------------------------------------------------------------------

async def async_export_deck(session_id: str):
    from app.config import settings
    from app.services.presenton_export_service import export_deck_with_presenton

    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(DeckBuildSession).where(DeckBuildSession.id == session_id)
        )
        db_session = result.scalars().first()
        if not db_session or not db_session.slides:
            return "Session not found or no slides"

        sess_meta = dict(db_session.meta or {})
        theme = str(sess_meta.get("export_theme") or "ventureprep").lower()

        slides_to_export = [
            s for s in db_session.slides if s.get("status", "draft") != "rejected"
        ]
        if not slides_to_export:
            slides_to_export = db_session.slides

        # ── Presenton (https://github.com/presenton/presenton) themed export ──
        if theme.startswith("presenton_"):
            base = (settings.PRESENTON_BASE_URL or "").strip()
            api_key = (settings.PRESENTON_API_KEY or "").strip() or None
            pptx_bytes, perr = await export_deck_with_presenton(
                base,
                api_key,
                theme,
                slides_to_export,
                db_session.business_type or "",
                db_session.investor_type or "",
            )
            if perr or not pptx_bytes:
                meta = dict(db_session.meta or {})
                meta["presenton_export_error"] = perr or "Presenton returned empty file"
                db_session.meta = meta
                flag_modified(db_session, "meta")
                await db.commit()
                return perr or "Presenton export failed"

            os.makedirs("exports", exist_ok=True)
            file_path = f"exports/{session_id}.pptx"
            with open(file_path, "wb") as f:
                f.write(pptx_bytes)
            from app.services import storage_service
            await storage_service.upload_bytes(
                f"deck-exports/{session_id}.pptx", pptx_bytes,
                "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            )
            db_session.export_url = f"/{file_path}"
            db_session.status = "exported"
            meta = dict(db_session.meta or {})
            meta["export_engine"] = "presenton" if base else "pptx_native"
            meta.pop("presenton_export_error", None)
            db_session.meta = meta
            flag_modified(db_session, "meta")
            await db.commit()
            return f"Exported via Presenton to {file_path}"

        # ── Native python-pptx (VenturePrep / midnight / minimal) ──
        try:
            from pptx import Presentation
            from pptx.util import Inches, Pt
            from pptx.dml.color import RGBColor
        except ImportError:
            return "python-pptx not installed. Run: pip install python-pptx"

        if theme not in ("ventureprep", "midnight", "minimal"):
            theme = "ventureprep"

        prs = Presentation()
        prs.slide_width = Inches(13.33)
        prs.slide_height = Inches(7.5)

        title_layout = prs.slide_layouts[0]
        content_layout = prs.slide_layouts[1]

        palettes = {
            "ventureprep": {
                "bg": RGBColor(244, 244, 240),
                "title": RGBColor(10, 10, 10),
                "body": RGBColor(51, 51, 51),
            },
            "midnight": {
                "bg": RGBColor(15, 23, 42),
                "title": RGBColor(226, 232, 240),
                "body": RGBColor(148, 163, 184),
            },
            "minimal": {
                "bg": RGBColor(255, 255, 255),
                "title": RGBColor(17, 17, 17),
                "body": RGBColor(64, 64, 64),
            },
        }
        pal = palettes[theme]

        for slide_data in slides_to_export:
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

        os.makedirs("exports", exist_ok=True)
        file_path = f"exports/{session_id}.pptx"
        prs.save(file_path)
        from app.services import storage_service
        with open(file_path, "rb") as f:
            await storage_service.upload_bytes(
                f"deck-exports/{session_id}.pptx", f.read(),
                "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            )

        db_session.export_url = f"/{file_path}"
        db_session.status = "exported"
        meta = dict(db_session.meta or {})
        meta["export_engine"] = "pptx_native"
        meta.pop("presenton_export_error", None)
        db_session.meta = meta
        flag_modified(db_session, "meta")
        await db.commit()
        return f"Exported to {file_path}"


@shared_task(name="export_deck_task")
def export_deck_task(session_id: str):
    try:
        asyncio.run(async_export_deck(session_id))
        return f"Export complete for {session_id}"
    except Exception as e:
        return f"Export failed for {session_id}: {str(e)}"
