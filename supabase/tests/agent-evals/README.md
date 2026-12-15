# Agent quality evals

Golden sets for the agents, run with each agent's own prompts and cleaners
(`supabase/functions/_shared/*-core.ts`):

| Agent | What is checked | Metric |
|-------|-----------------|--------|
| Deck Doctor | Decks with slides we left out on purpose | gaps found in the structure map; issues named in the review |
| Founder DNA | Answer sets with a known raise verdict | verdict, checklist agreement, same result twice (live) |
| Investor Match | Candidates with a known best list | precision of the paid list; nobody outside the sector or region |
| Deal Room | Term sheets with planted traps | terms read right, unusual clauses flagged, no false alarms |

- **CI** (`ci.yml`, every push): `deno test --allow-all --no-check --node-modules-dir=none ../tests/agent-evals/`
  from `supabase/functions`. A stand-in model answers with each case's `stand_in` reply, so
  this checks prompts, cleaners and scoring without network or spend.
- **Nightly** (`agent-evals.yml`): the real model, `run.ts --live`, capped by
  `AGENT_EVAL_MAX_CALLS` (40). Needs the `GROQ_API_KEY_EVAL` secret; skips without it.
  The report (`out/report.md`) is in the run's summary and artifacts.

Add a case to `golden.json` when an agent gets something wrong in real use (anonymised,
synthetic company). Thresholds are in the same file.
