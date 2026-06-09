"""
VenturePrep — Founder Skills Engine
Transforms AI skills from external repositories into founder-specific workflows
with context-aware filtering and ready-to-execute prompts.

Sources adapted from:
- github.com/Prat011/awesome-llm-skills (MIT)
- github.com/CodingCossack/agent-skills-library (MIT)
+ VenturePrep-original founder workflows
"""
from __future__ import annotations
from typing import Optional

# ── Skill Schema ───────────────────────────────────────────────────────────────
# stages:   idea | pre_seed | seed | series_a | all
# types:    for_profit | nonprofit | hybrid | all
# models:   b2b | b2c | marketplace | platform | all
# gap_tags: (matching Agent0 gap dimensions)
# cat:      fundraising | research | marketing | operations | product | thinking | legal

SKILL_LIBRARY: list[dict] = []
STATIC_SKILLS: list[dict] = [

    # ══════════════════════════════════════════════════════════════════════════
    # FUNDRAISING SKILLS
    # ══════════════════════════════════════════════════════════════════════════
    {
        "id": "sk_fr_001",
        "slug": "investor-lead-researcher",
        "title": "Investor Lead Researcher",
        "tagline": "Build a precision investor pipeline in 30 minutes",
        "category": "fundraising",
        "source": "awesome-llm-skills",
        "source_skill": "lead-research-assistant",
        "stages": ["pre_seed", "seed", "series_a"],
        "startup_types": ["for_profit"],
        "business_models": ["all"],
        "industries": ["all"],
        "gap_tags": ["fundraising_readiness", "investor_targeting"],
        "difficulty": "medium",
        "time_min": 30,
        "ai_tools": ["claude", "chatgpt", "gemini"],
        "outcome": "A ranked list of 20 investors with thesis match, check size, and personalised first-touch angle",
        "why_now": "Spray-and-pray VC outreach is the fastest way to burn bridges. This workflow builds a precision list.",
        "steps": [
            {
                "step": 1,
                "label": "Profile your startup",
                "instruction": "Gather: sector, stage, geography, traction metrics, business model in 3 sentences",
                "prompt": None,
            },
            {
                "step": 2,
                "label": "Research investor thesis",
                "instruction": "For each VC on your longlist, extract: check size, stage preference, geography, portfolio thesis, recent investments",
                "prompt": (
                    "You are an expert venture capital researcher. I'm building {{company_name}} — "
                    "a {{stage}}-stage {{sector}} startup in {{geography}}. "
                    "Research the following investors and for each provide:\n"
                    "1. Investment thesis (2 sentences)\n"
                    "2. Typical check size and stage\n"
                    "3. Portfolio companies most similar to mine\n"
                    "4. Red flags that would make them pass\n"
                    "5. The single most compelling angle for my cold outreach\n\n"
                    "Investors to research:\n[LIST YOUR TARGET VCS]\n\n"
                    "Output as a table: Fund | Thesis | Check Size | Closest Portfolio Co | My Angle | Pass Risk"
                ),
            },
            {
                "step": 3,
                "label": "Score and rank",
                "instruction": "Score each investor 1-10 on: thesis fit, check size match, portfolio synergy, warm intro accessibility",
                "prompt": (
                    "Given this investor research:\n[PASTE STEP 2 OUTPUT]\n\n"
                    "Score each investor across:\n"
                    "- Thesis fit (1-10): How well does {{company_name}}'s model match their investment thesis?\n"
                    "- Check size match (1-10): Is my raise size in their sweet spot?\n"
                    "- Portfolio synergy (1-10): Could their portfolio companies help me? (customers, partners, intros)\n"
                    "- Warm intro probability (1-10): Do I have a realistic path to a warm intro?\n\n"
                    "Output: ranked table with composite score. Cut anyone below 6/10 composite."
                ),
            },
            {
                "step": 4,
                "label": "Write personalised outreach",
                "instruction": "For your top 10 investors, write a 75-word personalised cold email",
                "prompt": (
                    "Write a cold email to [INVESTOR NAME] at [FUND NAME] for {{company_name}}.\n\n"
                    "Context:\n"
                    "- Their thesis: [PASTE FROM STEP 2]\n"
                    "- Their closest portfolio company to us: [NAME]\n"
                    "- My traction: [YOUR TRACTION IN ONE LINE]\n"
                    "- My ask: [ROUND SIZE AND STAGE]\n\n"
                    "Rules: 75 words max. Open with their specific investment angle, not a compliment. "
                    "One metric. One clear ask. No deck attachment. Subject line included."
                ),
            },
        ],
        "featured": True,
        "tags": ["investors", "fundraising", "outreach"],
    },

    {
        "id": "sk_fr_002",
        "slug": "competitive-landscape-analyzer",
        "title": "Competitive Intelligence Engine",
        "tagline": "Know your competition better than they know themselves",
        "category": "research",
        "source": "awesome-llm-skills",
        "source_skill": "competitive-ads-extractor",
        "stages": ["idea", "pre_seed", "seed", "series_a"],
        "startup_types": ["for_profit"],
        "business_models": ["all"],
        "industries": ["all"],
        "gap_tags": ["market_knowledge", "positioning"],
        "difficulty": "medium",
        "time_min": 45,
        "ai_tools": ["claude", "chatgpt", "gemini"],
        "outcome": "A complete competitive battle card with positioning wedge and 18-month defensibility map",
        "why_now": "Investors ask about competition in every meeting. 'We have no competition' is the fastest way to lose credibility.",
        "steps": [
            {
                "step": 1,
                "label": "Map the competitive landscape",
                "instruction": "List every company solving a similar problem, including adjacent solutions founders' customers use",
                "prompt": (
                    "Map the competitive landscape for {{company_name}} in {{sector}}.\n\n"
                    "I'm solving: [PROBLEM STATEMENT]\n"
                    "My customer: [TARGET CUSTOMER]\n\n"
                    "Find and categorise:\n"
                    "1. Direct competitors (same problem, same customer, similar solution)\n"
                    "2. Indirect competitors (same problem, different approach)\n"
                    "3. Adjacent threats (different problem today, could expand into mine)\n"
                    "4. DIY solutions (spreadsheets, manual processes, workarounds customers use)\n\n"
                    "For each: company name, funding stage, geography, founding year, key differentiation, and pricing model."
                ),
            },
            {
                "step": 2,
                "label": "Deep-dive top 5 rivals",
                "instruction": "For your top 5 competitors, extract their marketing message, pricing, and customer reviews",
                "prompt": (
                    "Deep-dive analysis of these 5 competitors to {{company_name}} in {{sector}}:\n"
                    "[LIST TOP 5 FROM STEP 1]\n\n"
                    "For each:\n"
                    "1. Their #1 value claim (from their homepage hero section)\n"
                    "2. Pricing: what do they charge and is it transparent?\n"
                    "3. G2/Capterra/TrustPilot common complaints (their weakness = our opportunity)\n"
                    "4. What customers LOVE about them (what we must match or beat)\n"
                    "5. Estimated ARR and growth rate (from Crunchbase/LinkedIn signals)\n\n"
                    "Summarise: the single biggest gap in the market none of them are filling."
                ),
            },
            {
                "step": 3,
                "label": "Define your defensible wedge",
                "instruction": "Articulate why you win against each competitor and what they can't easily copy",
                "prompt": (
                    "Based on this competitive analysis:\n[PASTE STEP 2 OUTPUT]\n\n"
                    "Define {{company_name}}'s competitive moat:\n"
                    "1. Why we win against each competitor in a 1-on-1 deal\n"
                    "2. What can they NOT copy in 18 months? (technology, data, relationships, distribution)\n"
                    "3. Our positioning statement: 'For [CUSTOMER] who is frustrated by [COMPETITOR WEAKNESS], "
                    "{{company_name}} is the [CATEGORY] that [UNIQUE VALUE]. Unlike [COMPETITOR], we [DIFFERENTIATOR].'\n\n"
                    "Also: build a 2x2 matrix with axes [X: SPEED] × [Y: DEPTH OF INSIGHT] "
                    "and place all competitors. Where does {{company_name}} sit?"
                ),
            },
        ],
        "featured": True,
        "tags": ["research", "strategy", "positioning"],
    },

    {
        "id": "sk_fr_003",
        "slug": "fundraising-narrative-builder",
        "title": "Fundraising Narrative Builder",
        "tagline": "Build the story that gets investors to the next meeting",
        "category": "fundraising",
        "source": "ventureprep",
        "source_skill": None,
        "stages": ["pre_seed", "seed", "series_a"],
        "startup_types": ["for_profit"],
        "business_models": ["all"],
        "industries": ["all"],
        "gap_tags": ["pitch_clarity", "narrative"],
        "difficulty": "hard",
        "time_min": 90,
        "ai_tools": ["claude", "chatgpt", "gemini"],
        "outcome": "A complete fundraising narrative: problem, insight, solution, traction, team, and the 'why now' argument",
        "why_now": "Most founders can explain their product. Very few can tell a story that makes investors feel they'll regret missing this.",
        "steps": [
            {
                "step": 1,
                "label": "Find your origin insight",
                "instruction": "Identify the non-obvious truth about your market that drove you to start",
                "prompt": (
                    "Help me find the founding insight for {{company_name}} in {{sector}}.\n\n"
                    "What I observed: [WHAT YOU SAW IN THE MARKET]\n"
                    "What I believed: [WHAT MOST PEOPLE DON'T BELIEVE YET]\n\n"
                    "A great founding insight is:\n"
                    "- Non-obvious (most people disagree with it)\n"
                    "- Empirically true (you can point to evidence)\n"
                    "- Actionable (building the company follows logically from it)\n\n"
                    "Stress test my insight:\n"
                    "1. What evidence supports it?\n"
                    "2. Who would most strongly disagree — and are they wrong or right?\n"
                    "3. Does this insight create an unfair advantage for us specifically?\n"
                    "4. Rewrite it as a single, bold, declarative statement."
                ),
            },
            {
                "step": 2,
                "label": "Build the narrative spine",
                "instruction": "Connect: world → problem → insight → solution → traction → why us → why now",
                "prompt": (
                    "Build the narrative spine for {{company_name}}'s fundraising story.\n\n"
                    "My founding insight: [FROM STEP 1]\n"
                    "My traction: [YOUR KEY METRICS]\n"
                    "My team: [KEY CREDENTIALS]\n\n"
                    "Write the narrative arc:\n"
                    "WORLD: The status quo that everyone accepts but is broken\n"
                    "PROBLEM: The specific cost of that broken status quo (to one specific person)\n"
                    "INSIGHT: The non-obvious truth that changes everything\n"
                    "SOLUTION: Why our approach follows logically from the insight\n"
                    "TRACTION: The evidence that we're right (specific numbers)\n"
                    "WHY US: The reason this team is uniquely positioned to win\n"
                    "WHY NOW: The timing signal that makes this the exact right moment\n\n"
                    "Write each section in 2-3 sentences. This is not a pitch. This is a worldview."
                ),
            },
            {
                "step": 3,
                "label": "Sharpen for your audience",
                "instruction": "Adapt the narrative for: seed VC vs corporate VC vs angel",
                "prompt": (
                    "Take this fundraising narrative:\n[PASTE STEP 2 OUTPUT]\n\n"
                    "Rewrite it for 3 different investor archetypes:\n\n"
                    "1. Early-stage African VC (Partech, TLcom, Novastar): "
                    "Emphasise market timing, Africa-specific insight, and path to continental scale\n\n"
                    "2. Corporate/strategic investor (e.g., Telco innovation arm): "
                    "Emphasise partnership potential, risk reduction, and ecosystem value\n\n"
                    "3. High-net-worth angel: "
                    "Emphasise founder credibility, the problem's personal resonance, and the mission\n\n"
                    "For each: adjust the opening hook, the key proof point, and the closing ask."
                ),
            },
        ],
        "featured": True,
        "tags": ["fundraising", "narrative", "pitch"],
    },

    # ══════════════════════════════════════════════════════════════════════════
    # MARKETING / GTM SKILLS
    # ══════════════════════════════════════════════════════════════════════════
    {
        "id": "sk_mk_001",
        "slug": "content-research-engine",
        "title": "Thought Leadership Content Engine",
        "tagline": "Become the authority in your category with AI-powered content",
        "category": "marketing",
        "source": "awesome-llm-skills",
        "source_skill": "content-research-writer",
        "stages": ["pre_seed", "seed", "series_a"],
        "startup_types": ["for_profit", "nonprofit"],
        "business_models": ["all"],
        "industries": ["all"],
        "gap_tags": ["brand_building", "distribution"],
        "difficulty": "easy",
        "time_min": 20,
        "ai_tools": ["claude", "chatgpt", "gemini"],
        "outcome": "4 weeks of LinkedIn content that builds authority and generates inbound investor/customer interest",
        "why_now": "Investors Google founders before every meeting. Your content is either working for you or against you.",
        "steps": [
            {
                "step": 1,
                "label": "Define your thought leadership angle",
                "instruction": "Identify the 3 topics you know better than anyone in your market",
                "prompt": (
                    "I'm the founder of {{company_name}} in {{sector}} at {{stage}} stage.\n\n"
                    "Help me identify my thought leadership positioning:\n"
                    "1. What do I know about {{sector}} in Africa that most people don't know yet?\n"
                    "2. What contrarian views do I hold that will make founders/investors think?\n"
                    "3. What mistakes do I see being made repeatedly in my industry?\n\n"
                    "From my answers, define:\n"
                    "- My content thesis (the single idea I'll be known for)\n"
                    "- My target LinkedIn audience (founders vs VCs vs customers vs talent)\n"
                    "- The tone that fits: provocateur / educator / storyteller / operator"
                ),
            },
            {
                "step": 2,
                "label": "Build a 4-week content calendar",
                "instruction": "Create 20 posts across 4 content types for the next month",
                "prompt": (
                    "Build a 4-week LinkedIn content calendar for me as founder of {{company_name}} in {{sector}}.\n\n"
                    "My content thesis: [FROM STEP 1]\n"
                    "My audience: [INVESTORS / CUSTOMERS / BOTH]\n"
                    "My tone: [FROM STEP 1]\n\n"
                    "Create 20 posts (5/week) across these types:\n"
                    "1. Insight post: a non-obvious truth about {{sector}} in Africa\n"
                    "2. Story post: a specific experience that taught me something\n"
                    "3. Framework post: a mental model for solving a problem founders face\n"
                    "4. Data post: a surprising statistic with my interpretation\n"
                    "5. Opinion post: a take that at least 20% of my industry disagrees with\n\n"
                    "For each post: HOOK (first line that stops the scroll), BODY (the insight), CTA (what to do next)\n"
                    "Format: ready to copy-paste to LinkedIn."
                ),
            },
        ],
        "featured": False,
        "tags": ["content", "marketing", "linkedin"],
    },

    {
        "id": "sk_mk_002",
        "slug": "brand-identity-builder",
        "title": "Brand Identity Builder",
        "tagline": "Build a brand that attracts investors and customers simultaneously",
        "category": "marketing",
        "source": "awesome-llm-skills",
        "source_skill": "brand-guidelines",
        "stages": ["idea", "pre_seed", "seed"],
        "startup_types": ["for_profit", "nonprofit"],
        "business_models": ["all"],
        "industries": ["all"],
        "gap_tags": ["brand_clarity", "positioning"],
        "difficulty": "easy",
        "time_min": 40,
        "ai_tools": ["claude", "chatgpt", "gemini"],
        "outcome": "A complete brand identity document: voice, messaging, visual direction, and positioning statement",
        "why_now": "Founders who pitch with a clear brand signal signal conviction and intentionality to investors.",
        "steps": [
            {
                "step": 1,
                "label": "Define your brand personality",
                "instruction": "Describe your brand if it were a person — their character, values, and how they speak",
                "prompt": (
                    "Define the brand personality for {{company_name}} in {{sector}}.\n\n"
                    "Answer these questions:\n"
                    "1. If {{company_name}} were a person, who would they be? (Think: a specific archetype)\n"
                    "2. What 3 adjectives describe how customers should FEEL after interacting with us?\n"
                    "3. What 3 words describe how we should SOUND in every piece of communication?\n"
                    "4. Who are our anti-customers? (Who should we NOT appeal to?)\n"
                    "5. What brands in OTHER industries embody what we aspire to? (Not competitors — inspiration)\n\n"
                    "Output: brand personality card with voice principles, tone guide, and 5 example sentence rewrites "
                    "(take these generic sentences and rewrite them in our brand voice: [PASTE 5 GENERIC LINES])"
                ),
            },
            {
                "step": 2,
                "label": "Write brand messaging framework",
                "instruction": "Create the core messaging stack: tagline, mission, vision, elevator pitch variants",
                "prompt": (
                    "Write the messaging framework for {{company_name}} in {{sector} }.\n\n"
                    "Our brand personality: [FROM STEP 1]\n"
                    "Our customer: [TARGET CUSTOMER]\n"
                    "Our core value: [THE TRANSFORMATION WE DELIVER]\n\n"
                    "Create:\n"
                    "1. Tagline (under 6 words — what we make possible)\n"
                    "2. Mission statement (why we exist — not what we do)\n"
                    "3. Vision statement (the world we're building toward)\n"
                    "4. 3 elevator pitches: 10-second, 60-second, 5-minute versions\n"
                    "5. Value proposition for 3 audiences: investors, customers, potential hires\n\n"
                    "For each: write 2 options so I can choose the stronger one."
                ),
            },
        ],
        "featured": False,
        "tags": ["brand", "identity", "messaging"],
    },

    {
        "id": "sk_mk_003",
        "slug": "customer-acquisition-planner",
        "title": "Customer Acquisition Planner",
        "tagline": "Map the exact path from 0 to 100 paying customers",
        "category": "marketing",
        "source": "ventureprep",
        "source_skill": None,
        "stages": ["idea", "pre_seed", "seed"],
        "startup_types": ["for_profit"],
        "business_models": ["b2b", "b2c", "marketplace"],
        "industries": ["all"],
        "gap_tags": ["distribution", "revenue"],
        "difficulty": "medium",
        "time_min": 35,
        "ai_tools": ["claude", "chatgpt", "gemini"],
        "outcome": "A 90-day, week-by-week plan to acquire your first 100 paying customers with tracking metrics",
        "why_now": "Without a clear acquisition plan, you're guessing what to do every Monday. This eliminates the guesswork.",
        "steps": [
            {
                "step": 1,
                "label": "Map where your customers live",
                "instruction": "Identify the exact online and offline communities where your target customer spends time",
                "prompt": (
                    "I'm building {{company_name}} in {{sector}} at {{stage}} stage targeting [TARGET CUSTOMER].\n\n"
                    "Map where my ideal customer exists RIGHT NOW:\n"
                    "Online: LinkedIn groups, specific subreddits, Twitter hashtags, WhatsApp communities, "
                    "Facebook groups, YouTube channels, newsletters they subscribe to\n"
                    "Offline: conferences, events, meetups, professional associations, government programmes\n\n"
                    "For each channel:\n"
                    "- Estimated audience size\n"
                    "- Engagement level (passive scrollers vs active participants)\n"
                    "- My ability to reach them (direct, through influencer, through brand)\n"
                    "- Estimated cost to reach 100 of them\n\n"
                    "Rank by: (reach × engagement × my access) / cost"
                ),
            },
            {
                "step": 2,
                "label": "Design acquisition experiments",
                "instruction": "Create 5 low-cost experiments to validate which channel converts best",
                "prompt": (
                    "Design 5 customer acquisition experiments for {{company_name}} in {{sector}}.\n\n"
                    "Target channels from my research:\n[PASTE STEP 1 TOP 3 CHANNELS]\n\n"
                    "For each experiment:\n"
                    "1. Channel and specific tactic\n"
                    "2. Time to run: 2 weeks max\n"
                    "3. Cost: under $100 if possible\n"
                    "4. Minimum viable success metric (what number means 'this works'?)\n"
                    "5. What I'll learn if it fails (not a wasted experiment — a data point)\n\n"
                    "Priority order: which to run first?"
                ),
            },
            {
                "step": 3,
                "label": "Build the 90-day plan",
                "instruction": "Convert winning experiments into a structured weekly plan with targets",
                "prompt": (
                    "Build a 90-day customer acquisition plan for {{company_name}} targeting [TARGET CUSTOMER] in {{sector}}.\n\n"
                    "Winning channels: [FROM EXPERIMENTS]\n"
                    "Starting point: [CURRENT CUSTOMER COUNT]\n"
                    "Target: 100 paying customers\n\n"
                    "Week-by-week plan (12 weeks):\n"
                    "Week 1-4: Unscalable manual outreach (founder-led, 1-on-1)\n"
                    "Week 5-8: Systematise what works (templates, processes, playbooks)\n"
                    "Week 9-12: Begin scaling the top 1-2 channels\n\n"
                    "For each week: primary action, secondary action, success metric, and the 'skip this week' risk."
                ),
            },
        ],
        "featured": True,
        "tags": ["gtm", "acquisition", "customers"],
    },

    # ══════════════════════════════════════════════════════════════════════════
    # OPERATIONS SKILLS
    # ══════════════════════════════════════════════════════════════════════════
    {
        "id": "sk_op_001",
        "slug": "meeting-intelligence-system",
        "title": "Meeting Intelligence System",
        "tagline": "Extract 10x more value from every investor and customer meeting",
        "category": "operations",
        "source": "awesome-llm-skills",
        "source_skill": "meeting-insights-analyzer",
        "stages": ["all"],
        "startup_types": ["for_profit", "nonprofit"],
        "business_models": ["all"],
        "industries": ["all"],
        "gap_tags": ["execution", "relationships"],
        "difficulty": "easy",
        "time_min": 15,
        "ai_tools": ["claude", "chatgpt", "gemini"],
        "outcome": "Structured meeting notes, action items, relationship signals, and follow-up cadence from any meeting",
        "why_now": "The meeting that doesn't get captured and followed up on might as well not have happened.",
        "steps": [
            {
                "step": 1,
                "label": "Capture the meeting",
                "instruction": "During the meeting: capture raw notes including everything said, even non-obvious signals",
                "prompt": None,
            },
            {
                "step": 2,
                "label": "Extract insights",
                "instruction": "Run your meeting notes through this structured extraction prompt",
                "prompt": (
                    "Analyse these meeting notes from a meeting I had as founder of {{company_name}} ({{sector}}, {{stage}}).\n\n"
                    "Meeting type: [INVESTOR / CUSTOMER / PARTNER / TEAM]\n"
                    "Attendees: [NAMES AND ROLES]\n"
                    "Raw notes:[PASTE YOUR RAW NOTES]\n\n"
                    "Extract:\n"
                    "1. DECISIONS: What was explicitly agreed or decided?\n"
                    "2. ACTION ITEMS: Who does what by when? (Be specific — 'follow up' is not an action item)\n"
                    "3. SIGNALS: What did their questions, hesitations, or excitement reveal about their priorities?\n"
                    "4. OPEN QUESTIONS: What was unresolved that needs answering?\n"
                    "5. RELATIONSHIP TEMPERATURE: Moving toward deal / neutral / cooling? Evidence?\n"
                    "6. NEXT MEETING: What trigger event should cause us to reach out again?"
                ),
            },
            {
                "step": 3,
                "label": "Write the follow-up",
                "instruction": "Send a personalised follow-up within 4 hours of the meeting",
                "prompt": (
                    "Write a follow-up message for this meeting:\n"
                    "Meeting with: [PERSON NAME AND ROLE]\n"
                    "Key discussion points: [FROM STEP 2 DECISIONS]\n"
                    "What they signalled: [FROM STEP 2 SIGNALS]\n"
                    "Our action items: [FROM STEP 2]\n"
                    "Their action items: [FROM STEP 2]\n\n"
                    "Write: a concise, warm follow-up (under 150 words) that:\n"
                    "- Confirms the 1 most important thing they said\n"
                    "- Delivers our action item immediately if possible\n"
                    "- Sets a clear next step with a specific timeframe\n"
                    "- Does NOT summarise the entire meeting (nobody wants to re-read their own words)"
                ),
            },
        ],
        "featured": False,
        "tags": ["meetings", "operations", "relationships"],
    },

    {
        "id": "sk_op_002",
        "slug": "strategic-planning-workflow",
        "title": "Strategic Planning Workflow",
        "tagline": "Plan your next 90 days with the clarity of a Series B company",
        "category": "operations",
        "source": "agent-skills-library",
        "source_skill": "writing-plans",
        "stages": ["all"],
        "startup_types": ["for_profit", "nonprofit"],
        "business_models": ["all"],
        "industries": ["all"],
        "gap_tags": ["execution", "focus"],
        "difficulty": "medium",
        "time_min": 120,
        "ai_tools": ["claude", "chatgpt", "gemini"],
        "outcome": "A 90-day operating plan with OKRs, weekly rhythms, and decision rights — aligned to your raise or growth milestones",
        "why_now": "Founders who plan well execute fast. Founders who don't plan spend Monday asking 'what should I work on?'",
        "steps": [
            {
                "step": 1,
                "label": "Retrospective: last 90 days",
                "instruction": "Before planning forward, understand what last quarter taught you",
                "prompt": (
                    "Help me run a structured retrospective for {{company_name}} ({{sector}}, {{stage}}).\n\n"
                    "My last 90 days:\n"
                    "- What we shipped/accomplished: [LIST]\n"
                    "- Key metrics at start: [METRICS]\n"
                    "- Key metrics now: [METRICS]\n"
                    "- Key decisions made: [LIST]\n\n"
                    "Analyse:\n"
                    "1. What was our most important win and WHY did it happen?\n"
                    "2. What was our biggest miss and what was the ROOT CAUSE (not the symptom)?\n"
                    "3. What did we ALMOST do but didn't — and should we revisit it?\n"
                    "4. What assumption did we hold that turned out to be wrong?\n"
                    "5. What should we START, STOP, CONTINUE next quarter?"
                ),
            },
            {
                "step": 2,
                "label": "Define next quarter objectives",
                "instruction": "Set 3 objectives that, if achieved, make the quarter a clear success",
                "prompt": (
                    "Design 90-day OKRs for {{company_name}} ({{sector}}, {{stage}}) for next quarter.\n\n"
                    "Strategic context:\n"
                    "- Our next funding milestone: [DESCRIBE]\n"
                    "- Our biggest constraint: [TIME / MONEY / TALENT / MARKET]\n"
                    "- One thing we must NOT let slip: [METRIC OR RELATIONSHIP]\n\n"
                    "Create 3 Objectives:\n"
                    "Each Objective: qualitative, motivating, outcome-not-output (not 'ship X feature')\n"
                    "Each Objective gets 3 Key Results:\n"
                    "- Measurable (number, not 'improve slightly')\n"
                    "- Time-bound (by when?)\n"
                    "- Confidence score: 0.5 = stretch / 0.7 = achievable / 0.9 = too easy\n\n"
                    "Also: the 1 thing we MUST STOP doing to create capacity."
                ),
            },
            {
                "step": 3,
                "label": "Build execution rhythm",
                "instruction": "Define the weekly operating cadence that keeps the team aligned without meetings",
                "prompt": (
                    "Design a weekly operating rhythm for {{company_name}} ({{sector}}, {{stage}}, team size: [N]).\n\n"
                    "Our OKRs: [FROM STEP 2]\n\n"
                    "Design:\n"
                    "1. Monday kickoff structure (30 min): agenda, who speaks, what gets decided\n"
                    "2. Friday wrap ritual (15 min): what each person accomplished vs. planned\n"
                    "3. Async update format: how the team communicates progress without meetings\n"
                    "4. The 1 metric we check every day (lagging indicator of our north star)\n"
                    "5. The 1 decision owner for each key area (no committees)\n\n"
                    "Rule: every meeting must produce a decision, not just an update."
                ),
            },
        ],
        "featured": True,
        "tags": ["planning", "okrs", "operations"],
    },

    {
        "id": "sk_op_003",
        "slug": "systematic-problem-solver",
        "title": "Systematic Problem Solver",
        "tagline": "Debug any business problem with analytical precision",
        "category": "thinking",
        "source": "agent-skills-library",
        "source_skill": "systematic-debugging",
        "stages": ["all"],
        "startup_types": ["for_profit", "nonprofit", "hybrid"],
        "business_models": ["all"],
        "industries": ["all"],
        "gap_tags": ["execution", "decision_making"],
        "difficulty": "medium",
        "time_min": 30,
        "ai_tools": ["claude", "chatgpt", "gemini"],
        "outcome": "Root cause identified, hypotheses ranked by likelihood, and a testing plan to validate the fix",
        "why_now": "Founders who treat business problems emotionally thrash. Founders who treat them systematically fix them.",
        "steps": [
            {
                "step": 1,
                "label": "Define the problem precisely",
                "instruction": "A problem half-understood is half-solved. Precision first.",
                "prompt": (
                    "Help me define this business problem precisely for {{company_name}} ({{sector}}, {{stage}}).\n\n"
                    "The problem I'm experiencing:\n[DESCRIBE YOUR PROBLEM]\n\n"
                    "Interrogate the problem statement:\n"
                    "1. Is this the ROOT problem or a SYMPTOM? What's underneath it?\n"
                    "2. When exactly did this start? What changed at that time?\n"
                    "3. Who is affected and who is NOT affected? (The boundary tells you a lot)\n"
                    "4. Restate the problem as a falsifiable hypothesis: "
                    "'We believe [X] is happening because [Y]. Evidence: [Z].'\n"
                    "5. What would tell me this problem is SOLVED? (Not 'feels better' — a measurable signal)"
                ),
            },
            {
                "step": 2,
                "label": "Generate and rank hypotheses",
                "instruction": "Brainstorm 5+ causes and rank by likelihood × impact",
                "prompt": (
                    "Generate hypotheses for this problem at {{company_name}}:\n"
                    "[PROBLEM STATEMENT FROM STEP 1]\n\n"
                    "Generate at least 5 hypotheses for WHY this is happening.\n"
                    "Use first principles — don't anchor on your first instinct.\n\n"
                    "For each hypothesis:\n"
                    "- Likelihood (1-10): how probable is this cause?\n"
                    "- Impact if true (1-10): how bad is it if this is the cause?\n"
                    "- Testability: can I prove/disprove this in 48 hours?\n"
                    "- Test method: the smallest experiment that gives me a true signal\n\n"
                    "Rank by: (Likelihood × Impact) / Time to Test\n\n"
                    "Warning: the most obvious hypothesis is often wrong and most actionable."
                ),
            },
            {
                "step": 3,
                "label": "Design the fix",
                "instruction": "For the top hypothesis, design the intervention and its success criteria",
                "prompt": (
                    "Design a fix for this root cause:\n[TOP HYPOTHESIS FROM STEP 2]\n\n"
                    "For {{company_name}} ({{sector}}, {{stage}}):\n\n"
                    "1. Immediate action: what do we do in the next 24 hours to stop the bleeding?\n"
                    "2. Root fix: what is the systemic change that prevents this recurring?\n"
                    "3. Success metric: how do I know it's fixed? (specific number, specific date)\n"
                    "4. Rollback plan: if the fix makes things worse, what's the recovery plan?\n"
                    "5. Documentation: what do we write down so the team knows the rule going forward?"
                ),
            },
        ],
        "featured": False,
        "tags": ["problem-solving", "thinking", "execution"],
    },

    # ══════════════════════════════════════════════════════════════════════════
    # PRODUCT SKILLS
    # ══════════════════════════════════════════════════════════════════════════
    {
        "id": "sk_pr_001",
        "slug": "product-spec-writer",
        "title": "Product Spec Writer",
        "tagline": "Write specs so clear your engineers never need to ask a question",
        "category": "product",
        "source": "awesome-llm-skills",
        "source_skill": "notion-spec-to-implementation",
        "stages": ["pre_seed", "seed", "series_a"],
        "startup_types": ["for_profit"],
        "business_models": ["all"],
        "industries": ["all"],
        "gap_tags": ["execution", "product_management"],
        "difficulty": "medium",
        "time_min": 30,
        "ai_tools": ["claude", "chatgpt", "gemini"],
        "outcome": "A complete, engineer-ready product specification with user stories, edge cases, and acceptance tests",
        "why_now": "Vague specs cause rework. Rework burns runway. Runway burns money. This skill eliminates one of the most expensive startup inefficiencies.",
        "steps": [
            {
                "step": 1,
                "label": "Write the user story",
                "instruction": "Define the feature from the user's perspective: who, what, why",
                "prompt": (
                    "Write a complete product specification for {{company_name}} in {{sector}}.\n\n"
                    "Feature: [FEATURE NAME]\n"
                    "User story: As a [USER TYPE], I want to [ACTION] so that [OUTCOME]\n"
                    "Current workaround: [HOW USERS SOLVE THIS TODAY]\n\n"
                    "Expand into:\n"
                    "1. Problem statement (why does this feature exist?)\n"
                    "2. Success metrics (how do we know this feature worked?)\n"
                    "3. User flows: step-by-step, including:\n"
                    "   - Happy path\n"
                    "   - Error states (what happens when things go wrong?)\n"
                    "   - Edge cases (unusual but valid inputs)\n"
                    "4. Data requirements (what data is needed, created, or modified?)\n"
                    "5. NOT in scope (what are we explicitly not building?)\n"
                    "6. Acceptance tests (the QA checklist for sign-off)"
                ),
            },
        ],
        "featured": False,
        "tags": ["product", "specs", "engineering"],
    },

    {
        "id": "sk_pr_002",
        "slug": "mvp-hypothesis-tester",
        "title": "MVP Hypothesis Tester",
        "tagline": "Validate your biggest assumptions in 2 weeks without building anything",
        "category": "product",
        "source": "ventureprep",
        "source_skill": None,
        "stages": ["idea", "pre_seed"],
        "startup_types": ["for_profit", "nonprofit", "hybrid"],
        "business_models": ["all"],
        "industries": ["all"],
        "gap_tags": ["validation", "product_market_fit"],
        "difficulty": "medium",
        "time_min": 25,
        "ai_tools": ["claude", "chatgpt", "gemini"],
        "outcome": "5 ranked validation experiments you can run in 2 weeks with zero code and under $200",
        "why_now": "The fastest way to lose a year is to build a product before you know people will pay for it.",
        "steps": [
            {
                "step": 1,
                "label": "Map your kill assumptions",
                "instruction": "Identify the 3 assumptions your business depends on but hasn't proven",
                "prompt": (
                    "Map the critical assumptions for {{company_name}} ({{sector}}, {{stage}}).\n\n"
                    "My business model: [DESCRIBE]\n"
                    "My current evidence: [WHAT I KNOW FOR CERTAIN]\n\n"
                    "List 10 assumptions my business depends on to succeed.\n\n"
                    "For each:\n"
                    "- Confidence level (0-100%): how sure am I this is true?\n"
                    "- Business impact if false (1-10): company-killer vs inconvenience?\n"
                    "- Priority = (100 - confidence) × impact\n\n"
                    "Rank by priority. My top 3 kill assumptions are the ones I must test first."
                ),
            },
            {
                "step": 2,
                "label": "Design validation experiments",
                "instruction": "For each kill assumption, design the smallest possible test",
                "prompt": (
                    "Design validation experiments for {{company_name}}'s top 3 assumptions:\n\n"
                    "Assumption 1: [FROM STEP 1]\n"
                    "Assumption 2: [FROM STEP 1]\n"
                    "Assumption 3: [FROM STEP 1]\n\n"
                    "For each assumption, design an experiment:\n"
                    "- Test method: the specific action (landing page, interview, fake door, pre-sell, concierge)\n"
                    "- Time to run: max 2 weeks\n"
                    "- Cost: max $200 (or zero)\n"
                    "- Success signal: exactly what number means 'assumption is TRUE'\n"
                    "- Failure signal: exactly what means 'this assumption is wrong'\n\n"
                    "Rule: if the experiment requires building software, you're doing it wrong."
                ),
            },
        ],
        "featured": True,
        "tags": ["validation", "mvp", "product"],
    },

    # ══════════════════════════════════════════════════════════════════════════
    # THINKING / REASONING SKILLS
    # ══════════════════════════════════════════════════════════════════════════
    {
        "id": "sk_th_001",
        "slug": "brainstorming-engine",
        "title": "Structured Brainstorming Engine",
        "tagline": "Generate 50 ideas, kill 40, and refine the best 10 in one session",
        "category": "thinking",
        "source": "agent-skills-library",
        "source_skill": "brainstorming",
        "stages": ["all"],
        "startup_types": ["for_profit", "nonprofit", "hybrid"],
        "business_models": ["all"],
        "industries": ["all"],
        "gap_tags": ["creativity", "decision_making"],
        "difficulty": "easy",
        "time_min": 20,
        "ai_tools": ["claude", "chatgpt", "gemini"],
        "outcome": "A ranked list of ideas with feasibility scores and a clear recommendation on what to pursue first",
        "why_now": "Unstructured brainstorming wastes time on bad ideas. Structured brainstorming surfaces unexpected gold.",
        "steps": [
            {
                "step": 1,
                "label": "Diverge: generate without filtering",
                "instruction": "Produce as many ideas as possible — no evaluation yet",
                "prompt": (
                    "Brainstorm solutions for {{company_name}} ({{sector}}, {{stage}}) on:\n\n"
                    "Challenge: [DESCRIBE YOUR SPECIFIC CHALLENGE OR QUESTION]\n\n"
                    "Generate 30 ideas. Rules:\n"
                    "- No self-editing (write even the dumb ones)\n"
                    "- Each idea in one sentence max\n"
                    "- Include at least 5 ideas from each category:\n"
                    "  a) Obvious / incremental ideas\n"
                    "  b) Lateral ideas (what would a company in a completely different industry do?)\n"
                    "  c) Radical ideas (what if you removed a key constraint?)\n"
                    "  d) Contrarian ideas (what if the conventional wisdom is wrong?)\n"
                    "  e) Time-shifted ideas (what would we do if we had to solve this in 48 hours? In 5 years?)"
                ),
            },
            {
                "step": 2,
                "label": "Converge: score and select",
                "instruction": "Evaluate each idea against your constraints and select the best 3",
                "prompt": (
                    "Evaluate these 30 ideas for {{company_name}} ({{sector}}, {{stage}}):\n[PASTE IDEAS FROM STEP 1]\n\n"
                    "Score each idea on:\n"
                    "- Feasibility (1-5): can we actually do this with our current resources?\n"
                    "- Impact (1-5): how much would this move the needle if it worked?\n"
                    "- Speed (1-5): how quickly could we get a signal on whether it works?\n"
                    "- Novelty (1-5): is this idea original enough to create asymmetric advantage?\n\n"
                    "Composite score = Feasibility × Impact × Speed × Novelty\n\n"
                    "Select top 3. For each: write a 3-sentence 'pitch' for why this idea is worth pursuing right now."
                ),
            },
        ],
        "featured": False,
        "tags": ["thinking", "ideation", "problem-solving"],
    },

    {
        "id": "sk_th_002",
        "slug": "decision-making-framework",
        "title": "High-Stakes Decision Framework",
        "tagline": "Make the hardest founder decisions without regret",
        "category": "thinking",
        "source": "agent-skills-library",
        "source_skill": "executing-plans",
        "stages": ["all"],
        "startup_types": ["for_profit", "nonprofit", "hybrid"],
        "business_models": ["all"],
        "industries": ["all"],
        "gap_tags": ["decision_making", "strategy"],
        "difficulty": "medium",
        "time_min": 30,
        "ai_tools": ["claude", "chatgpt", "gemini"],
        "outcome": "A clear decision with explicit rationale, reversibility assessment, and communication plan",
        "why_now": "Every difficult decision avoided becomes a crisis later. Structured decision-making prevents decision debt.",
        "steps": [
            {
                "step": 1,
                "label": "Frame the decision cleanly",
                "instruction": "Most bad decisions happen because the question was framed wrong",
                "prompt": (
                    "Help me frame this decision for {{company_name}} ({{sector}}, {{stage}}).\n\n"
                    "The decision I'm trying to make: [DESCRIBE]\n"
                    "Context (why this is hard): [CONTEXT]\n\n"
                    "Reframe the decision:\n"
                    "1. Is this actually a decision, or is it a missing information problem? "
                    "(If I just knew X, the answer would be obvious)\n"
                    "2. Is this reversible or irreversible? "
                    "(Reversible = decide fast. Irreversible = decide carefully)\n"
                    "3. Am I solving the right problem? "
                    "What's the META-decision — the choice that makes this choice easier?\n"
                    "4. What's the actual decision in one crisp sentence?"
                ),
            },
            {
                "step": 2,
                "label": "Map the options and second-order effects",
                "instruction": "Evaluate every viable option including the ones you've dismissed",
                "prompt": (
                    "Evaluate the options for this decision at {{company_name}}:\n"
                    "Decision: [FROM STEP 1 — CRISP VERSION]\n\n"
                    "For each option (include at least 3, including 'do nothing'):\n"
                    "1. First-order effect: what immediately changes?\n"
                    "2. Second-order effect: what changes as a RESULT of the change?\n"
                    "3. Reversibility: can I undo this in 3 months if it's wrong?\n"
                    "4. Regret test: will I regret NOT doing this in 5 years?\n"
                    "5. Stakeholder impact: who is affected and would they agree with my reasoning?\n\n"
                    "Apply the 10/10/10 test: how will this decision feel in 10 minutes? 10 months? 10 years?\n\n"
                    "Recommendation: given all of the above, what decision would you make and why?"
                ),
            },
        ],
        "featured": False,
        "tags": ["decisions", "thinking", "strategy"],
    },

    # ══════════════════════════════════════════════════════════════════════════
    # NONPROFIT SPECIFIC SKILLS
    # ══════════════════════════════════════════════════════════════════════════
    {
        "id": "sk_np_001",
        "slug": "grant-writing-workflow",
        "title": "Grant Writing Workflow",
        "tagline": "Write grant applications that score in the top 10% of submissions",
        "category": "fundraising",
        "source": "ventureprep",
        "source_skill": None,
        "stages": ["idea", "pre_seed", "seed"],
        "startup_types": ["nonprofit", "hybrid"],
        "business_models": ["all"],
        "industries": ["all"],
        "gap_tags": ["fundraising_readiness", "narrative"],
        "difficulty": "hard",
        "time_min": 120,
        "ai_tools": ["claude", "chatgpt", "gemini"],
        "outcome": "A compelling, reviewer-grade grant application narrative with budget justification",
        "why_now": "Generic grant applications get rejected. Specific, evidence-driven, suspense-building applications get funded.",
        "steps": [
            {
                "step": 1,
                "label": "Decode the funder's worldview",
                "instruction": "Every grant programme has a theory of change. Speak their language, not your own.",
                "prompt": (
                    "Help me decode the funder's worldview for this grant application by {{company_name}} ({{sector}}).\n\n"
                    "Grant programme: [NAME]\n"
                    "Funder: [FOUNDATION / PROGRAMME NAME]\n"
                    "Stated criteria: [PASTE CRITERIA OR APPLICATION URL]\n\n"
                    "Analyse:\n"
                    "1. What is the funder's theory of change? (What do they believe causes impact?)\n"
                    "2. What type of evidence do they prioritise? (Data? Stories? Partnerships?)\n"
                    "3. What does a funded project look like? (Research their portfolio)\n"
                    "4. What are the unstated priorities reviewers use? (Geography, team diversity, scale, innovation)\n"
                    "5. The 3 most important things my application must demonstrate to get through first-round review"
                ),
            },
            {
                "step": 2,
                "label": "Write the problem and solution narrative",
                "instruction": "Build the narrative spine that makes reviewers emotionally convinced before they evaluate the plan",
                "prompt": (
                    "Write the problem-solution narrative for {{company_name}}'s grant application.\n\n"
                    "Funder's worldview: [FROM STEP 1]\n"
                    "Our work: [DESCRIBE WHAT YOU DO]\n"
                    "Our evidence: [DATA, TESTIMONIALS, EARLY RESULTS]\n\n"
                    "Write:\n"
                    "PROBLEM (300 words): Open with a specific scene — one person experiencing the problem. "
                    "Quantify the scale. Connect individual to systemic. End with 'this is why we exist.'\n\n"
                    "SOLUTION (300 words): Theory of change (if we do X, then Y changes because Z). "
                    "Evidence this approach works. What is uniquely ours vs. already being done. "
                    "Why NOW vs. in 3 years.\n\n"
                    "SUSTAINABILITY (100 words): What happens when the grant ends?"
                ),
            },
        ],
        "featured": False,
        "tags": ["grants", "nonprofit", "fundraising"],
    },

    # ══════════════════════════════════════════════════════════════════════════
    # RESEARCH SKILLS
    # ══════════════════════════════════════════════════════════════════════════
    {
        "id": "sk_rs_001",
        "slug": "market-intelligence-brief",
        "title": "Market Intelligence Brief",
        "tagline": "Produce a VC-grade market brief in 45 minutes",
        "category": "research",
        "source": "awesome-llm-skills",
        "source_skill": "notion-research-documentation",
        "stages": ["idea", "pre_seed", "seed"],
        "startup_types": ["for_profit", "nonprofit"],
        "business_models": ["all"],
        "industries": ["all"],
        "gap_tags": ["market_knowledge", "fundraising_readiness"],
        "difficulty": "hard",
        "time_min": 45,
        "ai_tools": ["claude", "chatgpt", "gemini"],
        "outcome": "A credible market brief with bottom-up TAM, growth drivers, regulatory landscape, and competitive dynamics",
        "why_now": "Investors see top-down market slides every day. Bottom-up market research with primary signals stands out.",
        "steps": [
            {
                "step": 1,
                "label": "Map the market structure",
                "instruction": "Understand who the major players are and how value flows in the market",
                "prompt": (
                    "Conduct a market structure analysis for {{company_name}}'s target market in {{sector}} in Africa.\n\n"
                    "Target geography: [COUNTRY/REGION]\n\n"
                    "Map:\n"
                    "1. Market participants: who sells, who buys, who intermediates?\n"
                    "2. Value chain: where is value created, captured, and destroyed?\n"
                    "3. Revenue pools: where is the money? (Which part of the value chain is most profitable?)\n"
                    "4. Power dynamics: who has pricing power? Who is commoditised?\n"
                    "5. Disruption vectors: where is the market most vulnerable to new entrants?\n\n"
                    "Output: a market map diagram description + key insight about where {{company_name}} sits in this structure"
                ),
            },
            {
                "step": 2,
                "label": "Build bottom-up TAM",
                "instruction": "Calculate market size from the customer up, not from analyst reports down",
                "prompt": (
                    "Build a bottom-up market size calculation for {{company_name}} in {{sector}}.\n\n"
                    "Starting from the smallest unit:\n\n"
                    "1. CUSTOMER UNIT: how many potential customers exist in [GEOGRAPHY]?\n"
                    "   (Count from public data: number of businesses of type X, households earning Y, etc.)\n\n"
                    "2. PENETRATION: what % can realistically be served in 5 years by a well-run company?\n"
                    "   (Comparable to an analogous company in a more developed market)\n\n"
                    "3. ARPU: what does one customer pay per year? Build from pricing, not from intuition.\n\n"
                    "4. SAM = (Total addressable customers × penetration rate × ARPU)\n\n"
                    "5. SOM = Year 3 realistic target given my team size, funding, and distribution — "
                    "with specific assumptions for each driver\n\n"
                    "Challenge every number. A VC will."
                ),
            },
        ],
        "featured": True,
        "tags": ["research", "market", "fundraising"],
    },

    {
        "id": "sk_op_101",
        "slug": "mpesa-payment-integration",
        "title": "M-Pesa Payment Integration",
        "tagline": "Integrate Safaricom M-Pesa API for seamless African payments",
        "category": "operations",
        "source": "payment-rails",
        "source_skill": "mpesa",
        "stages": ["seed", "series_a"],
        "startup_types": ["for_profit"],
        "business_models": ["b2c", "marketplace"],
        "industries": ["all"],
        "gap_tags": ["financial_infrastructure", "payments"],
        "difficulty": "hard",
        "time_min": 60,
        "ai_tools": ["claude", "chatgpt"],
        "outcome": "Functional M-Pesa STK Push and B2C disbursement logic with secure callback handling.",
        "why_now": "Mobile money is the heartbeat of African commerce. Getting this right is critical for scaling across the continent.",
        "steps": [
            {
                "step": 1,
                "label": "Configure Daraja Credentials",
                "instruction": "Set up your Safaricom Developer account and extract Consumer Key/Secret.",
                "prompt": (
                    "I need to set up M-Pesa payments for {{company_name}}. "
                    "Using the reference code in skills/mpesa-payment-rails/references/mpesa/, "
                    "explain how to securely configure the Daraja API credentials using environment variables. "
                    "What are the specific security pitfalls to avoid in a {{stage}}-stage production environment?"
                ),
            },
            {
                "step": 2,
                "label": "Implement STK Push Flow",
                "instruction": "Design the end-to-end flow for customer-initiated payments.",
                "prompt": (
                    "Draft the Python service logic for an M-Pesa STK Push (Lipa Na M-Pesa Online) for {{company_name}}. "
                    "Base the logic on the Go implementation in `stk_push_query.go` and `wrappers.go`. "
                    "Include: request initiation, handling the millisecond-level response, and setting up the HTTPS callback listener."
                ),
            },
            {
                "step": 3,
                "label": "Secure Callbacks & Reconciliation",
                "instruction": "Ensure every payment is verified and reconciled without double-spending.",
                "prompt": (
                    "How should {{company_name}} handle M-Pesa callbacks to ensure idempotency? "
                    "Provide a database schema and a Python snippet for the callback endpoint that verifies the Safaricom signature "
                    "and updates the transaction status in our {{sector}} platform."
                ),
            },
        ],
        "featured": True,
        "tags": ["payments", "africa", "mpesa", "operations"],
    },

    {
        "id": "sk_pr_101",
        "slug": "database-scaling-optimization",
        "title": "Database Scaling & Optimization",
        "tagline": "Architecture for 10x growth without downtime",
        "category": "product",
        "source": "database-skills",
        "source_skill": "scaling",
        "stages": ["seed", "series_a"],
        "startup_types": ["for_profit"],
        "business_models": ["all"],
        "industries": ["all"],
        "gap_tags": ["technical_architecture", "scalability"],
        "difficulty": "hard",
        "time_min": 90,
        "ai_tools": ["claude", "chatgpt"],
        "outcome": "Optimized database schema, sharding strategy (if needed), and query performance baseline.",
        "why_now": "Technical debt in the database layer is the hardest to pay back. Scaling right from Seed stage prevents future outages.",
        "steps": [
            {
                "step": 1,
                "label": "Analyze Query Performance",
                "instruction": "Identify bottlenecks in your current {{sector}} database schema.",
                "prompt": (
                    "I am the founder of {{company_name}}. Our current database is [DATABASE TYPE]. "
                    "Using the best practices from skills/database-skills/references/, "
                    "show me how to use EXPLAIN ANALYZE to identify the top 3 slowest queries "
                    "and suggest specific indexing strategies for our {{sector}} data model."
                ),
            },
            {
                "step": 2,
                "label": "Design Sharding Strategy",
                "instruction": "Plan for horizontal scaling using Vitess or similar technology.",
                "prompt": (
                    "{{company_name}} is approaching 1M users. Based on the Vitess/MySQL patterns "
                    "in skills/database-skills/references/vitess/, design a sharding key strategy "
                    "for our user and transaction tables. How do we ensure cross-shard queries stay performant?"
                ),
            },
            {
                "step": 3,
                "label": "Implement Non-Blocking Migrations",
                "instruction": "Deploy schema changes without maintenance windows.",
                "prompt": (
                    "We need to add a complex column to our production {{sector}} database. "
                    "Explain the non-blocking migration workflow using PlanetScale or Vitess patterns "
                    "found in the database-skills reference. Include the safe rollback procedure."
                ),
            },
        ],
        "featured": True,
        "tags": ["database", "scaling", "architecture", "product"],
    },
]


# ── Database Load & Seeding ───────────────────────────────────────────────────

async def load_skills_from_db():
    """
    Loads skills from the database. If database is empty, seeds it with
    the static skills library.
    """
    global SKILL_LIBRARY
    from app.database import engine
    from sqlalchemy.future import select
    from sqlalchemy.ext.asyncio import AsyncSession
    from app.models.skills import Skill

    try:
        async with AsyncSession(engine) as db:
            result = await db.execute(select(Skill))
            skills = result.scalars().all()
            if not skills:
                print("[SKILLS] Database is empty, seeding from static library...")
                for item in STATIC_SKILLS:
                    db_skill = Skill(
                        id=item["id"],
                        slug=item["slug"],
                        title=item["title"],
                        tagline=item.get("tagline"),
                        category=item.get("category"),
                        source=item.get("source"),
                        source_skill=item.get("source_skill"),
                        stages=item.get("stages", []),
                        startup_types=item.get("startup_types", []),
                        business_models=item.get("business_models", []),
                        industries=item.get("industries", []),
                        gap_tags=item.get("gap_tags", []),
                        difficulty=item.get("difficulty"),
                        time_min=item.get("time_min"),
                        ai_tools=item.get("ai_tools", []),
                        outcome=item.get("outcome"),
                        why_now=item.get("why_now"),
                        steps=item.get("steps", []),
                        featured=item.get("featured", False),
                        tags=item.get("tags", []),
                    )
                    db.add(db_skill)
                await db.commit()
                # Query again
                result = await db.execute(select(Skill))
                skills = result.scalars().all()
            
            # Populate cache list
            SKILL_LIBRARY.clear()
            for s in skills:
                SKILL_LIBRARY.append({
                    "id": s.id,
                    "slug": s.slug,
                    "title": s.title,
                    "tagline": s.tagline,
                    "category": s.category,
                    "source": s.source,
                    "source_skill": s.source_skill,
                    "stages": s.stages,
                    "startup_types": s.startup_types,
                    "business_models": s.business_models,
                    "industries": s.industries,
                    "gap_tags": s.gap_tags,
                    "difficulty": s.difficulty,
                    "time_min": s.time_min,
                    "ai_tools": s.ai_tools,
                    "outcome": s.outcome,
                    "why_now": s.why_now,
                    "steps": s.steps,
                    "featured": s.featured,
                    "tags": s.tags,
                })
            print(f"[SKILLS] Loaded {len(SKILL_LIBRARY)} skills into memory cache.")
    except Exception as e:
        print(f"[WARN] Failed to load/seed skills: {e}")
        # Fallback to static skills if DB fails
        SKILL_LIBRARY.clear()
        SKILL_LIBRARY.extend(STATIC_SKILLS)


# Ensure cache has something even before async load runs
if not SKILL_LIBRARY:
    SKILL_LIBRARY.extend(STATIC_SKILLS)


# ── Context scoring ───────────────────────────────────────────────────────────

def score_skill(skill: dict, context: dict) -> float:
    """
    Score a skill's relevance to a founder context.
    Returns a float 0.0 – 1.0.
    """
    score = 0.5  # baseline

    stage = context.get("stage", "pre_seed")
    startup_type = context.get("startup_type", "for_profit")
    business_model = context.get("business_model", "b2b")
    gaps = set(context.get("gaps", []))
    industry = context.get("industry", "general")

    # Stage match
    if "all" in skill["stages"] or stage in skill["stages"]:
        score += 0.2
    else:
        score -= 0.2

    # Startup type match
    if "all" in skill["startup_types"] or startup_type in skill["startup_types"]:
        score += 0.1

    # Business model match
    if "all" in skill["business_models"] or business_model in skill["business_models"]:
        score += 0.05

    # Gap match (highest signal)
    skill_gaps = set(skill.get("gap_tags", []))
    gap_overlap = gaps & skill_gaps
    score += len(gap_overlap) * 0.15

    # Featured bonus
    if skill.get("featured"):
        score += 0.05

    return min(1.0, max(0.0, score))


def get_recommended_skills(context: dict, limit: int = 6) -> list[dict]:
    """Return top-N skills scored for this founder context."""
    library = SKILL_LIBRARY if SKILL_LIBRARY else STATIC_SKILLS
    scored = [(skill, score_skill(skill, context)) for skill in library]
    scored.sort(key=lambda x: x[1], reverse=True)
    result = []
    for skill, score in scored[:limit]:
        result.append({**skill, "relevance_score": round(score, 2)})
    return result


def get_skills_by_gap(gap_tag: str) -> list[dict]:
    """Return all skills that address a specific founder gap."""
    library = SKILL_LIBRARY if SKILL_LIBRARY else STATIC_SKILLS
    return [s for s in library if gap_tag in s.get("gap_tags", [])]


def get_skills_by_category(category: str) -> list[dict]:
    """Return all skills in a category."""
    library = SKILL_LIBRARY if SKILL_LIBRARY else STATIC_SKILLS
    if category == "all":
        return library
    return [s for s in library if s["category"] == category]


def get_all_skills() -> list[dict]:
    return SKILL_LIBRARY if SKILL_LIBRARY else STATIC_SKILLS

