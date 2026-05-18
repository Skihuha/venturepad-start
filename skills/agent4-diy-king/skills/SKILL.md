---
name: diy-king-skills
description: Multi-step structured AI workflows (skills) for founders to execute in Claude, ChatGPT, or Gemini. Each skill delivers a complex founder task through 2-5 AI-powered steps.
agent: Agent 4 — DIY King (Skills tab)
version: 1.0
---

# DIY King — Skills SKILL.md

## Purpose
This skill file defines how the Skills tab of the DIY King should curate, present, and update its workflow library. It also defines the quality standard every skill in the library must meet.

## What Is a Skill?
A skill is a structured, multi-step AI workflow. Each step has:
- A clear label (e.g., "Map your competitive landscape")
- An instruction (what to do in this step)
- A ready-to-paste prompt for Claude, ChatGPT, or Gemini
- An optional "manual step" flag (for tasks that require founder input, not AI)

## Skill Categories

| Category | Focus |
|---|---|
| **Fundraising** | Investor research, pitch narrative, grant writing |
| **Research** | Market intelligence, competitive analysis |
| **Marketing** | Content strategy, brand voice, GTM planning |
| **Operations** | Meeting intelligence, strategic planning, hiring |
| **Product** | Spec writing, hypothesis testing, roadmap prioritisation |
| **Thinking** | Brainstorming, decision frameworks, problem structuring |
| **Legal** | Term sheet analysis, contract review patterns |

## Skill Quality Standard

Every skill in the library must pass the following:

### 1. Specificity
- Prompts must contain at least one named variable (`{{company_name}}`, `{{stage}}`, `{{sector}}`, etc.)
- Generic prompts that produce the same output regardless of founder context are not allowed

### 2. Outcome Clarity
- Every skill must state its outcome in one sentence (e.g., "A ranked list of 20 investor names with LinkedIn URLs and thesis match scores")
- The outcome must be deliverable — something the founder can take to a meeting or share with a co-founder

### 3. Step Completeness
- Each step must be self-contained. A founder should be able to complete it without reading any other step.
- Step 1's output must be explicitly usable in Step 2 (output → input chaining)

### 4. LLM Compatibility
- Every prompt must work in at least: Claude 3.5 Sonnet, GPT-4o, Gemini 1.5 Pro
- Prompts that use platform-specific features (e.g., GPT-4 browsing) must be flagged with a compatibility note

## Prompt Structure Template

```
[CONTEXT]
You are helping a founder at {{stage}} stage in the {{sector}} industry, building {{company_name}}.

[TASK]
[Clear, specific instruction here]

[FORMAT]
Return your response as [format — e.g., a table with columns: Name, URL, Thesis Match, Notes].

[CONSTRAINTS]
- Do not use generic advice that could apply to any company
- Cite sources where possible
- Flag any assumptions you are making
```

## Skill Scoring (Context Matching Algorithm)
Skills are ranked for each founder based on:

| Signal | Weight |
|---|---|
| Stage match | 30% |
| Gap alignment (from Founder DNA) | 35% |
| Industry relevance | 20% |
| Business model match | 15% |

## Update Protocol
- New skills should be added to `skills_engine.py` following the existing schema
- Skills must be reviewed against this SKILL.md before going live
- Deprecated skills (superseded by better ones) should be archived, not deleted

## Do Not
- Include skills that are not specific to founder/startup work
- Include skills where the AI cannot produce a meaningful output without extensive manual setup
- Include skills with more than 6 steps (break them into two linked skills instead)
