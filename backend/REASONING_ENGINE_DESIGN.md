# VenturePrep Investor Simulator Engine Audit & Upgrade Plan

## 1. System Audit: Current Deficiencies
The legacy `simulation.py` operates as a basic conversational wrapper around `claude-3-5-sonnet`.
**Identified Gaps:**
- **Zero Active Memory:** It appends history linearly. It cannot systematically remember a claim made in turn 2 to contradict it in turn 6.
- **No Structured Epistemology:** It does not map the founder’s "claims" vs "assumptions".
- **Vague Behavioral Guidance:** It relies on a generic "HOW TO RESPOND" natural language prompt. It fundamentally cannot punish evasion properly.
- **Meaningless Output:** The post-session report is a generic 100-point rubric ("Clarity", "Fundability") rather than a substantive analysis of the founder's thesis.

## 2. Updated Architecture Design
The new Reasoning Engine intercepts every founder turn and runs it through a structured epistemic state machine.

**The State Loop:**
1. **Founder Input:** `T_{n}`
2. **Epistemic Update (LLM Call 1 - Reasoning):** The LLM parses the input against the Prior State (`T_{n-1}`) and extracts updated arrays: `claims`, `assumptions`, `gaps`, `contradictions`.
3. **Decision Function (Code):** Evaluates the updated arrays to determine the Next Strategy (`challenge_contradiction`, `probe_assumption`, `test_specificity`, `log_evasion`, `shift_topic`).
4. **Investor Output (LLM Call 2 - Generation):** The LLM is fed the strategy, the updated thesis, and the persona to generate the specific spoken line.
*(Note for latency: We will merge LLM Call 1 and 2 into a single unified JSON output enforcing Chain-of-Thought).*

## 3. Database Migration 
`simulation_sessions` will be extended with `JSONB` fields.
```sql
ALTER TABLE simulation_sessions ADD COLUMN IF NOT EXISTS reasoning_state JSONB DEFAULT '{}';
ALTER TABLE simulation_sessions ADD COLUMN IF NOT EXISTS claims JSONB DEFAULT '[]';
ALTER TABLE simulation_sessions ADD COLUMN IF NOT EXISTS assumptions JSONB DEFAULT '[]';
ALTER TABLE simulation_sessions ADD COLUMN IF NOT EXISTS gaps JSONB DEFAULT '[]';
ALTER TABLE simulation_sessions ADD COLUMN IF NOT EXISTS risk_flags JSONB DEFAULT '[]';
ALTER TABLE simulation_sessions ADD COLUMN IF NOT EXISTS open_loops JSONB DEFAULT '[]';
```

## 4. Prompt Templates
**The Reasoning Output Template (System):**
```json
{
  "epistemic_updates": {
    "new_claims": [],
    "new_assumptions": [],
    "new_gaps": [],
    "resolved_gaps": [],
    "contradictions": []
  },
  "investor_state": {
    "thesis": "What I currently believe about this business and founder.",
    "confidence_score": 0.0_to_1.0,
    "risk_level": "mild | significant | critical | dealbreaker",
    "risk_rationale": "Why I feel this risk level."
  },
  "decision": {
    "strategy": "probe_assumption | challenge_contradiction | demand_specificity | log_evasion_and_shift | explore_new_risk",
    "target": "The specific claim/gap being targeted."
  },
  "spoken_response": "The actual exact response the investor says out loud."
}
```

## 5. Post-Session Output Plan
The report generates a strict `Investor Investment Memo` format bypassing the generic rubric. 
- Verdict (`Invest` | `Pass` | `Too Early`)
- Core Thesis, Critical Weak Points (Evidenced), Reasonable Doubts, Hidden Assumptions, Avoidance Analysis.

## 6. Testing Strategy
- **Unit Tests:** Direct execution and `assertEqual` on the Reasoning Engine's JSON extraction (verifying it successfully identifies a contradiction like "MRR is 10k" vs "Making 5k a month").
- **Simulation Tests:** Playwright-level or automated script passing pre-defined founder personas ("The Evader", "The Visionary Without Numbers") to ensure the system routes into the `log_evasion_and_shift` strategy automatically.

---
The codebase will now be upgraded to realize this specification.
