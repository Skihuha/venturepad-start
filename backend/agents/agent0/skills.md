# Agent 0 — Skills & Capabilities

## Core Skills

### 1. Founder Archetype Classification
- Maps multi-choice scenario responses to one of six archetypes using weighted scoring
- Uses LLM synthesis (Claude/GPT-4) to generate nuanced archetype descriptions
- Personalises the archetype description based on sector, stage, and founder type

### 2. Readiness Baseline Scoring
- Computes an initial readiness score (0–100) from assessment responses
- Score feeds into the founder's overall dashboard readiness ring
- Broken down into sub-dimensions: vision clarity, execution proof, investor readiness, team story

### 3. Investor Match Profiling
- Identifies investor archetypes (impact-first DFIs, thesis-driven VCs, angel networks)
- Accounts for founder geography, sector, and stage
- Returns a ranked list of investor profile types most likely to convert

### 4. Blind Spot Identification
- Identifies 2–4 areas where the founder's pattern diverges from what investors expect
- Pairs each blind spot with a specific preparation module recommendation

### 5. Structured Report Generation
- Produces a JSON-structured report consumed by the frontend card renderer
- Supports shareable report URLs for distribution

## Inputs
- `session_id`: UUID linking answers to this session
- `answers`: List of `{question_id, choice_id}` pairs
- `founder_context`: Sector, stage, founder_type, country (from founder profile)

## Outputs
```json
{
  "archetype": "The Strategist",
  "archetype_description": "...",
  "strengths": ["...", "..."],
  "blind_spots": ["...", "..."],
  "investor_match": "...",
  "readiness_score": 42,
  "next_modules": ["deck_studio", "simulation"]
}
```

## Trigger Conditions
- Automatically triggered when a founder completes all assessment questions
- Can be re-triggered (new session) to track growth over time
- Dashboard shows the most recent completed report
