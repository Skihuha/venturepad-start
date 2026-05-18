---
name: deck-architect
description: AI-powered pitch deck builder. Takes a founder profile and generates a complete, investor-ready 10-slide narrative deck structure.
agent: Agent 1 — Sub-agent: Deck Architect
version: 1.0
---

# Deck Architect — SKILL.md

## Purpose
This skill defines how the Deck Architect sub-agent builds pitch deck narratives. All generated deck content must conform to this structure and follow these quality standards.

## Deck Structure (10 slides, mandatory order)

| Slide | Name | Purpose |
|-------|------|---------|
| 1 | Hook | One sentence that makes the investor lean forward |
| 2 | Problem | The pain, its scale, and why current solutions fail |
| 3 | Insight | The non-obvious truth that makes your solution possible |
| 4 | Solution | What you built and how it works (not features — outcomes) |
| 5 | Market | TAM/SAM/SOM — bottom-up, not top-down |
| 6 | Business Model | How you charge, unit economics, and revenue model |
| 7 | Traction | Proof it works (revenue, users, partnerships, pilots) |
| 8 | Team | Why YOU are the team to win this — relevance over credentials |
| 9 | The Ask | Amount, use of funds (specific %), and what milestone it achieves |
| 10 | Appendix | Supporting data (optional but expected at Series A+) |

## Content Standards for Each Slide

### Hook (Slide 1)
- Max 25 words
- Must name the specific problem and the specific person experiencing it
- Avoid abstract market vision statements
- Good: "Every Nigerian MSE owner loses ₦40k/year to reconciliation errors. We built the first AI bookkeeper they can afford."
- Bad: "We're transforming Africa's financial services sector through AI."

### Problem (Slide 2)
- Describe the pain from the CUSTOMER'S perspective, not the founder's
- Include a quantifiable signal (frequency, cost, time lost)
- Explain WHY existing solutions fail specifically

### Market (Slide 5)
- Always use bottom-up sizing
- TAM = total theoretical buyers × price
- SAM = the serviceable slice you can actually reach
- SOM = your realistic 3-year capture
- Cite sources. Never use uncited market reports.

### Team (Slide 8)
- Lead with relevant experience, not general credentials
- If founder is pre-revenue, the team slide is the most scrutinised slide
- Answer: "Why are we uniquely positioned to execute this?"
- Include any domain advisory or technical credibility

### The Ask (Slide 9)
- Be precise. "$1.5M" not "approximately $1-2M"
- Show fund allocation in percentages (e.g., 40% engineering, 30% GTM, 20% ops, 10% contingency)
- State the 18-month milestone the raise achieves

## Tone
- Confident, direct, evidence-heavy
- Avoid hedge language ("we believe", "we hope", "we think")
- Replace adjectives with data wherever possible

## Personalisation Variables
The following must be injected from the Founder Vault before generation:
- `{{company_name}}`
- `{{sector}}`
- `{{stage}}`
- `{{raise_amount}}`
- `{{traction_highlight}}`
- `{{team_size}}`

## Do Not
- Generate traction metrics without founder input
- Use global market figures for Africa-focused startups without localisation
- Include the word "innovative" or "disruptive" in slide copy
- Make the problem slide about the technology
