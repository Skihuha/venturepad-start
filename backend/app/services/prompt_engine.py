"""
VenturePrep — Prompt Engine
The authoritative prompt data store with full metadata for intelligent filtering.
"""
from __future__ import annotations
from typing import Optional

# ─── Founder Context Schema ───────────────────────────────────────────────────

class FounderContext:
    def __init__(
        self,
        startup_type: str = "for_profit",   # for_profit | non_profit | hybrid
        industry: str = "general",           # fintech | ecommerce | saas | health | agri | edtech | logistics | general
        business_model: str = "b2b",         # b2b | b2c | marketplace | platform | d2c
        stage: str = "idea",                 # idea | pre_seed | seed | series_a
        geography: str = "africa",
        has_revenue: bool = False,
        has_users: bool = False,
        has_product: bool = False,
    ):
        self.startup_type = startup_type
        self.industry = industry
        self.business_model = business_model
        self.stage = stage
        self.geography = geography
        self.has_revenue = has_revenue
        self.has_users = has_users
        self.has_product = has_product

    @classmethod
    def from_dict(cls, data: dict) -> "FounderContext":
        signals = data.get("maturity_signals", {})
        return cls(
            startup_type=data.get("startup_type", "for_profit"),
            industry=data.get("industry", "general"),
            business_model=data.get("business_model", "b2b"),
            stage=data.get("stage", "idea"),
            geography=data.get("geography", "africa"),
            has_revenue=signals.get("has_revenue", False),
            has_users=signals.get("has_users", False),
            has_product=signals.get("has_product", False),
        )

    def to_dict(self) -> dict:
        return {
            "startup_type": self.startup_type,
            "industry": self.industry,
            "business_model": self.business_model,
            "stage": self.stage,
            "geography": self.geography,
            "maturity_signals": {
                "has_revenue": self.has_revenue,
                "has_users": self.has_users,
                "has_product": self.has_product,
            },
        }


# ─── Prompt Schema ────────────────────────────────────────────────────────────

PROMPT_LIBRARY: list[dict] = [

    # ══════════════════════════════════════════════════════════════
    # PROBLEM CLARITY
    # ══════════════════════════════════════════════════════════════
    {
        "id": "pc_01",
        "category": "Problem Clarity",
        "title": "Prove the Problem Exists",
        "text": (
            "You are a skeptical investor who has heard 500 pitches. I'm building in {{industry}}.\n\n"
            "My problem statement: [PASTE YOUR PROBLEM STATEMENT]\n\n"
            "Challenge this in 4 ways:\n"
            "1. Is this a real problem or a founder assumption?\n"
            "2. How are people solving it TODAY without my product? (If they aren't, it may not hurt enough.)\n"
            "3. What evidence would convince a VC this pain is widespread and deep — not niche and mild?\n"
            "4. What's the simplest counter-argument — 'people already use X for this'?\n\n"
            "Then: rewrite my problem statement so it is specific, evidence-backed, and investor-grade."
        ),
        "applicable_stages": ["idea", "pre_seed"],
        "applicable_startup_types": ["for_profit", "non_profit", "hybrid"],
        "applicable_industries": ["*"],
        "applicable_models": ["*"],
        "difficulty": "medium",
        "signal_value": 0.95,
        "prerequisites": [],
        "anti_patterns": ["vague problem", "assumed pain"],
        "outcome_type": "Problem Validation",
        "time_to_complete": "20 min",
        "group": "deep_thinking",
        "why_shown": "Founders at idea stage most often skip rigorous problem validation.",
    },
    {
        "id": "pc_02",
        "category": "Problem Clarity",
        "title": "One Customer. One Pain. Full Depth.",
        "text": (
            "I'm building for {{industry}} ({{stage}} stage, {{business_model}}).\n\n"
            "Describe ONE specific person who has this problem RIGHT NOW:\n"
            "- Their job title or daily context\n"
            "- What they do today instead of using my solution\n"
            "- The hidden cost of that workaround (time, money, dignity)\n"
            "- The moment in their week where this pain is sharpest\n"
            "- What would make them switch immediately\n\n"
            "This is NOT a persona template. This is a specific human with a specific problem. "
            "If you cannot write this person in 150 words with sharp detail, the problem isn't clear enough."
        ),
        "applicable_stages": ["idea", "pre_seed", "seed"],
        "applicable_startup_types": ["for_profit", "non_profit", "hybrid"],
        "applicable_industries": ["*"],
        "applicable_models": ["b2b", "b2c", "marketplace"],
        "difficulty": "medium",
        "signal_value": 0.9,
        "prerequisites": [],
        "anti_patterns": ["generic persona", "demographic not psychographic"],
        "outcome_type": "Customer Empathy",
        "time_to_complete": "15 min",
        "group": "quick_wins",
        "why_shown": "Most founders describe a customer archetype, not a human. This forces specificity.",
    },

    # ══════════════════════════════════════════════════════════════
    # CUSTOMER UNDERSTANDING
    # ══════════════════════════════════════════════════════════════
    {
        "id": "cu_01",
        "category": "Customer Understanding",
        "title": "Mom Test Interview Script",
        "text": (
            "Write a 10-question customer discovery interview script for {{company_name}} in {{industry}}.\n\n"
            "Target interview subject: [WHO YOU'RE INTERVIEWING]\n\n"
            "Follow the Mom Test principles:\n"
            "- Never ask if they'd use your product\n"
            "- Never pitch during the interview\n"
            "- Ask about their past behaviour, not future intentions\n\n"
            "Script structure:\n"
            "1. Warm-up (context, make them relax)\n"
            "2. Current behaviour questions (what do they do TODAY?)\n"
            "3. Frequency and severity questions\n"
            "4. Workaround deep-dive (what have they tried? Why did it fail?)\n"
            "5. Decision and budget questions (if B2B: who approves payment? How much?)\n"
            "6. Close (who else should I talk to?)\n\n"
            "Also include:\n"
            "- 3 answers that would confirm this is a real problem\n"
            "- 3 answers that would tell you to pivot"
        ),
        "applicable_stages": ["idea", "pre_seed", "seed"],
        "applicable_startup_types": ["for_profit", "non_profit", "hybrid"],
        "applicable_industries": ["*"],
        "applicable_models": ["*"],
        "difficulty": "low",
        "signal_value": 0.88,
        "prerequisites": ["pc_01"],
        "anti_patterns": ["asking about future behaviour", "pitching in discovery"],
        "outcome_type": "Discovery Script",
        "time_to_complete": "20 min",
        "group": "quick_wins",
        "why_shown": "Structured discovery prevents confirmation bias.",
    },
    {
        "id": "cu_02",
        "category": "Customer Understanding",
        "title": "Paying vs. Non-Paying: The Real Difference",
        "text": (
            "I have users at {{stage}} stage in {{industry}}. Some pay. Some don't.\n\n"
            "My paying customers: [DESCRIBE]\n"
            "My non-paying users: [DESCRIBE]\n\n"
            "Analyse the delta:\n"
            "1. What do paying customers have in common that free users don't?\n"
            "2. What moment made them decide to pay?\n"
            "3. What objection is blocking free users from converting?\n"
            "4. Is there a pattern by: company size / role / geography / urgency?\n\n"
            "Then: give me a 3-question qualifying script to identify my next 10 paying customers "
            "before I spend time selling to them."
        ),
        "applicable_stages": ["seed", "series_a"],
        "applicable_startup_types": ["for_profit"],
        "applicable_industries": ["*"],
        "applicable_models": ["b2b", "b2c", "marketplace", "platform"],
        "difficulty": "medium",
        "signal_value": 0.92,
        "prerequisites": ["cu_01"],
        "anti_patterns": ["treating all users the same"],
        "outcome_type": "ICP Sharpening",
        "time_to_complete": "25 min",
        "group": "deep_thinking",
        "why_shown": "Revenue clarity requires segmenting who actually pays and why.",
    },

    # ══════════════════════════════════════════════════════════════
    # VALUE PROPOSITION
    # ══════════════════════════════════════════════════════════════
    {
        "id": "vp_01",
        "category": "Value Proposition",
        "title": "One-Liner Stress Test",
        "text": (
            "I'm the founder of {{company_name}}, a {{stage}}-stage {{industry}} startup.\n\n"
            "My current one-liner: [YOUR ONE-LINER]\n\n"
            "Tear it apart like a Sequoia partner seeing 20 pitches today:\n"
            "1. Is the market claim specific or vague?\n"
            "2. Who is the 'for X who Y' — and is that customer recognizable?\n"
            "3. What competitor does this position against? Is the differentiation clear?\n"
            "4. Is there a bold enough implicit promise?\n\n"
            "Then rewrite 5 versions, each optimizing for a different lens:\n"
            "- Market size signal\n"
            "- Traction signal\n"
            "- Team authority signal\n"
            "- Timing/urgency signal\n"
            "- Defensibility signal"
        ),
        "applicable_stages": ["idea", "pre_seed", "seed", "series_a"],
        "applicable_startup_types": ["for_profit"],
        "applicable_industries": ["*"],
        "applicable_models": ["*"],
        "difficulty": "medium",
        "signal_value": 0.93,
        "prerequisites": [],
        "anti_patterns": ["generic positioning", "features not outcomes"],
        "outcome_type": "Pitch Clarity",
        "time_to_complete": "15 min",
        "group": "quick_wins",
        "why_shown": "The one-liner is the highest-leverage sentence in fundraising.",
    },
    {
        "id": "vp_02",
        "category": "Value Proposition",
        "title": "Before/After/Bridge Framework",
        "text": (
            "I'm building {{company_name}} in {{industry}} for {{business_model}} customers.\n\n"
            "Write the Before/After/Bridge narrative:\n\n"
            "BEFORE (without my product):\n"
            "- What is the customer's world like? What frustrations define their day?\n"
            "- What resources (time/money/attention) are wasted?\n"
            "- What does failure look like?\n\n"
            "AFTER (with my product):\n"
            "- What has changed concretely? (specific outcomes)\n"
            "- What does a great day look like now?\n\n"
            "BRIDGE (how we get them there):\n"
            "- What is the mechanism that creates the transformation?\n"
            "- Why only we can do this in this way?\n\n"
            "This is NOT a pitch. This is a worldview. Write it in the customer's language, not yours."
        ),
        "applicable_stages": ["pre_seed", "seed"],
        "applicable_startup_types": ["for_profit", "non_profit"],
        "applicable_industries": ["*"],
        "applicable_models": ["*"],
        "difficulty": "medium",
        "signal_value": 0.87,
        "prerequisites": ["pc_02"],
        "anti_patterns": ["feature list", "technical description"],
        "outcome_type": "Narrative Framework",
        "time_to_complete": "20 min",
        "group": "deep_thinking",
        "why_shown": "Investors invest in transformation, not features.",
    },

    # ══════════════════════════════════════════════════════════════
    # DISTRIBUTION / GO-TO-MARKET
    # ══════════════════════════════════════════════════════════════
    {
        "id": "gtm_01",
        "category": "Distribution / Go-To-Market",
        "title": "First 100 Customers: The Unscalable Plan",
        "text": (
            "I'm at {{stage}} stage in {{industry}} with a {{business_model}} model.\n\n"
            "I need my first 100 paying customers. Design the deliberately unscalable path:\n\n"
            "1. Where do these 100 people physically or digitally exist right now?\n"
            "2. What's the most direct path to a live conversation with them? "
            "(Not a landing page. Not ads. A conversation.)\n"
            "3. What can I offer them that no scaled company would ever offer? "
            "(White-glove, custom, founder-led)\n"
            "4. What does success look like at 100 customers that I can't fake?\n"
            "5. What should I NOT do yet because it's a distraction from customer 1-100?\n\n"
            "Remember: the goal is not efficiency. It's learning. Efficiency comes later."
        ),
        "applicable_stages": ["idea", "pre_seed", "seed"],
        "applicable_startup_types": ["for_profit"],
        "applicable_industries": ["*"],
        "applicable_models": ["*"],
        "difficulty": "medium",
        "signal_value": 0.94,
        "prerequisites": ["cu_01"],
        "anti_patterns": ["ads before product-channel fit", "scaling before learning"],
        "outcome_type": "GTM Plan",
        "time_to_complete": "25 min",
        "group": "deep_thinking",
        "why_shown": "Early distribution requires tactics that don't scale but deliver truth.",
    },
    {
        "id": "gtm_02",
        "category": "Distribution / Go-To-Market",
        "title": "Africa Market Entry: 6 Pillars",
        "text": (
            "I'm launching {{company_name}} in {{industry}} in [TARGET AFRICAN MARKET].\n\n"
            "Build my market entry strategy across 6 pillars:\n"
            "1. Regulatory: licenses required, data localisation, sector rules\n"
            "2. Distribution reality: mobile penetration, last-mile channels, agent networks\n"
            "3. Payment infrastructure: M-Pesa/mobile money, bank penetration, cash economy\n"
            "4. Partnership map: telcos, NGOs, government entities as distribution levers\n"
            "5. Pricing: willingness to pay at different income tiers, freemium viability\n"
            "6. Localisation: language, trust signals, UI conventions\n\n"
            "For each pillar: what does success look like in 90 days?\n\n"
            "Also: 5 mistakes that kill Africa market entries in {{industry}} specifically."
        ),
        "applicable_stages": ["pre_seed", "seed", "series_a"],
        "applicable_startup_types": ["for_profit", "non_profit"],
        "applicable_industries": ["*"],
        "applicable_models": ["*"],
        "difficulty": "high",
        "signal_value": 0.91,
        "prerequisites": [],
        "anti_patterns": ["copying Western GTM playbooks directly"],
        "outcome_type": "Market Entry Plan",
        "time_to_complete": "60 min",
        "group": "deep_thinking",
        "why_shown": "Africa market entry fails when founders apply Silicon Valley playbooks without adaptation.",
    },
    {
        "id": "gtm_03",
        "category": "Distribution / Go-To-Market",
        "title": "Channel vs. Direct: Which to Choose First",
        "text": (
            "My {{stage}}-stage {{business_model}} startup in {{industry}} needs to decide: "
            "sell direct or build through channel partners?\n\n"
            "Help me decide by analysing:\n"
            "1. What does direct selling look like at my scale? Cost, speed, control?\n"
            "2. Who would be ideal channel partners in {{industry}} in Africa?\n"
            "3. What % of margin am I giving up for the distribution leverage?\n"
            "4. What's the channel partnership timeline to first revenue?\n"
            "5. What control do I lose if I go channel-first — and does it matter at {{stage}}?\n\n"
            "Recommendation: which channel to use in the first 6 months and why."
        ),
        "applicable_stages": ["pre_seed", "seed"],
        "applicable_startup_types": ["for_profit"],
        "applicable_industries": ["*"],
        "applicable_models": ["b2b", "marketplace"],
        "difficulty": "medium",
        "signal_value": 0.84,
        "prerequisites": ["gtm_01"],
        "anti_patterns": ["channel without direct validation first"],
        "outcome_type": "Distribution Decision",
        "time_to_complete": "30 min",
        "group": "deep_thinking",
        "why_shown": "B2B founders often skip direct and go channel too early.",
    },

    # ══════════════════════════════════════════════════════════════
    # REVENUE MODEL
    # ══════════════════════════════════════════════════════════════
    {
        "id": "rev_01",
        "category": "Revenue Model",
        "title": "Revenue Model Stress Test",
        "text": (
            "My {{business_model}} business in {{industry}} at {{stage}} stage has this revenue model: "
            "[DESCRIBE YOUR MODEL]\n\n"
            "Stress test it across 5 dimensions:\n"
            "1. Willingness to pay: Why would someone pay THIS amount rather than X% less?\n"
            "2. Timing of payment: Can you charge before delivering value? "
            "(Subscriptions > invoices at seed stage)\n"
            "3. Churn risk: What makes someone STOP paying? How long is your at-risk window?\n"
            "4. Expansion revenue: Does usage naturally grow over time, or must you actively upsell?\n"
            "5. Unit economics trajectory: Does the LTV:CAC improve as you scale, or get worse?\n\n"
            "Then: The 3 changes to my pricing model that would make a VC most excited."
        ),
        "applicable_stages": ["pre_seed", "seed", "series_a"],
        "applicable_startup_types": ["for_profit"],
        "applicable_industries": ["*"],
        "applicable_models": ["b2b", "b2c", "marketplace", "platform"],
        "difficulty": "high",
        "signal_value": 0.93,
        "prerequisites": [],
        "anti_patterns": ["pricing based on cost not value", "one-size-fits-all pricing"],
        "outcome_type": "Revenue Clarity",
        "time_to_complete": "40 min",
        "group": "deep_thinking",
        "why_shown": "Most early-stage founders have not pressure-tested their pricing logic.",
    },
    {
        "id": "rev_02",
        "category": "Revenue Model",
        "title": "Impact Funding Model (Non-Profit)",
        "text": (
            "I'm building a {{startup_type}} in {{industry}} at {{stage}} stage.\n\n"
            "Design my sustainable funding model across 4 sources:\n"
            "1. Grant funding: Which foundations fund {{industry}} work in Africa? "
            "What do their rubrics prioritize?\n"
            "2. Impact investment: What returns do impact investors expect? "
            "How do I shape my model to match?\n"
            "3. Earned income: What service can I charge for that aligns with my mission "
            "without compromising it?\n"
            "4. Partnerships: Which corporate partners would fund this for brand or CSR reasons?\n\n"
            "For each source: realistic timeline to first funding, % of budget it can cover, "
            "and the one thing I must demonstrate before they'll commit."
        ),
        "applicable_stages": ["idea", "pre_seed", "seed"],
        "applicable_startup_types": ["non_profit", "hybrid"],
        "applicable_industries": ["*"],
        "applicable_models": ["*"],
        "difficulty": "medium",
        "signal_value": 0.95,
        "prerequisites": [],
        "anti_patterns": ["relying only on grants", "ignoring earned income"],
        "outcome_type": "Funding Strategy",
        "time_to_complete": "35 min",
        "group": "deep_thinking",
        "why_shown": "Non-profits need blended funding models for sustainability.",
    },

    # ══════════════════════════════════════════════════════════════
    # PRODUCT VALIDATION
    # ══════════════════════════════════════════════════════════════
    {
        "id": "pv_01",
        "category": "Product Validation",
        "title": "The Minimum Honest Test",
        "text": (
            "I'm at {{stage}} stage building in {{industry}}. My hypothesis: [STATE YOUR HYPOTHESIS]\n\n"
            "Design the smallest possible test that would tell me if this hypothesis is TRUE OR FALSE "
            "within 2 weeks, using only the resources I have right now:\n\n"
            "1. What is the ONE question this test must answer?\n"
            "2. What would a 'yes' look like? (Specific, not 'people seemed interested')\n"
            "3. What would a 'no' look like?\n"
            "4. What's the cheapest way to simulate the core experience for 5 real humans?\n"
            "5. What would I build/spend/risk — and is there a lower-risk version of that test?\n\n"
            "No code required. No infrastructure. Just a test that produces a true signal."
        ),
        "applicable_stages": ["idea", "pre_seed"],
        "applicable_startup_types": ["for_profit", "non_profit", "hybrid"],
        "applicable_industries": ["*"],
        "applicable_models": ["*"],
        "difficulty": "medium",
        "signal_value": 0.97,
        "prerequisites": ["pc_01"],
        "anti_patterns": ["building before testing", "fake door tests with no follow-up"],
        "outcome_type": "Validation Experiment",
        "time_to_complete": "20 min",
        "group": "quick_wins",
        "why_shown": "Idea-stage founders must validate cheaply before building expensively.",
    },
    {
        "id": "pv_02",
        "category": "Product Validation",
        "title": "PMF Signal Audit",
        "text": (
            "Conduct a Product-Market Fit audit for {{company_name}} ({{stage}} stage, {{industry}}).\n\n"
            "Evaluate against 5 PMF signals:\n"
            "1. Retention: What is your D7, D30, D90 retention? What's benchmark for {{industry}}?\n"
            "2. NPS/Referral: Do customers bring other customers unprompted?\n"
            "3. Organic demand: What % of signups come inbound vs paid?\n"
            "4. Pricing power: Have you raised prices? Did churn increase?\n"
            "5. The disappointed test: What % would be 'very disappointed' if your product disappeared? "
            "(40%+ = PMF signal)\n\n"
            "For each signal: current state, benchmark for {{industry}} at {{stage}}, interpretation.\n\n"
            "Final verdict: Pre-PMF / PMF-approaching / PMF-achieved — and what must change before you raise."
        ),
        "applicable_stages": ["seed", "series_a"],
        "applicable_startup_types": ["for_profit"],
        "applicable_industries": ["*"],
        "applicable_models": ["*"],
        "difficulty": "high",
        "signal_value": 0.96,
        "prerequisites": [],
        "anti_patterns": ["raising before checking PMF signals"],
        "outcome_type": "PMF Assessment",
        "time_to_complete": "35 min",
        "group": "deep_thinking",
        "why_shown": "Seed founders need clarity on where they stand on PMF before raising the next round.",
    },

    # ══════════════════════════════════════════════════════════════
    # METRICS & ANALYTICS
    # ══════════════════════════════════════════════════════════════
    {
        "id": "ma_01",
        "category": "Metrics & Analytics",
        "title": "North Star Metric Design",
        "text": (
            "I'm building {{company_name}} in {{industry}} with a {{business_model}} model at {{stage}} stage.\n\n"
            "Help me define my North Star Metric:\n\n"
            "1. What is the single metric that best captures whether customers are getting value?\n"
            "   (Not revenue — the VALUE metric that leads to revenue)\n"
            "2. Why is this the right metric and not these alternatives: [LIST 2-3 OTHERS]\n"
            "3. How do I measure it accurately with my current infrastructure?\n"
            "4. What are the 3 input metrics that most directly drive the North Star?\n"
            "5. What is a realistic 90-day target that would signal we're on the right track?\n\n"
            "Anti-pattern check: reject any metric that can be gamed without delivering real value."
        ),
        "applicable_stages": ["pre_seed", "seed", "series_a"],
        "applicable_startup_types": ["for_profit"],
        "applicable_industries": ["*"],
        "applicable_models": ["*"],
        "difficulty": "medium",
        "signal_value": 0.9,
        "prerequisites": [],
        "anti_patterns": ["vanity metrics", "revenue as north star at early stage"],
        "outcome_type": "Metric Framework",
        "time_to_complete": "25 min",
        "group": "deep_thinking",
        "why_shown": "Without a clear north star, teams optimize for the wrong things.",
    },
    {
        "id": "ma_02",
        "category": "Metrics & Analytics",
        "title": "Unit Economics: Investor-Grade Model",
        "text": (
            "Build a unit economics model for {{company_name}} ({{stage}} stage, {{industry}}).\n\n"
            "My numbers: [PASTE CAC, LTV, CHURN, ARPU, GROSS MARGIN OR BEST ESTIMATES]\n\n"
            "Calculate and interpret:\n"
            "1. LTV:CAC ratio — current vs target (3x minimum for seed-stage VC interest)\n"
            "2. Payback period — how many months to recover CAC at current margin?\n"
            "3. Contribution margin — does each unit profit before fixed costs?\n"
            "4. The 'magic number': new ARR / prior quarter S&M spend\n"
            "5. Gross margin trajectory — improving or deteriorating as you scale?\n\n"
            "For each metric: current state, what's investor-grade for {{industry}} at {{stage}}, "
            "and the single lever that moves it most.\n\n"
            "Then: the 3-sentence unit economics story I tell investors."
        ),
        "applicable_stages": ["seed", "series_a"],
        "applicable_startup_types": ["for_profit"],
        "applicable_industries": ["*"],
        "applicable_models": ["b2b", "marketplace", "platform"],
        "difficulty": "high",
        "signal_value": 0.95,
        "prerequisites": ["rev_01"],
        "anti_patterns": ["presenting LTV without margin clarity"],
        "outcome_type": "Financial Model",
        "time_to_complete": "45 min",
        "group": "deep_thinking",
        "why_shown": "Unit economics literacy is non-negotiable at seed and series A.",
    },

    # ══════════════════════════════════════════════════════════════
    # FUNDRAISING READINESS
    # ══════════════════════════════════════════════════════════════
    {
        "id": "fr_01",
        "category": "Fundraising Readiness",
        "title": "Due Diligence War Room",
        "text": (
            "You are a senior VC partner conducting due diligence on {{company_name}}, "
            "a {{stage}}-stage {{industry}} startup.\n\n"
            "For each category, list the 3 hardest questions you'd ask and what a red flag vs "
            "green flag answer looks like:\n\n"
            "1. Market: size, growth rate, defensibility of the niche\n"
            "2. Traction: quality of metrics, not just the numbers\n"
            "3. Team: relevant experience, gaps, co-founder dynamics\n"
            "4. Business Model: unit economics, payback, gross margin\n"
            "5. Moat: what stops a well-funded competitor copying this in 18 months?\n"
            "6. Risks: regulatory, execution, market timing\n\n"
            "For each red flag: how the founder should address it proactively before the meeting."
        ),
        "applicable_stages": ["seed", "series_a"],
        "applicable_startup_types": ["for_profit"],
        "applicable_industries": ["*"],
        "applicable_models": ["*"],
        "difficulty": "high",
        "signal_value": 0.97,
        "prerequisites": ["ma_01"],
        "anti_patterns": ["preparing only the deck, not the Q&A"],
        "outcome_type": "DD Preparation",
        "time_to_complete": "60 min",
        "group": "deep_thinking",
        "why_shown": "Most founders rehearse the pitch but not the interrogation that follows.",
    },
    {
        "id": "fr_02",
        "category": "Fundraising Readiness",
        "title": "VC Cold Email Sequence: Africa",
        "text": (
            "Write a 5-part cold email sequence targeting African VC investors for {{company_name}}, "
            "a {{stage}}-stage {{industry}} startup.\n\n"
            "My traction in 2 sentences: [PASTE]\n\n"
            "Each email:\n"
            "- Email 1: Pattern interrupt + 1 compelling metric + clear ask (no deck yet)\n"
            "- Email 2 (Day 3): Social proof or press angle + different value framing\n"
            "- Email 3 (Day 7): Pivot — address the unstated objection\n"
            "- Email 4 (Day 14): Last touch — genuine, no pressure\n"
            "- Email 5 (Day 30): Momentum re-opener with progress update\n\n"
            "Each email: max 80 words. Subject line included. No assumptions about warm intro."
        ),
        "applicable_stages": ["pre_seed", "seed", "series_a"],
        "applicable_startup_types": ["for_profit"],
        "applicable_industries": ["*"],
        "applicable_models": ["*"],
        "difficulty": "medium",
        "signal_value": 0.89,
        "prerequisites": ["vp_01"],
        "anti_patterns": ["attaching deck on first email", "no clear ask"],
        "outcome_type": "Outreach Sequence",
        "time_to_complete": "20 min",
        "group": "quick_wins",
        "why_shown": "Cold outreach to African VCs requires a different rhythm than US playbooks.",
    },
    {
        "id": "fr_03",
        "category": "Fundraising Readiness",
        "title": "Grant Application Framework (Non-Dilutive)",
        "text": (
            "Write a compelling grant narrative for {{company_name}} ({{industry}}, {{stage}} stage) "
            "applying for impact funding in Africa.\n\n"
            "Grant criteria: [PASTE BRIEF OR CRITERIA]\n\n"
            "Build the narrative:\n"
            "1. Problem (quantified pain, lived experience)\n"
            "2. Solution (theory of change, not product description)\n"
            "3. Evidence of impact (traction, testimonials, data)\n"
            "4. Sustainability plan (what happens when grant ends?)\n"
            "5. Team credibility (why YOU specifically?)\n"
            "6. Budget justification (every dollar tied to an outcome metric)\n\n"
            "Use 'show don't tell' throughout. Reviewers read 200 applications — yours must feel inevitable."
        ),
        "applicable_stages": ["idea", "pre_seed", "seed"],
        "applicable_startup_types": ["non_profit", "hybrid"],
        "applicable_industries": ["*"],
        "applicable_models": ["*"],
        "difficulty": "medium",
        "signal_value": 0.92,
        "prerequisites": [],
        "anti_patterns": ["copying template language", "weak theory of change"],
        "outcome_type": "Grant Narrative",
        "time_to_complete": "45 min",
        "group": "deep_thinking",
        "why_shown": "Non-dilutive grant funding is underutilized by African founders.",
    },

    # ══════════════════════════════════════════════════════════════
    # OPERATIONS & SCALING
    # ══════════════════════════════════════════════════════════════
    {
        "id": "ops_01",
        "category": "Operations & Scaling",
        "title": "First 3 Hires: Build vs. Buy vs. Borrow",
        "text": (
            "I'm at {{stage}} stage in {{industry}} and need to make my first 3 hires.\n\n"
            "For each hire:\n"
            "1. What role do I need MOST urgently — and is it a founder gap or a scale gap?\n"
            "2. Should I hire full-time, contract, or use an advisor model?\n"
            "3. What is the 90-day output I'd use to judge whether this was the right hire?\n"
            "4. What's the minimum equity/salary package that's fair but doesn't kill my runway?\n"
            "5. What is the one interview question that reveals whether they can work at {{stage}} stage?\n\n"
            "Warning: at {{stage}} stage, one wrong hire can set you back 6 months."
        ),
        "applicable_stages": ["pre_seed", "seed"],
        "applicable_startup_types": ["for_profit"],
        "applicable_industries": ["*"],
        "applicable_models": ["*"],
        "difficulty": "high",
        "signal_value": 0.88,
        "prerequisites": [],
        "anti_patterns": ["hiring for comfort not gap", "hiring too fast under investor pressure"],
        "outcome_type": "Hiring Decision",
        "time_to_complete": "40 min",
        "group": "deep_thinking",
        "why_shown": "Early hiring is one of the highest-stakes decisions a founder makes.",
    },

    # ══════════════════════════════════════════════════════════════
    # RISK & ASSUMPTIONS
    # ══════════════════════════════════════════════════════════════
    {
        "id": "ra_01",
        "category": "Risk & Assumptions",
        "title": "Assumption Kill List",
        "text": (
            "I'm building {{company_name}} in {{industry}} at {{stage}} stage.\n\n"
            "List the 10 assumptions my business depends on being TRUE to succeed.\n\n"
            "For each assumption:\n"
            "1. How confident am I that this is true? (0-100%)\n"
            "2. What evidence do I have? (Not 'I believe' — actual data or signals)\n"
            "3. What would happen to the business if this assumption is FALSE?\n"
            "4. How can I test this assumption in 2 weeks or less?\n\n"
            "Rank by: (Impact if false) × (Uncertainty) = Kill Priority\n\n"
            "Focus first on the top 3 Kill Priority assumptions. "
            "If you can't test them, you're building on sand."
        ),
        "applicable_stages": ["idea", "pre_seed", "seed"],
        "applicable_startup_types": ["for_profit", "non_profit", "hybrid"],
        "applicable_industries": ["*"],
        "applicable_models": ["*"],
        "difficulty": "medium",
        "signal_value": 0.96,
        "prerequisites": [],
        "anti_patterns": ["building without surfacing assumptions"],
        "outcome_type": "Risk Map",
        "time_to_complete": "30 min",
        "group": "deep_thinking",
        "why_shown": "Hidden assumptions are the silent killer of early-stage startups.",
    },
    {
        "id": "ra_02",
        "category": "Risk & Assumptions",
        "title": "Regulatory Risk Audit (Fintech / Health)",
        "text": (
            "I'm building {{company_name}} in {{industry}} in [TARGET MARKET].\n\n"
            "Conduct a regulatory risk audit:\n"
            "1. What licenses or approvals do I need before I can operate legally? "
            "(Be specific to {{industry}} in [COUNTRY])\n"
            "2. Which regulatory bodies govern my space? What is their enforcement track record?\n"
            "3. Am I handling customer money, health data, or personal data? "
            "What does that trigger legally?\n"
            "4. What's the worst-case regulatory scenario — and what would it cost?\n"
            "5. How have comparable startups navigated this? "
            "Which have been fined or shut down, and why?\n\n"
            "Priority actions before launch: minimum viable compliance plan."
        ),
        "applicable_stages": ["idea", "pre_seed", "seed"],
        "applicable_startup_types": ["for_profit"],
        "applicable_industries": ["fintech", "health", "edtech", "logistics"],
        "applicable_models": ["*"],
        "difficulty": "high",
        "signal_value": 0.98,
        "prerequisites": [],
        "anti_patterns": ["compliance as an afterthought"],
        "outcome_type": "Compliance Plan",
        "time_to_complete": "45 min",
        "group": "critical_gaps",
        "why_shown": "Regulated industries can be shut down overnight without proper compliance.",
    },
    {
        "id": "ra_03",
        "category": "Risk & Assumptions",
        "title": "Marketplace Liquidity Risk",
        "text": (
            "I'm building a marketplace in {{industry}} at {{stage}} stage.\n\n"
            "Analyse my liquidity bootstrapping problem:\n"
            "1. Which side of the marketplace is harder to acquire: supply or demand? Why?\n"
            "2. What does the minimum viable liquidity look like? "
            "(Enough supply that demand has a real experience)\n"
            "3. What's my 'seeding strategy'? "
            "How do I manufacture liquidity before network effects kick in?\n"
            "4. What happens to my marketplace at low liquidity? "
            "What exits does either side have?\n"
            "5. At what supply:demand ratio does the flywheel become self-sustaining?\n\n"
            "Design a 90-day seeding plan that gets me to minimum viable liquidity."
        ),
        "applicable_stages": ["idea", "pre_seed", "seed"],
        "applicable_startup_types": ["for_profit"],
        "applicable_industries": ["*"],
        "applicable_models": ["marketplace"],
        "difficulty": "high",
        "signal_value": 0.97,
        "prerequisites": ["gtm_01"],
        "anti_patterns": ["building marketplace without seeding plan"],
        "outcome_type": "Liquidity Strategy",
        "time_to_complete": "40 min",
        "group": "critical_gaps",
        "why_shown": "Marketplaces die from the cold-start problem, not lack of funding.",
    },
]
