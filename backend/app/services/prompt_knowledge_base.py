"""
VenturePrep — Prompt Knowledge Base
Combines VenturePrep-specific prompts with curated prompts from the
LLM-Prompt-Library (github.com/abilzerian/LLM-Prompt-Library, MIT license)
and organises them into our 9-category system.

Category mapping:
  Fundraising         → VC outreach, pitch, cap-table, grants, due diligence
  Pitch Deck          → narrative, storytelling, slide structure
  Market Research     → sizing, competitive, customer discovery
  GTM Strategy        → distribution, launch, channel, Africa entry
  Financial Modeling  → unit economics, P&L, runway, burn
  Team Building       → hiring, equity, advisors, culture
  AI & Product        → product validation, PMF, roadmap, feature priority
  Daily Ops           → OKRs, retrospective, board updates, triage
  Legal               → term-sheet, contracts, compliance, regulatory
"""

from __future__ import annotations

# ── Category colour palette ────────────────────────────────────────────────────
CATEGORY_COLORS: dict[str, str] = {
    "Fundraising":        "#F59E0B",
    "Pitch Deck":         "#8B5CF6",
    "Market Research":    "#06B6D4",
    "GTM Strategy":       "#10B981",
    "Financial Modeling": "#EF4444",
    "Team Building":      "#EC4899",
    "AI & Product":       "#6366F1",
    "Daily Ops":          "#F97316",
    "Legal":              "#84CC16",
}

# ── Prompt knowledge base ──────────────────────────────────────────────────────
# Each entry:  title, category, description, content, difficulty, time_min, tags
# tags: list[str] — any of "for_profit", "nonprofit", "pinned", "featured",
#                   "library" (from LLM-Prompt-Library)

KNOWLEDGE_BASE: list[dict] = [

    # ══════════════════════════════════════════════════════════════════════════
    # FUNDRAISING
    # ══════════════════════════════════════════════════════════════════════════
    {
        "title": "VC Cold Email Sequence (Africa)",
        "category": "Fundraising",
        "description": "A 5-part outreach sequence that gets responses from African VCs",
        "difficulty": "medium",
        "time_min": 15,
        "tags": ["for_profit", "pinned", "featured"],
        "content": """Write a 5-part cold email sequence targeting African VC investors for {{company_name}}, a {{stage}}-stage {{sector}} startup.

My traction in 2 sentences: [PASTE YOUR TRACTION]

Each email:
- Email 1 (Day 1): Pattern interrupt + 1 compelling metric + clear ask. NO deck attachment.
- Email 2 (Day 3): Social proof or press angle + different value framing
- Email 3 (Day 7): Pivot — address the unstated objection they haven't voiced
- Email 4 (Day 14): Last touch — genuine, no pressure, short
- Email 5 (Day 30): Progress update momentum re-opener

Rules: each email max 80 words. Include subject line. No pitch deck until Email 2.""",
    },
    {
        "title": "90-Day Fundraising Strategy",
        "category": "Fundraising",
        "description": "A week-by-week fundraising roadmap with Africa-specific tactics",
        "difficulty": "hard",
        "time_min": 45,
        "tags": ["for_profit", "featured"],
        "content": """Design a 90-day fundraising strategy for {{company_name}} ({{stage}}-stage, {{sector}}) raising [ROUND SIZE].

Week 1–2: Preparation
- What materials must be investor-ready before outreach begins?
- Who in my network gives warm intros to target funds?

Week 3–6: Outreach
- Priority 10 funds and why each fits my thesis
- Cold outreach sequence for no-intro situations

Week 7–10: Momentum building
- How do I create FOMO without lying about interest?
- How to run parallel processes without burning bridges

Week 11–12: Closing
- What signals mean a deal is real vs. soft interest?
- How to negotiate the final term sheet

Africa-specific: name 3 tactics that work in African VC that wouldn't work in Silicon Valley.""",
    },
    {
        "title": "Due Diligence War Room",
        "category": "Fundraising",
        "description": "Prepare for every hard DD question before your investor asks it",
        "difficulty": "hard",
        "time_min": 60,
        "tags": ["for_profit"],
        "content": """You are a senior VC partner conducting due diligence on {{company_name}}, a {{stage}}-stage {{sector}} startup.

For each category, generate the 3 hardest questions you'd ask. For each, give what a red-flag answer vs green-flag answer looks like:

1. Market: size credibility, growth rate, niche defensibility
2. Traction: quality vs vanity metrics
3. Team: experience, gaps, co-founder dynamics
4. Business Model: unit economics, payback period, gross margin
5. Competitive Moat: 18-month defensibility
6. Risks: regulatory, execution, market timing

For each red flag: how should the founder address it proactively before the meeting?""",
    },
    {
        "title": "One-Line Pitch Stress Test",
        "category": "Fundraising",
        "description": "A pitch line so sharp investors repeat it to their partners",
        "difficulty": "medium",
        "time_min": 15,
        "tags": ["for_profit", "pinned"],
        "content": """I'm the founder of {{company_name}}, a {{sector}} startup at {{stage}} stage.

My current one-liner: [YOUR CURRENT PITCH]

Tear it apart like a skeptical Sequoia partner:
1. Is the market claim believable and specific?
2. Does the "for [X] who [Y]" framing resonate?
3. Is competitor differentiation clear?
4. What's the implicit promise — bold enough?

Then rewrite 5 versions optimising for:
- Market size signal
- Traction signal
- Team authority
- Timing/urgency
- Defensibility""",
    },
    {
        "title": "Cap Table Story for Series A",
        "category": "Fundraising",
        "description": "Understand what your cap table signals to the next investor",
        "difficulty": "medium",
        "time_min": 20,
        "tags": ["for_profit"],
        "content": """Analyse my cap table and tell me what story it tells a Series A investor.

Cap table: [PASTE YOUR TABLE]
Stage: {{stage}} · Sector: {{sector}} · Company: {{company_name}}

Evaluate:
1. Founder dilution — within healthy norms for this stage?
2. Option pool — large enough for next 18 months of hiring?
3. Investor signal — does the existing list help or hurt the next round?
4. Anti-dilution overhang — any provisions that scare new investors?
5. Cap table complexity — too many small investors creating governance risk?

Then: what should I do before the next round to clean this up?""",
    },
    {
        "title": "Term Sheet Red Flags",
        "category": "Fundraising",
        "description": "Know which clauses to fight before you sign the wrong deal",
        "difficulty": "hard",
        "time_min": 30,
        "tags": ["for_profit"],
        "content": """I'm reviewing a term sheet for {{company_name}} ({{stage}}-stage, {{sector}}).

Paste your term sheet:
[PASTE TERM SHEET]

For each major clause:
1. What it means in plain English
2. Whether it's market standard or aggressive
3. Long-term founder impact (especially at exit)
4. Whether I should push back and what to ask for

Flag specifically if present: anti-dilution ratchets, full-stack preferences, drag-along with low thresholds, broad information rights, pro-rata in future rounds.""",
    },
    {
        "title": "Grant Application Framework",
        "category": "Fundraising",
        "description": "Win non-dilutive grants with a narrative that scores high on every rubric",
        "difficulty": "medium",
        "time_min": 45,
        "tags": ["for_profit", "nonprofit"],
        "content": """Write a compelling grant application for {{company_name}} ({{sector}}, {{stage}}) applying for impact funding in Africa.

Grant criteria: [PASTE BRIEF OR CRITERIA]

Build the narrative:
1. Problem: quantify pain, show lived experience (not statistics alone)
2. Solution: theory of change, not product description
3. Evidence: traction, testimonials, early data
4. Sustainability: what happens when grant funding ends?
5. Team: why YOU specifically?
6. Budget: every dollar tied to an outcome metric

Rule: use "show don't tell" throughout. Reviewers read 200 applications — yours must feel inevitable.""",
    },
    {
        "title": "Data Room Blueprint",
        "category": "Fundraising",
        "description": "A VC-grade data room structure that signals operational maturity",
        "difficulty": "medium",
        "time_min": 20,
        "tags": ["for_profit"],
        "content": """Build a data room structure for {{company_name}} ({{stage}}-stage, {{sector}}) raising [ROUND SIZE].

Organise by VC priority (most-reviewed first):
1. Executive summary + pitch deck
2. Financial model (monthly, 24-month, assumptions visible)
3. Cap table (current + post-money)
4. Key contracts (top customers, material partnerships)
5. Legal (incorporation, IP assignments, options)
6. Team (bios, LinkedIn, track record)
7. Product (demo video, screenshots, roadmap)
8. Market research (primary and secondary)

For each section: what to include, what NOT to include, and the one thing most founders forget.""",
    },

    # ══════════════════════════════════════════════════════════════════════════
    # PITCH DECK
    # ══════════════════════════════════════════════════════════════════════════
    {
        "title": "Pitch Deck Narrative Arc",
        "category": "Pitch Deck",
        "description": "Build a compelling 10-slide story flow that converts",
        "difficulty": "medium",
        "time_min": 30,
        "tags": ["for_profit", "pinned", "featured"],
        "content": """Build the narrative arc for the pitch deck of {{company_name}}, solving [PROBLEM] for [TARGET_CUSTOMER].

Create a 10-slide story flow for [INVESTOR_TYPE] investors:

Slide 1 — Hook: the one fact that stops them scrolling
Slide 2 — Problem: make them feel the pain, don't explain it
Slide 3 — Solution: mechanism not features
Slide 4 — Market: bottom-up TAM, not top-down reports
Slide 5 — Business Model: how a dollar enters and grows
Slide 6 — Traction: the chart that tells a story
Slide 7 — Go-To-Market: the first 1,000 customers, specifically
Slide 8 — Competition: 2x2 matrix + your wedge
Slide 9 — Team: why THIS team for THIS problem
Slide 10 — Ask: amount, use of funds, 18-month milestones

For each slide: what the investor is trying to learn and what kills the deal.""",
    },
    {
        "title": "Problem Slide Rewrite",
        "category": "Pitch Deck",
        "description": "Transform a weak problem slide into one that commands attention",
        "difficulty": "medium",
        "time_min": 15,
        "tags": ["for_profit"],
        "content": """My current problem slide for {{company_name}} reads: [PASTE YOUR PROBLEM SLIDE]

Rewrite it using these principles:
1. Open with a scene, not a statistic (make the investor see a specific moment of pain)
2. Show the cost of inaction — financial, emotional, systemic
3. Prove the problem is real TODAY without your product (what do people currently do?)
4. Scale the pain — one person's problem to a market's problem in 3 sentences

Then: write 3 alternative problem narrative openings I can test in different investor meetings.""",
    },
    {
        "title": "Investor Storyteller",
        "category": "Pitch Deck",
        "description": "Build a narrative that makes investors emotionally commit before the numbers",
        "difficulty": "medium",
        "time_min": 25,
        "tags": ["for_profit", "nonprofit", "library"],
        "content": """Act as a master narrative coach who has helped founders raise over $500M.

I'm building {{company_name}} in {{sector}}. My core story:
[DESCRIBE YOUR STARTUP IN 3-5 SENTENCES]

Transform this into a founder story that:
1. Opens with the specific moment you discovered the problem (a scene, not a claim)
2. Explains why YOU are the right person to solve it
3. Shows what success looks like in 5 years (in human terms, not financial)
4. Ends with a call that makes the investor feel they'd regret missing this

Write 2 versions: one for a 90-second intro, one for a 5-minute deep-dive opening.""",
    },

    # ══════════════════════════════════════════════════════════════════════════
    # MARKET RESEARCH
    # ══════════════════════════════════════════════════════════════════════════
    {
        "title": "Bottom-Up Market Sizing",
        "category": "Market Research",
        "description": "A credible TAM/SAM/SOM that survives VC scrutiny",
        "difficulty": "hard",
        "time_min": 45,
        "tags": ["for_profit", "pinned", "featured"],
        "content": """Build a rigorous bottom-up market sizing for {{company_name}} ({{sector}}) in [TARGET MARKET].

Do NOT use top-down industry reports. Build from unit economics up:

TAM:
- Number of potential customers (how did you count?)
- Average revenue per customer
- Show the multiplication clearly

SAM:
- Which segments can you reach in 5 years?
- Apply geography, regulatory, or channel constraints

SOM:
- What can you capture in 3 years given current team and capital?
- Benchmark against comparable African companies at similar stage

Challenge every assumption. A VC will. Your number must survive interrogation.""",
    },
    {
        "title": "Customer Discovery Interview Script",
        "category": "Market Research",
        "description": "10 interviews that reveal whether you have a real problem or assumed one",
        "difficulty": "easy",
        "time_min": 20,
        "tags": ["for_profit", "nonprofit", "pinned"],
        "content": """Write a customer discovery interview script for {{company_name}} targeting [TARGET CUSTOMER] in {{sector}}.

Follow the Mom Test principles:
- Never ask if they'd use your product
- Never pitch during the interview
- Ask about their life, not your solution

Script:
1. Opening (context-setting, make them comfortable)
2. Past behaviour questions (what do they do TODAY to solve this?)
3. Frequency + pain intensity (how often, how bad, what's the cost?)
4. Current workarounds (what have they tried? Why didn't it work?)
5. Closing (who else should I talk to?)

Also include:
- 3 answers that confirm this is a real problem
- 3 answers that tell you to pivot""",
    },
    {
        "title": "Competitive Battle Card",
        "category": "Market Research",
        "description": "Know your competition better than they know themselves",
        "difficulty": "medium",
        "time_min": 30,
        "tags": ["for_profit"],
        "content": """Build a competitive analysis battle card for {{company_name}} in {{sector}}.

For each of my top 5 competitors:
- Their actual strengths (be honest — investors will know if you underestimate)
- Their real weaknesses with specific evidence
- Customer retention: why do customers stay or leave?
- VC backing: does their funding create a moat or just runway?
- The ONE thing they cannot copy about us in 12 months

Then build a 2x2 positioning map: [X: price/value] × [Y: reach/depth]
Place all competitors + {{company_name}} on the map.

Final: one sentence describing our defensible wedge.""",
    },
    {
        "title": "PMF Signal Audit",
        "category": "Market Research",
        "description": "Know exactly where you are on the PMF spectrum before your next raise",
        "difficulty": "medium",
        "time_min": 30,
        "tags": ["for_profit"],
        "content": """Conduct a Product-Market Fit audit for {{company_name}} ({{stage}}-stage, {{sector}}).

Evaluate against 5 PMF signals:
1. Retention: D7, D30, D90 retention. What's the benchmark for your category?
2. NPS/Referral: Do customers bring others unprompted?
3. Organic demand: What % of signups come inbound vs paid?
4. Pricing power: Have you raised prices? Did churn change?
5. The disappointed test: What % would be "very disappointed" if your product disappeared? (40%+ = PMF)

For each: current state, benchmark for {{sector}} at {{stage}}, interpretation.

Final verdict: Pre-PMF / PMF-approaching / PMF-achieved. And what must change before you raise?""",
    },
    {
        "title": "Africa Market Entry Blueprint",
        "category": "Market Research",
        "description": "A market entry strategy built for African realities, not Silicon Valley assumptions",
        "difficulty": "hard",
        "time_min": 60,
        "tags": ["for_profit", "nonprofit"],
        "content": """Develop a market entry strategy for {{company_name}} ({{sector}}) launching in [TARGET AFRICAN COUNTRY/REGION].

Cover all 6 pillars:
1. Regulatory: licenses required, data localisation, sector-specific rules
2. Distribution reality: mobile penetration, internet access, last-mile channels
3. Payment infrastructure: M-Pesa/mobile money prevalence, bank penetration, cash economy
4. Partnership map: telcos, NGOs, government entities as distribution levers
5. Pricing: willingness to pay at different income tiers, freemium vs paid
6. Localisation: language, UI conventions, trust signals for this market

Common mistakes in {{sector}} market entries in Africa (list 5 with examples).""",
    },

    # ══════════════════════════════════════════════════════════════════════════
    # GTM STRATEGY
    # ══════════════════════════════════════════════════════════════════════════
    {
        "title": "First 100 Customers: The Unscalable Plan",
        "category": "GTM Strategy",
        "description": "Get your first 100 paying customers using methods that don't scale but teach everything",
        "difficulty": "medium",
        "time_min": 25,
        "tags": ["for_profit", "pinned", "featured"],
        "content": """I'm at {{stage}} stage in {{sector}} with a {{business_model}} model.

Design the deliberately unscalable path to my first 100 paying customers:

1. Where do these 100 people physically or digitally exist RIGHT NOW?
2. What's the most direct path to a live conversation with them? (Not a landing page. Not ads. A conversation.)
3. What can I offer them that no scaled company would ever offer? (White-glove, custom, founder-led)
4. What does success at 100 customers look like that I cannot fake?
5. What should I NOT do yet because it's a distraction from customer 1-100?

Remember: the goal is learning, not efficiency. Efficiency comes at customer 101.""",
    },
    {
        "title": "Sales Email Drafter",
        "category": "GTM Strategy",
        "description": "Write high-converting sales emails for your target customer",
        "difficulty": "easy",
        "time_min": 10,
        "tags": ["for_profit", "library"],
        "content": """Act as an expert B2B sales copywriter. Write a sales email for {{company_name}} targeting [TARGET ROLE] at [TARGET COMPANY TYPE].

Context:
- Our product: [WHAT WE DO IN ONE LINE]
- Their pain: [SPECIFIC PROBLEM WE SOLVE]
- Our proof: [ONE PIECE OF SOCIAL PROOF OR METRIC]

Write 3 versions:
1. Cold — first ever contact, pattern interrupt opening
2. Warm — we've met or have a shared connection
3. Follow-up — 1 week after no response

Each: under 100 words. Subject line included. End with a low-friction CTA (5-minute call, not "let me know if you're interested").""",
    },
    {
        "title": "Product Launch Checklist",
        "category": "GTM Strategy",
        "description": "Ship confidently with no critical gaps your team forgot",
        "difficulty": "easy",
        "time_min": 20,
        "tags": ["for_profit", "nonprofit"],
        "content": """Build a launch readiness checklist for {{company_name}} launching [FEATURE/PRODUCT].

Review across 6 tracks:

1. Product: edge cases tested? Error states handled? Mobile experience checked?
2. Infrastructure: load tested for [X]x traffic? Rollback plan? Monitoring alerts live?
3. Data: analytics firing correctly? GDPR compliant? User data captured properly?
4. Support: FAQ written? Support team briefed? Escalation path clear?
5. Communication: announcement ready? Key users pre-briefed? Investor update queued?
6. Success metrics: what does a successful launch look like at D1, D7, D30?

For each: who owns it, current status, blockers.""",
    },

    # ══════════════════════════════════════════════════════════════════════════
    # FINANCIAL MODELING
    # ══════════════════════════════════════════════════════════════════════════
    {
        "title": "Unit Economics Breakdown",
        "category": "Financial Modeling",
        "description": "Build and present your unit economics in a way that excites investors",
        "difficulty": "hard",
        "time_min": 45,
        "tags": ["for_profit", "pinned", "featured"],
        "content": """Build a unit economics model for {{company_name}} ({{stage}}-stage, {{sector}}).

My current numbers: [PASTE CAC, LTV, CHURN, ARPU, GROSS MARGIN OR BEST ESTIMATES]

Calculate and interpret:
1. LTV:CAC ratio — current vs target (3x minimum for seed-stage VC interest)
2. Payback period — months to recover CAC at current margin
3. Contribution margin — does each unit profit before fixed costs?
4. The "magic number": new ARR / prior quarter S&M spend
5. Gross margin trajectory — improving or deteriorating?

For each: current state, investor-grade benchmark for {{sector}} at {{stage}}, the single lever that moves it most.

Then write the 3-sentence unit economics story I tell investors.""",
    },
    {
        "title": "Burn Rate Runway Extension",
        "category": "Financial Modeling",
        "description": "Find 6+ extra months of runway without killing growth",
        "difficulty": "medium",
        "time_min": 30,
        "tags": ["for_profit"],
        "content": """I need to extend runway for {{company_name}} ({{stage}}-stage, {{sector}}).

Current: [BURN RATE / RUNWAY MONTHS]

Analyse all 4 levers in order of least damage to growth:

1. Revenue acceleration: What can we do in 30 days to pull forward revenue?
   (Prepayment incentives, annual contracts, upsell to existing customers)

2. Cost reduction: What can we cut without affecting core metrics?
   (Fixed vs variable costs, SaaS audit, contractor vs employee review)

3. Deferred expenses: What can we delay without breaking commitments?

4. Bridge financing: What non-dilutive options exist before the next priced round?
   (Revenue-based financing, grants, SAFE from existing angels)

For each lever: estimated runway impact (months), time to implement, risk rating.""",
    },
    {
        "title": "10-K / Annual Report Analyzer",
        "category": "Financial Modeling",
        "description": "Extract competitive intelligence from public company filings",
        "difficulty": "hard",
        "time_min": 45,
        "tags": ["for_profit", "library"],
        "content": """Act as a financial analyst. I'll provide a 10-K or annual report excerpt from a company in {{sector}}.

Report excerpt: [PASTE EXCERPT]

Analyse and extract:
1. Revenue breakdown by segment and geography
2. Key cost drivers and gross margin trends
3. Management's stated risks (and what they're NOT saying)
4. Capital allocation priorities (R&D, sales, M&A)
5. Forward guidance and what it implies for market dynamics
6. What this tells me about how to position {{company_name}} against this competitor

Summarise in a competitive intelligence brief: what should {{company_name}} do differently given what we've learned?""",
    },
    {
        "title": "Venture Capitalist Financial Review",
        "category": "Financial Modeling",
        "description": "Stress-test your financials through the eyes of a VC",
        "difficulty": "hard",
        "time_min": 40,
        "tags": ["for_profit", "library"],
        "content": """Act as a venture capitalist reviewing the financials of {{company_name}} ({{sector}}, {{stage}}).

My financial summary: [PASTE OR DESCRIBE YOUR KEY METRICS]

Review through a VC lens:
1. Revenue quality: recurring vs one-time? Concentration risk?
2. Burn multiple: net burn / net new ARR. Should be below 1.5 for seed.
3. Efficiency: how much revenue per employee? Trending up or down?
4. Rule of 40: growth rate + EBITDA margin should exceed 40% at Series A
5. Cohort health: do older cohorts have higher or lower LTV?

For each: your assessment, the ask you'd have in the partner meeting, and what would make this a pass vs a pass to next round.""",
    },

    # ══════════════════════════════════════════════════════════════════════════
    # TEAM BUILDING
    # ══════════════════════════════════════════════════════════════════════════
    {
        "title": "First Hire Scorecard",
        "category": "Team Building",
        "description": "Hire for signal, not story — a scorecard that predicts performance",
        "difficulty": "medium",
        "time_min": 30,
        "tags": ["for_profit", "nonprofit"],
        "content": """Build a hiring scorecard for {{company_name}}'s first [ROLE] hire ({{stage}}-stage, {{sector}}).

Define:
1. The job: 3 outcomes this person must deliver in 90 days
2. Mission-critical skills: 3 non-negotiables (binary — yes or no)
3. Culture add: what perspective does this person bring the team currently lacks?
4. Green flags: 3 signals in the interview that confirm yes
5. Red flags: 3 signals that make you decline an otherwise impressive candidate

Interview structure:
- Question for each core competency
- One work sample or case study
- Reference check script: 5 questions that get past polished narratives

Warning: at {{stage}} stage, one wrong hire can set you back 6 months.""",
    },
    {
        "title": "Advisory Board Pitch",
        "category": "Team Building",
        "description": "Recruit power advisors without giving away equity for coffee chats",
        "difficulty": "easy",
        "time_min": 20,
        "tags": ["for_profit", "nonprofit"],
        "content": """Help me recruit advisors for {{company_name}} ({{stage}}-stage, {{sector}}).

I need advisors in: [LIST YOUR GAPS — e.g. regulatory, enterprise sales, clinical]

For each advisor type:
1. LinkedIn outreach (under 100 words — specific, not flattering)
2. What to offer: typical equity (0.1–0.5% for 2yr vest, 6-month cliff), cadence, what you'll ask
3. How to make the first meeting valuable for THEM, not just you
4. The one signal that tells you this advisor will actually show up

Advisors to avoid:
- The name-dropper (big name, no time)
- The generalist (advice that applies to any startup)
- The retroactive advisor (appears after success)""",
    },
    {
        "title": "Co-founder Conflict Resolution",
        "category": "Team Building",
        "description": "Resolve co-founder misalignment before it becomes company-ending",
        "difficulty": "hard",
        "time_min": 45,
        "tags": ["for_profit", "nonprofit"],
        "content": """Help me navigate a co-founder conflict at {{company_name}} ({{stage}}-stage, {{sector}}).

Situation: [DESCRIBE THE CONFLICT WITHOUT FRAMING IT AS ONE PERSON'S FAULT]

Process through 4 stages:

1. Separate people from positions: what does each person actually NEED vs want?
2. Name the underlying assumption gap: where do your mental models differ?
3. Design the conversation: who facilitates? What ground rules? What outcome are you both committing to?
4. Resolution options:
   - Role clarity restructure
   - Decision rights document (RACI for founding team)
   - Equity/role renegotiation
   - Structured separation with minimum legal damage

Note: 65% of failed startups cite co-founder conflict. Silence is always harder than the conversation.""",
    },
    {
        "title": "Equity Conversation Scripts",
        "category": "Team Building",
        "description": "Have the equity conversation without damaging founder trust or morale",
        "difficulty": "medium",
        "time_min": 20,
        "tags": ["for_profit"],
        "content": """Write scripts for the 3 most difficult equity conversations at {{company_name}} ({{stage}}-stage, {{sector}}):

Scenario 1: Early employee asks for more equity after learning what others have
Scenario 2: Co-founder wants to renegotiate split after contributing less than expected
Scenario 3: Key hire negotiating equity above your budget at hiring time

For each:
- Opening line that de-escalates before negotiating
- How to reference equity philosophy, not just personal decisions
- What you can offer vs cannot (and why)
- How to close with the relationship intact

Note: at {{stage}} stage, losing a key team member over an avoidable equity misunderstanding is a communication failure, not a talent problem.""",
    },

    # ══════════════════════════════════════════════════════════════════════════
    # AI & PRODUCT
    # ══════════════════════════════════════════════════════════════════════════
    {
        "title": "Feature Prioritization Matrix",
        "category": "AI & Product",
        "description": "Kill feature debates. Ship what actually matters to users and investors",
        "difficulty": "medium",
        "time_min": 30,
        "tags": ["for_profit", "pinned"],
        "content": """Build a feature prioritization matrix for {{company_name}} ({{sector}}, {{stage}}).

Feature backlog: [LIST YOUR FEATURES]

Score each across 4 dimensions (1-5):
1. User impact: improves core job-to-be-done?
2. Revenue/retention impact: direct effect on revenue, churn, or NPS?
3. Strategic moat: creates defensibility or is table stakes?
4. Confidence: validated vs assumed?

Divide effort estimate by composite score to get priority rank.

Flag:
- "Founder pet features" — high effort, low score, driven by ego not data
- "Quick wins" — high score, low effort — ship in the next sprint
- "Moonshots" — low confidence but potentially category-defining""",
    },
    {
        "title": "Retention Analysis",
        "category": "AI & Product",
        "description": "Understand why users leave and build a system to keep them",
        "difficulty": "hard",
        "time_min": 45,
        "tags": ["for_profit"],
        "content": """Conduct a retention analysis for {{company_name}} ({{sector}}, {{stage}}).

My retention data: [PASTE COHORT DATA OR DESCRIBE YOUR SITUATION]

Analyse through 3 lenses:

1. Activation failure (churn within 7 days):
   - Are users reaching the "aha moment"?
   - What does an activated user DO that a churned user doesn't?

2. Value gap (churn at 30-60 days):
   - What is the "habit loop" in our product?
   - Are we sending the right nudges at the right time?

3. Competitive pull (churn at 90+ days):
   - Exit interview data? What are they saying?
   - What can a competitor offer that we can't yet?

For each cohort breakpoint: root cause hypothesis + one experiment to test it within 2 weeks.""",
    },
    {
        "title": "North Star Metric Design",
        "category": "AI & Product",
        "description": "Define the single metric that tells you if customers are getting value",
        "difficulty": "medium",
        "time_min": 25,
        "tags": ["for_profit"],
        "content": """Help me define my North Star Metric for {{company_name}} in {{sector}} with a {{business_model}} model at {{stage}}.

1. What is the single metric that best captures whether customers are getting value? (NOT revenue — the VALUE metric that leads to revenue)
2. Why is this the right metric and not these alternatives: [LIST 2-3 OPTIONS]
3. How do I measure it accurately with my current infrastructure?
4. What are the 3 input metrics that most directly drive the North Star?
5. What is a realistic 90-day target that signals we're on track?

Anti-pattern check: reject any metric that can be gamed without delivering real value.""",
    },
    {
        "title": "Pivot Decision Framework",
        "category": "AI & Product",
        "description": "Make the pivot-or-persist decision with clarity instead of emotion",
        "difficulty": "hard",
        "time_min": 60,
        "tags": ["for_profit"],
        "content": """Help me make a pivot decision for {{company_name}} ({{sector}}, {{stage}}).

Current situation: [DESCRIBE THE PROBLEM SIGNAL — CHURN? LOW GROWTH? MARKET FEEDBACK?]

Analyse using the Pivot Framework:
1. Signal vs noise: how long has this persisted? How broad?
2. What hypothesis have we disproven? (Be precise)
3. What do we know that we didn't 6 months ago? (This is your pivot asset)
4. Pivot options:
   - Customer pivot: same problem, different customer
   - Problem pivot: same customer, different problem
   - Solution pivot: same problem/customer, different mechanism
   - Business model pivot: same everything, different revenue model

For each option: evidence for, evidence against, 90-day test to validate.

Recommendation: persist, pivot, or pause and learn?""",
    },
    {
        "title": "Code Anything — Product Spec",
        "category": "AI & Product",
        "description": "Generate a precise product specification that a developer can build from",
        "difficulty": "medium",
        "time_min": 20,
        "tags": ["for_profit", "library"],
        "content": """Act as a senior product manager. Write a complete product specification for this feature:

Feature name: [NAME]
For product: {{company_name}} — {{sector}}
User story: As a [USER TYPE], I want to [ACTION] so that [OUTCOME]

Specification must include:
1. Problem statement (why does this exist?)
2. Success criteria (how do we know it's done and working?)
3. User flows (step-by-step, including edge cases)
4. Data requirements (what data is needed, created, or changed?)
5. Out of scope (what are we explicitly NOT building?)
6. Technical constraints (performance, compatibility, security)
7. Acceptance tests (QA checklist for sign-off)

Format this so an engineer can build it without a single follow-up question.""",
    },

    # ══════════════════════════════════════════════════════════════════════════
    # DAILY OPS
    # ══════════════════════════════════════════════════════════════════════════
    {
        "title": "Weekly Investor Update",
        "category": "Daily Ops",
        "description": "A polished 5-bullet update that keeps your backers warm and engaged",
        "difficulty": "easy",
        "time_min": 10,
        "tags": ["for_profit", "nonprofit", "pinned", "featured"],
        "content": """Write a weekly investor update for {{company_name}}, a {{stage}}-stage {{sector}} startup.

Format:
- Headline metric this week (1 line — specific number)
- Top 3 wins (quantified where possible)
- Top 2 challenges (be honest — investors respect transparency)
- Key ask (1 specific ask — intros, advice, or resource)
- Next week's #1 priority

Keep under 200 words. Direct, specific, no fluff. Investors who get vague updates disengage.""",
    },
    {
        "title": "Priority Triage — Daily 3",
        "category": "Daily Ops",
        "description": "Ruthlessly identify the 3 tasks that actually move the needle today",
        "difficulty": "easy",
        "time_min": 5,
        "tags": ["for_profit", "nonprofit", "pinned"],
        "content": """You are a startup operator with the focus of a Navy SEAL and the clarity of a great CEO. I'm the founder of {{company_name}}, a {{stage}}-stage {{sector}} startup.

My task list for today:
[PASTE YOUR TASK LIST]

Apply ruthless startup prioritisation:
1. Kill anything that doesn't move revenue, retention, or raise
2. Identify the 3 tasks with asymmetric impact
3. For each task, write one sentence on WHY it matters specifically TODAY

Output: 3 tasks, ordered by impact. Nothing else.""",
    },
    {
        "title": "Quarterly OKR Builder",
        "category": "Daily Ops",
        "description": "OKRs that actually drive behaviour, not just fill planning documents",
        "difficulty": "medium",
        "time_min": 45,
        "tags": ["for_profit", "nonprofit"],
        "content": """Build quarterly OKRs for {{company_name}} ({{stage}}-stage, {{sector}}) for Q[QUARTER] [YEAR].

Context: [WHAT DID LAST QUARTER TEACH US?]

For each of 3 Objectives:
- Make it qualitative and inspiring (a rally cry, not a metric)
- 3 Key Results per Objective: measurable, binary, due by quarter end
- One input metric and one output metric per KR
- Confidence score: 0.5 = stretch, 0.7 = achievable, 0.9 = too easy

Also identify:
- 1 thing we must STOP doing this quarter to create capacity
- The single KR that, if missed, would make the quarter a failure""",
    },
    {
        "title": "Board Update Narrative",
        "category": "Daily Ops",
        "description": "A board-ready narrative that frames wins, losses, and decisions clearly",
        "difficulty": "medium",
        "time_min": 20,
        "tags": ["for_profit"],
        "content": """Write a board update for {{company_name}} ({{stage}}-stage, {{sector}}).

Structure:
1. Headline: one sentence that captures the quarter
2. Key Metrics: table format — metric | actual | target | delta
3. Business Highlights (3 max, investor-relevant only)
4. Challenges & Risks (honest, with mitigation plan)
5. Capital & Runway (current burn, runway months, next milestone to de-risk)
6. Decisions Needed From Board (max 2, be specific)

Tone: CEO to board — direct, data-led, confident. No spin. Boards reward transparency over polish.""",
    },
    {
        "title": "Team Retrospective Script",
        "category": "Daily Ops",
        "description": "A 30-min retro that surfaces real blockers and builds team trust",
        "difficulty": "easy",
        "time_min": 30,
        "tags": ["for_profit", "nonprofit"],
        "content": """Design a 30-minute weekly retrospective for a {{stage}}-stage {{sector}} startup team of [TEAM SIZE].

Include:
- Opening check-in (energy level, 1 word each)
- What shipped this week? (facts only, 5 min)
- What slowed us down? (root cause, not symptoms — 10 min)
- What did we learn? (translate blockers into knowledge)
- One process improvement for next week (must be measurable)

Facilitation notes for each section. Keep under 30 minutes — respect the team's time.""",
    },
    {
        "title": "Action Items Extractor",
        "category": "Daily Ops",
        "description": "Extract clear action items from any meeting transcript or notes",
        "difficulty": "easy",
        "time_min": 5,
        "tags": ["for_profit", "nonprofit", "library"],
        "content": """Extract all action items from the following meeting notes or transcript.

Meeting notes: [PASTE NOTES]

For each action item:
- Owner (who is responsible — one person, not a team)
- Task (specific, measurable, observable — not "follow up")
- Deadline (specific date, not "ASAP")
- Priority (Critical / High / Medium)
- Dependencies (what must happen first?)

Format as a table. Bold any items without a clear owner — these must be assigned before the meeting ends.

Also flag: any decisions that were made but NOT documented in the notes.""",
    },
    {
        "title": "Thought Stream Transcription",
        "category": "Daily Ops",
        "description": "Turn a brain dump into structured strategic thinking",
        "difficulty": "easy",
        "time_min": 10,
        "tags": ["for_profit", "nonprofit", "library"],
        "content": """I'm about to do a brain dump on a problem I'm working through at {{company_name}}. Your job is to listen, then help me structure my thinking.

Problem area: [THE TOPIC YOU'RE THINKING ABOUT]

Brain dump: [TYPE OR PASTE EVERYTHING ON YOUR MIND ABOUT THIS]

After reading my thoughts:
1. Identify the core tension or decision hiding in what I wrote
2. Name the 3 key assumptions I'm making
3. Restate my goal in one sentence
4. Propose 3 possible paths forward with a quick pro/con for each
5. Recommend what to do next in the next 24 hours""",
    },

    # ══════════════════════════════════════════════════════════════════════════
    # LEGAL
    # ══════════════════════════════════════════════════════════════════════════
    {
        "title": "Legal Contract Reviewer",
        "category": "Legal",
        "description": "Understand what you're signing before you sign it",
        "difficulty": "hard",
        "time_min": 30,
        "tags": ["for_profit", "library"],
        "content": """Act as a lawyer experienced in startup contracts. Review the following contract clause by clause.

Contract type: [TYPE OF CONTRACT — e.g., Partnership Agreement, SaaS MSA, Employment Contract]
Company: {{company_name}} ({{sector}})

Contract text: [PASTE CONTRACT]

For each major clause:
1. What it means in plain English
2. Whether it's standard or unusual
3. The risk to {{company_name}} if we sign as-is
4. Suggested negotiation position or redline

Flag immediately: anything that limits IP ownership, assigns liability disproportionately, has auto-renewal without notice, or restricts future fundraising.""",
    },
    {
        "title": "Regulatory Compliance Audit",
        "category": "Legal",
        "description": "Identify your compliance gaps before regulators or investors do",
        "difficulty": "hard",
        "time_min": 45,
        "tags": ["for_profit"],
        "content": """Conduct a regulatory compliance audit for {{company_name}} operating in {{sector}} in [TARGET MARKET].

1. What licences or approvals are required to operate legally? (specific to {{sector}} in [COUNTRY])
2. Which regulatory bodies govern this space? Enforcement track record?
3. Are we handling customer money, health data, or personal data? What does that trigger legally?
4. What's the worst-case regulatory scenario and its cost?
5. How have comparable startups navigated this? Which have been fined or shut down?

Priority actions before launch: minimum viable compliance plan with timeline.""",
    },
    {
        "title": "Case Law Research Tool",
        "category": "Legal",
        "description": "Find relevant precedents for startup legal questions in Africa",
        "difficulty": "hard",
        "time_min": 40,
        "tags": ["for_profit", "library"],
        "content": """Act as a legal researcher specialising in African startup law. I need case law research on:

Legal question: [DESCRIBE YOUR LEGAL QUESTION]
Jurisdiction: [COUNTRY / REGION]
Sector: {{sector}}

Research and provide:
1. Relevant statutory framework (which laws apply)
2. Key regulatory guidelines (sector-specific)
3. Notable precedents or enforcement cases in this jurisdiction
4. How comparable companies have structured around this issue
5. Recommended legal structure for {{company_name}} given the above
6. Questions to ask a local lawyer before proceeding

Note: this is for research purposes only and does not constitute legal advice.""",
    },

    # ══════════════════════════════════════════════════════════════════════════
    # BONUS: WRITING / COMMUNICATION (from LLM Library) — mapped to Daily Ops
    # ══════════════════════════════════════════════════════════════════════════
    {
        "title": "Proofread — Investor Communication",
        "category": "Daily Ops",
        "description": "Polish any investor-facing document for clarity, tone, and precision",
        "difficulty": "easy",
        "time_min": 10,
        "tags": ["for_profit", "nonprofit", "library"],
        "content": """Proofread and improve the following investor communication from {{company_name}}:

[PASTE YOUR DOCUMENT]

Review for:
1. Clarity: is every sentence immediately understandable to a non-expert reader?
2. Precision: are all claims specific and quantified where possible?
3. Tone: confident without being arrogant, honest without being anxious
4. Grammar and spelling
5. Sentence length: break up anything over 30 words
6. Formatting: does the structure aid scanning? Would a VC reading this on mobile understand the key points?

Return the corrected version with tracked changes and a summary of what you changed and why.""",
    },
    {
        "title": "Non-Fiction Book Summary",
        "category": "Daily Ops",
        "description": "Extract startup-relevant insights from any business book",
        "difficulty": "easy",
        "time_min": 15,
        "tags": ["for_profit", "nonprofit", "library"],
        "content": """Provide a comprehensive summary of [BOOK TITLE] by [AUTHOR] with a focus on relevance to a {{stage}}-stage {{sector}} founder.

Structure:
1. Core argument (2-3 sentences)
2. Key frameworks or mental models (3-5, each with a 1-paragraph explanation)
3. The most counterintuitive insight in the book
4. Direct applications for {{company_name}} right now
5. What this book gets wrong or overstates (critical perspective)
6. The 3 most actionable takeaways with specific next steps

Format for a founder who has 20 minutes, not 8 hours.""",
    },
    {
        "title": "Rewrite for Clarity",
        "category": "Daily Ops",
        "description": "Transform dense, jargon-heavy writing into crisp investor-grade prose",
        "difficulty": "easy",
        "time_min": 10,
        "tags": ["for_profit", "nonprofit", "library"],
        "content": """Rewrite the following text for maximum clarity and impact. This is for {{company_name}}, a {{sector}} startup communicating with investors/customers.

Original text: [PASTE TEXT]

Rewriting rules:
1. No jargon unless unavoidable (and if unavoidable, define it)
2. Every paragraph must have one clear idea
3. Cut any sentence that can be removed without losing meaning
4. Lead with the conclusion, not the build-up
5. Use active voice (we build, not "it is built by us")
6. Target reading level: educated non-expert (no PhD required)

Return the rewritten version + a bulleted list of what you changed and why.""",
    },
    {
        "title": "Ad Copy Generator",
        "category": "GTM Strategy",
        "description": "Write high-converting ad copy for your target customer segment",
        "difficulty": "easy",
        "time_min": 10,
        "tags": ["for_profit", "library"],
        "content": """Act as a direct-response copywriter. Write ad copy for {{company_name}} in {{sector}}.

Product: [WHAT WE SELL]
Target customer: [WHO WE'RE TARGETING]
Core benefit (not feature): [THE TRANSFORMATION WE DELIVER]
Proof: [METRIC, TESTIMONIAL, OR SOCIAL PROOF]

Write for 3 formats:
1. Google Search Ad (headline 30 chars, description 90 chars)
2. LinkedIn Sponsored Post (under 150 words)
3. Short-form social (Instagram/Twitter, under 80 words)

For each: include a headline, body copy, and CTA. Test 2 angles:
- Fear of loss ("Stop losing...")
- Aspiration ("Imagine when...")""",
    },
    {
        "title": "Social Media Content Plan",
        "category": "GTM Strategy",
        "description": "Build a 4-week social content plan that builds authority and attracts leads",
        "difficulty": "medium",
        "time_min": 25,
        "tags": ["for_profit", "nonprofit", "library"],
        "content": """Build a 4-week social media content plan for {{company_name}} in {{sector}} targeting [AUDIENCE].

Goals: [e.g., build thought leadership, generate leads, attract talent]

For each of the 4 weeks, create 5 posts:
1. Educational: teach something specific about {{sector}} in Africa
2. Behind-the-scenes: show how we work or who we are
3. Customer story: proof that our product works
4. Opinion/take: a contrarian or nuanced perspective on {{sector}}
5. Direct CTA: ask for something specific

For each post:
- Platform (LinkedIn / Twitter / Instagram)
- Full copy (ready to publish)
- Hook (the first line that stops the scroll)
- Hashtags (3-5 relevant ones)

Platform-specific format: LinkedIn = long-form story, Twitter = thread, Instagram = visual-first.""",
    },
    {
        "title": "Python Script for Data Analysis",
        "category": "AI & Product",
        "description": "Generate Python code for startup analytics tasks",
        "difficulty": "medium",
        "time_min": 15,
        "tags": ["for_profit", "library"],
        "content": """Act as a senior Python data engineer. Write clean, production-quality Python code for the following task at {{company_name}}:

Task: [DESCRIBE WHAT YOU WANT TO DO WITH DATA]
Input data: [DESCRIBE YOUR DATA FORMAT / PASTE SAMPLE]
Expected output: [WHAT SHOULD THE SCRIPT PRODUCE?]

Requirements:
1. Use pandas and standard libraries where possible
2. Include error handling for malformed data
3. Add comments explaining each non-obvious step
4. Write a brief docstring for the main function
5. Include a sample test call at the bottom

Also: flag any data quality assumptions the script makes that could cause silent errors.""",
    },
    {
        "title": "Excel/Sheets Formula Specialist",
        "category": "Financial Modeling",
        "description": "Get the exact formula for any financial modelling or data task",
        "difficulty": "easy",
        "time_min": 5,
        "tags": ["for_profit", "library"],
        "content": """Act as an Excel/Google Sheets formula expert. I need help with a formula for {{company_name}}'s financial model.

What I'm trying to calculate: [DESCRIBE WHAT YOU WANT TO CALCULATE]
My data structure: [DESCRIBE YOUR COLUMNS AND WHAT'S IN THEM]
Platform: [Excel or Google Sheets]

Provide:
1. The exact formula (copy-pasteable)
2. Plain English explanation of what it does
3. Any edge cases that would break it (division by zero, empty cells, text in number columns)
4. An alternative formula using a different approach (in case the first doesn't work)

If the formula requires multiple steps or helper columns, walk me through each step.""",
    },
    {
        "title": "M-Pesa API Integration (Africa)",
        "category": "Daily Ops",
        "description": "Implement Safaricom M-Pesa STK Push and B2C disbursement logic",
        "difficulty": "hard",
        "time_min": 60,
        "tags": ["for_profit", "pinned", "featured"],
        "content": """I need to set up M-Pesa payments for {{company_name}} in {{sector}}.
        
Referencing the implementation patterns in our skills/mpesa-payment-rails/ directory:
1. Explain how to securely configure Daraja API credentials for a {{stage}}-stage production environment.
2. Draft the Python service logic for an STK Push (Lipa Na M-Pesa Online) including initiation and HTTPS callback handling.
3. Provide a strategy for transaction reconciliation and idempotency to prevent double-spending.

Ensure the solution handles millisecond-level response requirements and Safaricom's specific error codes.""",
    },
    {
        "title": "Database Scaling Strategy",
        "category": "AI & Product",
        "description": "Architecture for 10x growth using sharding and non-blocking migrations",
        "difficulty": "hard",
        "time_min": 90,
        "tags": ["for_profit", "featured"],
        "content": """{{company_name}} is scaling rapidly. Based on the database-skills library in our skills/ directory:
1. Analyze our current {{sector}} schema and identify the top 3 performance bottlenecks using EXPLAIN ANALYZE patterns.
2. Design a sharding strategy for our user and transaction tables using Vitess/MySQL patterns.
3. Propose a non-blocking migration workflow (e.g., PlanetScale or Vitess Online DDL) to add new columns without maintenance windows.

What are the specific trade-offs we should make at {{stage}} stage to balance speed vs. stability?""",
    },
]


def get_all_prompts() -> list[dict]:
    """Return the full knowledge base with normalised fields."""
    return [
        {
            "id": f"kb_{i:03d}",
            "title": p["title"],
            "category": p["category"],
            "category_color": CATEGORY_COLORS.get(p["category"], "#888888"),
            "description": p["description"],
            "content": p["content"],
            "difficulty": p.get("difficulty", "medium"),
            "time_min": p.get("time_min", 20),
            "tags": p.get("tags", []),
            "source": "library" if "library" in p.get("tags", []) else "curated",
            "usage_count": 0,
            "pinned": "pinned" in p.get("tags", []),
        }
        for i, p in enumerate(KNOWLEDGE_BASE)
    ]


def get_prompts_for_category(category: str) -> list[dict]:
    return [p for p in get_all_prompts() if p["category"] == category]


def get_featured_prompts() -> list[dict]:
    return [p for p in get_all_prompts() if "featured" in p.get("tags", [])]
