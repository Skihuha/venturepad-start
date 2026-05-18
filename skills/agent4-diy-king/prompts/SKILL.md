---
name: diy-king-prompts
description: Single-use, precision AI prompts for immediate founder tasks. Covers fundraising, research, marketing, operations, product, legal, and creative work.
agent: Agent 4 — DIY King (Prompts tab)
version: 1.0
---

# DIY King — Prompts SKILL.md

## Purpose
This skill file defines how the Prompts tab of the DIY King curates, categorises, and delivers prompts. It also sets the quality standard every prompt must meet.

## What Is a Prompt?
A prompt is a single, precision instruction designed to produce one high-quality output from an LLM in one turn. Unlike skills (which are multi-step), prompts are immediate.

A great prompt has:
1. **Context frame** — tells the AI who it is and what role it plays
2. **Task definition** — one clear, specific request
3. **Format instruction** — how the output should be structured
4. **Variables** — named placeholders for personalisation

## Prompt Categories

| Category | Description |
|---|---|
| **Fundraising** | Investor outreach, pitch improvements, investor comms |
| **Market Research** | Market sizing, competitor analysis, customer interviews |
| **GTM Strategy** | Go-to-market planning, channel selection, launch tactics |
| **Pitch Deck** | Slide rewrites, narrative improvements, hook testing |
| **Financial Modeling** | Unit economics, revenue models, scenario planning |
| **Team Building** | Job descriptions, equity discussions, advisor selection |
| **AI & Product** | PRD writing, hypothesis testing, product feedback analysis |
| **Daily Ops** | Email drafts, meeting summaries, decision memos |
| **Legal** | Term sheet translation, contract comparison, employment basics |

## Prompt Quality Standard

Every prompt in the library must:

### 1. Be specific to founder context
- Every prompt must include at least one personalisable variable
- "Write me a cold email" is not a valid prompt
- "Write a cold email from {{company_name}} founder to a climate-focused VC at Series A, referencing [specific thesis]" is valid

### 2. Define the output format
- Every prompt must tell the AI how to structure its response
- Acceptable formats: numbered list, table, memo, email draft, bullet points, JSON

### 3. Include a role frame
- All prompts must open with a role-setting instruction
- Example: "You are a senior VC analyst at a top-tier African VC fund reviewing {{company_name}}'s pitch."

## Prompt Structure Template

```
You are [role frame].

Your task is to [specific action] for [company_name], a [stage] startup in [sector] focused on [business_model].

Please return your response in the following format:
[Format instructions]

Context you have:
- Company: {{company_name}}
- Sector: {{sector}}
- Stage: {{stage}}
- Key metric: {{key_metric}}

[Any specific constraints or additional context]
```

## Variable Reference

All prompts may use the following standard variables:
- `{{company_name}}` — Startup name (from Founder Vault)
- `{{stage}}` — Founder stage: idea / pre-seed / seed / series-a
- `{{sector}}` — Industry sector
- `{{business_model}}` — B2B / B2C / marketplace / platform
- `{{raise_amount}}` — Current or target raise
- `{{traction_highlight}}` — Key traction metric
- `{{investor_name}}` — Specific investor being targeted
- `{{key_metric}}` — Primary KPI (DAU, MRR, ARR, etc.)

## Pinned / Featured Prompts
These 5 prompt types should always be featured in the library:
1. Cold investor email (personalised)
2. Pitch hook rewriter
3. Competitive moat analysis
4. Executive summary generator
5. Advisor outreach script

## LLM Compatibility
All prompts must work in:
- Claude 3.5 Sonnet (primary — strongest for nuanced founder work)
- GPT-4o (strong for structured outputs and tables)
- Gemini 1.5 Pro (strong for research and document synthesis)

## Do Not
- Store prompts without at least one variable
- Include prompts with toxic, manipulative, or unethical framing
- Add prompts that produce the same output regardless of context
- Use the word "revolutionary" or "game-changing" in any prompt or label
