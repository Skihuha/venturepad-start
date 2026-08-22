"""
Regulatory Registry Ingestion — Market Intelligence Layer C extension (PRD §06.1 / §10).

Parses each East African central bank's licensed-PSP/fintech directory and creates or
enriches Company rows tagged as regulator-confirmed -- independent regulatory
confirmation, not dependent on the company's own disclosure or news coverage. The
strongest ground-truth signal identified in Phase 0's source map.

Company-existence/verification signal only -- a licensing directory says nothing about
funding rounds, so this does not produce Deal rows. That's Layer A/B/C's news-and-
disclosure job; this one enriches whatever Company row already exists (or creates a
fresh one) with "yes, this is a real, currently licensed institution in this country."

Only sources with a stable, direct file URL are wired up here (Tanzania's native .xlsx,
Rwanda's dated PDF) -- Kenya's CBK and Uganda's BOU directories were confirmed real in
Phase 0 but publish through a landing page whose direct PDF link changes per edition
rather than a stable URL, so they're deliberately left out here rather than guessed at,
same treatment as Chandaria Capital in Layer A.
"""
import logging
from io import BytesIO

import httpx
import fitz  # PyMuPDF
import openpyxl

from app.database import AsyncSessionLocal
from app.services.llm_service import llm_service
from app.services.market_intel_entities import find_or_create_company

logger = logging.getLogger(__name__)

_UA_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36",
}

REGISTRY_SOURCES = [
    {
        "country": "Tanzania",
        "regulator": "Bank of Tanzania",
        "url": "https://www.bot.go.tz/Publications/NPS/PAYMENT%20SYSTEMS%20PROVIDERS.xlsx",
        "format": "xlsx",
    },
    {
        "country": "Rwanda",
        "regulator": "National Bank of Rwanda",
        "url": "https://www.bnr.rw/documents/Licensed_Institutions_-_November_2025_96EyafM.pdf",
        "format": "pdf",
    },
]

PDF_EXTRACTION_PROMPT = """The text below was extracted from an official {regulator} licensed-institutions directory ({country}).

Return ONLY valid JSON: a list of institution/company names actually licensed and named in this document, as plain strings: ["Company A", "Company B", ...]. Skip headers, addresses, page numbers, and anything that isn't an institution's name. If nothing identifiable, return [].

DOCUMENT TEXT:
{text}
"""


async def _fetch_bytes(url: str) -> bytes:
    async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
        resp = await client.get(url, headers=_UA_HEADERS)
        resp.raise_for_status()
        return resp.content


def _parse_xlsx_company_names(content: bytes) -> list:
    """Generic across sheets: finds a header row containing something like 'Name of
    Institution' / 'Name' / 'Institution', then reads every non-empty cell below it in
    that column. Matches the confirmed structure of Tanzania's BOT register.

    Real registries like this one are often split into sub-sections (Electronic Money
    Issuers, then Payment System Operators, then Aggregators, ...), each repeating its
    own mini header row within the same column -- verified against the actual downloaded
    file, which repeats "Name of Institution" partway down. Those repeated header rows
    get read as data by a single-header-row approach, so every candidate is filtered
    against the same header-phrase check, not just the first row."""
    names = []
    wb = openpyxl.load_workbook(BytesIO(content), data_only=True)
    for ws in wb.worksheets:
        name_col = None
        header_row = None
        for row in ws.iter_rows(min_row=1, max_row=10):
            for cell in row:
                if cell.value and "name" in str(cell.value).lower() and (
                    "institution" in str(cell.value).lower() or "company" in str(cell.value).lower()
                    or str(cell.value).strip().lower() == "name"
                ):
                    name_col, header_row = cell.column, cell.row
                    break
            if name_col:
                break
        if not name_col:
            continue
        for row in ws.iter_rows(min_row=header_row + 1, max_col=name_col, min_col=name_col):
            val = row[0].value
            if not val:
                continue
            text = str(val).strip()
            low = text.lower()
            if not text or low in ("name of institution", "name", "institution", "no.", "no"):
                continue
            names.append(text)
    return names


async def _extract_pdf_company_names(content: bytes, country: str, regulator: str) -> list:
    doc = fitz.open(stream=content, filetype="pdf")
    text = "\n".join(page.get_text() for page in doc)[:12000]
    doc.close()
    if not text.strip():
        return []

    prompt = PDF_EXTRACTION_PROMPT.format(regulator=regulator, country=country, text=text)
    response = await llm_service.generate_with_fallback(
        messages=[{"role": "user", "content": prompt}],
        temperature=0.1,
    )
    clean = response.strip()
    if "```json" in clean:
        clean = clean.split("```json")[1].split("```")[0].strip()
    elif "```" in clean:
        clean = clean.split("```")[1].strip()

    import json
    try:
        parsed = json.loads(clean)
        return parsed if isinstance(parsed, list) else []
    except json.JSONDecodeError:
        start, end = clean.find("["), clean.rfind("]")
        if start != -1 and end != -1 and end > start:
            try:
                return json.loads(clean[start:end + 1])
            except json.JSONDecodeError:
                pass
        logger.info(f"[cron_regulatory_registries] Non-JSON extraction for {country} PDF -- skipping.")
        return []


async def process_registry_source(db, source: dict) -> dict:
    country, regulator, url, fmt = source["country"], source["regulator"], source["url"], source["format"]
    try:
        content = await _fetch_bytes(url)
    except Exception as e:
        logger.warning(f"[cron_regulatory_registries] Failed to fetch {regulator} ({url}): {e}")
        return {"country": country, "status": "fetch_failed", "companies_added": 0, "companies_enriched": 0}

    try:
        if fmt == "xlsx":
            names = _parse_xlsx_company_names(content)
        else:
            names = await _extract_pdf_company_names(content, country, regulator)
    except Exception as e:
        logger.warning(f"[cron_regulatory_registries] Failed to parse {regulator} directory: {e}")
        return {"country": country, "status": "parse_failed", "companies_added": 0, "companies_enriched": 0}

    added, enriched = 0, 0
    for name in names:
        name = name.strip()
        if not name or len(name) < 3:
            continue
        company, created = await find_or_create_company(
            db, name,
            sectors=["Fintech"],
            operating_countries=[country],
            regulator_licensed=True,
            regulator_country=country,
            source_url=url,
        )
        if created:
            added += 1
        elif not company.regulator_licensed:
            company.regulator_licensed = True
            company.regulator_country = company.regulator_country or country
            enriched += 1

    await db.commit()
    logger.info(f"[cron_regulatory_registries] {regulator} ({country}): +{added} new, {enriched} enriched, {len(names)} total parsed")
    return {"country": country, "status": "ok", "companies_added": added, "companies_enriched": enriched, "total_parsed": len(names)}


async def run_regulatory_registry_cron():
    results = []
    async with AsyncSessionLocal() as db:
        for source in REGISTRY_SOURCES:
            result = await process_registry_source(db, source)
            results.append(result)
    logger.info(f"[cron_regulatory_registries] Done across {len(results)} registries")
    return results
