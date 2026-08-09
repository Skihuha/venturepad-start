"""
RAG Service — Vector Knowledge Base for Vee

Architecture:
  - Embeddings: OpenAI text-embedding-3-small (1536 dims, ~$0.02/1M tokens)
  - Storage: PostgreSQL JSONB (upgrade to pgvector vector(1536) when extension confirmed)
  - Search: cosine similarity computed in Python (pgvector SQL alternative shown in comments)
  - Seeding: import_knowledge_chunks() populates DB from static dicts on startup
"""

import json
import math
import os
from typing import Optional
import logging

logger = logging.getLogger(__name__)

# ── Embedding model config ────────────────────────────────────────────────────
EMBEDDING_MODEL = "text-embedding-3-small"
EMBEDDING_DIMS  = 1536

# ── Static knowledge — same content as the old RAG_NAMESPACES dict ────────────
# Structured as {namespace: [{title, content}]} for easy admin management
KNOWLEDGE_SEED: dict[str, list[dict]] = {
    "agent0": [
        {
            "title": "Agent 0 — Founder DNA Overview",
            "content": """Agent 0 is a free 7-minute psychological assessment that produces a Founder DNA Character Document.
It uses 10 scenario questions across 2 levels, calibrated to your startup stage (idea/mvp/traction/seed).
Output includes: archetype, dna_portrait, core_drive, decision_engine, relationship_with_failure,
what_they_optimize_for, the_thing_they_wont_say, famous_mirror, primary_fracture, avoidance_pattern,
strengths, blind_spots, immediate_move, six_month_test, the_question_to_sit_with, investor_lens, brutal_check.
This is a character study, not a performance review — there is NO readiness score.
Voice capture at the end feeds the DNA portrait as a linguistic fingerprint.
Results are saved to the Founder Vault automatically.
Takes approximately 7 minutes. Completely free. No credits required.
Available stages: idea (concept), mvp (prototype live), traction (active users), seed (raising).""",
        },
    ],
    "deck": [
        {
            "title": "Deck Master — Deck Doctor and Deck Architect",
            "content": """Deck Master has two tools:
1. Deck Doctor: upload your existing pitch deck for AI slide-by-slide critique. Returns a scorecard with specific feedback on each slide. Costs 10 credits.
2. Deck Architect: build a pitch deck from scratch using two templates:
   - Classic VC: metrics-first, best for traction-stage founders
   - Story First: narrative-led, best for pre-revenue founders
AI review covers: problem/solution clarity, team slide, traction proof, market sizing, ask clarity.
Deck Architect costs 15 credits per full session.
Both tools auto-read your Founder Vault for context.""",
        },
    ],
    "simulation": [
        {
            "title": "Investor Simulation — A2 Mock VC Meeting",
            "content": """Investor Simulation is a live mock VC meeting where AI plays named investor personas.
Difficulty levels:
- Warm: friendly angel investor, coaching tone
- Sharp: institutional VC, challenging but fair
- Brutal: pre-IPO due diligence intensity, no mercy
Topics covered: problem validation, market size, competitive moat, team credibility, financials, use of funds.
The session records audio, provides a full transcript, score, and specific improvement notes.
Available stages: pre-seed pitch, seed pitch, Series A due diligence.
Cost: 20 credits per full session.""",
        },
    ],
    "investors": [
        {
            "title": "Investor Database — 400+ Active Investors",
            "content": """The Investor Database contains 400+ active investors: VCs, accelerators, angels, government grants.
Each profile includes: check size range, stage focus, geographic focus, portfolio companies, typical diligence process.
Matching filters by: founder DNA archetype, stage, sector, geography.
Hidden Gem filter: shows investors with fewer than 50 active applications in your sector — higher acceptance odds.
CRM tab: track outreach status, add notes, import contacts from CSV.
AI Enrichment: paste a name and firm to get primary contact, scouts, portfolio benchmarks.
The database is focused on African-focused investors but includes global funds that invest in Africa.""",
        },
    ],
    "vault": [
        {
            "title": "Founder Vault — Central Knowledge Base",
            "content": """The Founder Vault is your startup's knowledge base. All AI agents read this context automatically.
Sections:
- Identity: problem statement, solution, stage, sector
- Traction: revenue, active users, growth metrics
- Team: co-founders, key hires, advisors
- Fundraise: raise target, use of funds, current investors
- DNA: your archetype from Agent 0
Files tab: upload pitch deck, financial models, product screenshots.
The fuller your Vault, the more personalised every AI output becomes.
Pre-fills automatically from Agent 0 and your personalization profile.""",
        },
    ],
    "dashboard": [
        {
            "title": "Dashboard — Readiness Overview",
            "content": """The Dashboard is your founder command center.
Shows: module completion status, DNA timeline (past Agent 0 reports with archetype and date).
Top priority card: the single most impactful next step based on your profile completeness.
Articles feed: curated fundraising intelligence and market updates.
Credits balance shown in the navigation bar.
Context Active bar: confirms all agents are reading from your Vault data.""",
        },
    ],
    "toolbox": [
        {
            "title": "Financial Toolbox — 7 Free Calculators",
            "content": """The Agent Toolbox contains 7 financial calculators, all completely free:
1. Runway Calculator: months of cash left given burn rate and current balance
2. Dilution Simulator: equity impact of a new round at different valuations
3. SAFE Calculator: models SAFE note conversion and ownership post-conversion
4. Loan Calculator: amortisation schedule and total interest cost
5. Venture Fund Model: fund economics, carry percentages, LP returns
6. Cap Table: equity ownership waterfall across multiple funding rounds
7. Compare All: side-by-side SAFE vs Loan vs Equity analysis
No credits required for any calculator.""",
        },
    ],
    "pitch": [
        {
            "title": "Pitch Master — A3 Delivery Coach",
            "content": """Pitch Master is an audio pitch delivery coach.
Record yourself pitching and receive feedback on: pace, clarity, confidence, structure.
Scores: structure quality, investor language usage, pause usage, conviction level.
Generates an improved pitch script based on your Vault data.
Cost: 5 credits per session.""",
        },
    ],
    "diy": [
        {
            "title": "DIY King — A4 Prompt Library",
            "content": """DIY King is a curated prompt library for founders using ChatGPT or Claude independently.
Categories: investor email templates, cold outreach scripts, deck copy, term sheet negotiation,
financial model prompts, press release drafts.
Every prompt is pre-tested and tuned specifically for founder fundraising use cases.
Completely free, no credits required.""",
        },
    ],
    "crm": [
        {
            "title": "Investor CRM — Pipeline Tracker",
            "content": """The Investor CRM tracks your full investor outreach pipeline.
Stages: Prospect → Contacted → Meeting → DD (Due Diligence) → Term Sheet → Closed.
AI Enrichment: enter an investor name and firm to pull contact info, fund thesis, recent investments.
Import contacts from CSV or add manually.
Pipeline analytics: response rate, average time to first meeting, stage conversion rates.""",
        },
    ],
    "credits": [
        {
            "title": "Credits System — Pricing and Payment",
            "content": """VenturePrep uses a credit system for premium AI features.
Free features (no credits): Agent 0 Founder DNA, all 7 Toolbox calculators, DIY King prompt library.
Credit costs:
- Deck Doctor (AI review): 10 credits
- Investor Simulation session: 20 credits
- Deck Architect (build from scratch): 15 credits
- Pitch Master session: 5 credits
- AI CRM enrichment: 2 credits per lookup
Payment via Paystack: accepts credit/debit cards, bank transfer, and mobile money (Africa-first).
Credits never expire. No subscription required — pay as you go.""",
        },
    ],
    "advisors": [
        {
            "title": "Expert Advisors — Real Human Experts",
            "content": """The Advisors panel connects you with real human experts: former VCs, CFOs, pitch coaches, market researchers.
Book by the hour or by deliverable.
Advisor types: Pitch Review, Financial Model Review, Investor Introduction facilitation, Market Research.
Pricing uses credits at each advisor's hourly rate (varies by advisor seniority and expertise).""",
        },
    ],
    "general": [
        {
            "title": "VenturePrep Platform Overview",
            "content": """VenturePrep is a full-stack investor-readiness platform built for African and emerging-market founders.
It covers the complete fundraising journey: from founder self-awareness to closed round.
Core AI agents: A0 Founder DNA (free), A1 Deck Master, A2 Investor Simulation, A3 Pitch Master, A4 DIY King.
Financial Toolbox: 7 free calculators covering runway, dilution, SAFE, loans, cap table.
Investor Database: 400+ matched investors with sector, stage, and geography filters.
Founder Vault: centralised knowledge base that grounds all AI agents in your specific startup context.
Recommended first action: complete Agent 0 Founder DNA — it's free, takes 7 minutes, and unlocks full personalisation across the platform.""",
        },
        {
            "title": "Getting Started on VenturePrep",
            "content": """New to VenturePrep? Here is the recommended sequence:
1. Complete Agent 0 Founder DNA (free, 7 min) — understand your archetype and blind spots
2. Fill in your Founder Vault — every AI agent becomes more personalised as you add more context
3. Use Deck Doctor to review your existing pitch deck (10 credits) or Deck Architect to build from scratch (15 credits)
4. Run an Investor Simulation to pressure-test your pitch before real meetings (20 credits)
5. Browse the Investor Database — filter by your stage, sector, and geography
6. Use the CRM to track your outreach pipeline
7. Book an Expert Advisor for bespoke guidance""",
        },
    ],
}


# ── BM25-style keyword scorer (works instantly, no API cost) ─────────────────
import re
from collections import Counter

def _tokenize(text: str) -> list[str]:
    """Lowercase, strip punctuation, split on whitespace."""
    return re.findall(r'\b[a-z]{2,}\b', text.lower())


def _bm25_score(query_tokens: list[str], doc_tokens: list[str], k1: float = 1.5, b: float = 0.75, avg_dl: int = 80) -> float:
    """Simplified BM25 relevance score between query and document tokens."""
    doc_freq = Counter(doc_tokens)
    dl = len(doc_tokens)
    score = 0.0
    for token in query_tokens:
        if token not in doc_freq:
            continue
        tf = doc_freq[token]
        idf = 1.0   # simplified — no corpus-level IDF needed for small KBs
        numerator   = tf * (k1 + 1)
        denominator = tf + k1 * (1 - b + b * dl / max(avg_dl, 1))
        score += idf * numerator / denominator
    return score


# ── Cosine similarity (used when embeddings are available) ───────────────────
def _cosine_similarity(a: list[float], b: list[float]) -> float:
    dot   = sum(x * y for x, y in zip(a, b))
    mag_a = math.sqrt(sum(x * x for x in a))
    mag_b = math.sqrt(sum(y * y for y in b))
    if mag_a == 0 or mag_b == 0:
        return 0.0
    return dot / (mag_a * mag_b)


# ── Embedding (optional upgrade — requires OPENAI_API_KEY with credits) ──────
async def embed_text(text: str) -> list[float] | None:
    """
    Embed a string using OpenAI text-embedding-3-small.
    Returns None on failure — system gracefully falls back to BM25 keyword search.
    To activate: ensure OPENAI_API_KEY has credits at platform.openai.com
    """
    try:
        import openai
        client = openai.AsyncOpenAI(api_key=os.environ.get("OPENAI_API_KEY"))
        response = await client.embeddings.create(
            model=EMBEDDING_MODEL,
            input=text[:8000],
            timeout=3.0,
        )
        return response.data[0].embedding
    except Exception as e:
        logger.debug(f"[RAG] embed_text unavailable (using keyword fallback): {type(e).__name__}")
        return None


# ── Search ────────────────────────────────────────────────────────────────────
async def search_knowledge(
    query: str,
    namespace: str | None = None,
    top_k: int = 4,
    min_score: float = 0.30,
    query_embedding: list[float] | None = None,
) -> list[str]:
    """
    Search knowledge base for chunks relevant to `query`.
    Returns a list of content strings (top_k most similar).
    Falls back to namespace-filtered text search if embeddings unavailable.

    Pass a precomputed `query_embedding` to skip the OpenAI call — callers that
    retry this (e.g. a namespace-filtered search falling back to a general one)
    should embed the query once and reuse it rather than paying for/waiting on
    a second identical embedding call.
    """
    from app.database import AsyncSessionLocal
    from app.models.chat import KnowledgeChunk
    from sqlalchemy import select

    if query_embedding is None:
        query_embedding = await embed_text(query)

    async with AsyncSessionLocal() as db:
        stmt = select(KnowledgeChunk).where(KnowledgeChunk.is_active == True)
        if namespace:
            stmt = stmt.where(KnowledgeChunk.namespace == namespace)
        result = await db.execute(stmt)
        chunks = result.scalars().all()

    if not chunks:
        return []

    # ── Embedding-based search (when available) ──────────────────────────────
    if query_embedding:
        scored: list[tuple[float, str]] = []
        for chunk in chunks:
            if chunk.embedding:
                score = _cosine_similarity(query_embedding, chunk.embedding)
                scored.append((score, chunk.content))

        if scored:
            scored.sort(key=lambda x: x[0], reverse=True)
            return [content for score, content in scored[:top_k] if score >= min_score]

    # ── BM25 keyword search (primary path — no API cost) ─────────────────────
    query_tokens = _tokenize(query)
    if not query_tokens:
        # Return all chunks for this namespace if query is empty/meaningless
        return [c.content for c in chunks[:top_k]]

    bm25_scored: list[tuple[float, str]] = []
    for chunk in chunks:
        doc_tokens = _tokenize(chunk.title + " " + chunk.content)
        score = _bm25_score(query_tokens, doc_tokens)
        if score > 0:
            bm25_scored.append((score, chunk.content))

    bm25_scored.sort(key=lambda x: x[0], reverse=True)

    if bm25_scored:
        return [content for _, content in bm25_scored[:top_k]]

    # ── Last resort: return all chunks from namespace ─────────────────────────
    return [c.content for c in chunks[:top_k]]


# ── Get context by page (replaces old get_rag_context) ────────────────────────
def _page_to_namespace(pathname: str) -> str:
    """Map URL path to knowledge namespace."""
    if "agent0"     in pathname: return "agent0"
    if "deck"       in pathname: return "deck"
    if "simulation" in pathname: return "simulation"
    if "investor"   in pathname: return "investors"
    if "crm"        in pathname: return "crm"
    if "project"    in pathname: return "vault"
    if "dashboard"  in pathname: return "dashboard"
    if "toolbox"    in pathname: return "toolbox"
    if "pitch"      in pathname: return "pitch"
    if "diy"        in pathname: return "diy"
    if "credit"     in pathname: return "credits"
    if "advisor"    in pathname: return "advisors"
    return "general"


async def get_rag_context_for_query(query: str, pathname: str) -> str:
    """
    Primary entry point for chat.py.
    Searches knowledge base with the user's query + page namespace.
    Returns formatted context string to inject into system prompt.
    """
    namespace = _page_to_namespace(pathname)
    query_embedding = await embed_text(query)
    chunks = await search_knowledge(query, namespace=namespace, top_k=4, query_embedding=query_embedding)

    if not chunks:
        # Fallback: search general without namespace filter — reuse the same
        # embedding instead of paying for/waiting on a second OpenAI call.
        chunks = await search_knowledge(query, top_k=3, min_score=0.20, query_embedding=query_embedding)

    if not chunks:
        return "[No specific knowledge retrieved — rely on general platform knowledge]"

    return "\n\n---\n\n".join(chunks)


# ── Seed / import knowledge base ──────────────────────────────────────────────
async def seed_knowledge_base(force_reembed: bool = False) -> dict:
    """
    Populate the knowledge_base table from KNOWLEDGE_SEED.
    Skips chunks that already exist (matched by title).
    Set force_reembed=True to regenerate all embeddings.
    Returns a summary dict.
    """
    from app.database import AsyncSessionLocal
    from app.models.chat import KnowledgeChunk
    from sqlalchemy import select

    inserted = 0
    updated  = 0
    skipped  = 0

    async with AsyncSessionLocal() as db:
        for namespace, items in KNOWLEDGE_SEED.items():
            for item in items:
                # Check if chunk already exists
                result = await db.execute(
                    select(KnowledgeChunk).where(KnowledgeChunk.title == item["title"])
                )
                existing = result.scalar_one_or_none()

                if existing and not force_reembed:
                    skipped += 1
                    continue

                # Generate embedding
                embedding = await embed_text(item["content"])

                if existing and force_reembed:
                    existing.content   = item["content"]
                    existing.embedding = embedding
                    existing.namespace = namespace
                    updated += 1
                else:
                    chunk = KnowledgeChunk(
                        namespace=namespace,
                        title=item["title"],
                        content=item["content"],
                        embedding=embedding,
                        source="seed_script",
                        is_active=True,
                    )
                    db.add(chunk)
                    inserted += 1

        await db.commit()

    logger.info(f"[RAG] Seed complete — inserted={inserted}, updated={updated}, skipped={skipped}")
    return {"inserted": inserted, "updated": updated, "skipped": skipped}


# ── Add a single knowledge chunk (for admin API) ──────────────────────────────
async def add_knowledge_chunk(
    namespace: str,
    title: str,
    content: str,
    tags: list[str] | None = None,
    source: str = "admin_ui",
) -> str:
    """Create a new knowledge chunk with fresh embedding. Returns the new chunk ID."""
    from app.database import AsyncSessionLocal
    from app.models.chat import KnowledgeChunk

    embedding = await embed_text(content)

    async with AsyncSessionLocal() as db:
        chunk = KnowledgeChunk(
            namespace=namespace,
            title=title,
            content=content,
            embedding=embedding,
            tags=tags or [],
            source=source,
            is_active=True,
        )
        db.add(chunk)
        await db.commit()
        await db.refresh(chunk)
        return str(chunk.id)
