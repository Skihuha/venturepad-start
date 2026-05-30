# -*- coding: utf-8 -*-
"""
VenturePrep Founder DNA - Branching Question Bank
Calibrated for East Africa and Safari Valley startup ecosystem context.
"""

ROUTING_QUESTIONS = {
    "idea": {
        "id": 101,
        "level": 1,
        "text": "In one sentence — not a pitch, not a description — what made you decide this specific problem was worth your time?",
        "is_open_ended": True,
        "choices": []
    },
    "mvp": {
        "id": 201,
        "level": 1,
        "text": "Your MVP is live. What is the most important thing you have learned from it that you did not expect?",
        "is_open_ended": True,
        "choices": []
    },
    "traction": {
        "id": 301,
        "level": 1,
        "text": "You have early traction. What is the number you look at first thing every morning, and what does it tell you?",
        "is_open_ended": True,
        "choices": []
    },
    "seed": {
        "id": 401,
        "level": 1,
        "text": "You are raising or have raised. What is the hardest question an investor has asked you, and how did you answer it?",
        "is_open_ended": True,
        "choices": []
    }
}

# Safari Valley Scenarios
SCENARIOS = {
    "safaricom": {
        "id": 901,
        "level": 2,
        "text": "Safaricom Business approaches you with a partnership offer to white-label your product under the M-Pesa brand for 30M+ subscribers — but requires 24 months of exclusivity and 40% revenue share. Your runway is 8 months. You:",
        "is_open_ended": False,
        "choices": [
            {"id": "a", "label": "Take it immediately — Safaricom distribution buys 10 years of growth and guarantees survival.", "weight": 2, "archetype_signal": "hustler"},
            {"id": "b", "label": "Decline the exclusivity — giving up customer data ownership and long-term independence is too dangerous.", "weight": 4, "archetype_signal": "missionary"},
            {"id": "c", "label": "Negotiate a phased exclusivity based on real subscriber acquisition milestones in Safari Valley.", "weight": 4, "archetype_signal": "strategist"},
            {"id": "d", "label": "Propose a pilot in Nairobi/Kisumu first without full corporate lock-in to prove actual unit economics.", "weight": 3, "archetype_signal": "operator"}
        ]
    },
    "gov_tender": {
        "id": 902,
        "level": 2,
        "text": "A county government procurement tender lands on your desk worth 4x your current annual revenue — but requires 9 months of cycles, a physical county office, and a 90-day payment lag. You:",
        "is_open_ended": False,
        "choices": [
            {"id": "a", "label": "Decline the distraction — government procurement in East Africa is slow and destroys startup momentum.", "weight": 4, "archetype_signal": "operator"},
            {"id": "b", "label": "Pursue it full throttle — winning government backing establishes unbeatable regulatory moat.", "weight": 3, "archetype_signal": "hustler"},
            {"id": "c", "label": "Partner with a local clearing distributor to handle procurement friction while we focus purely on execution.", "weight": 4, "archetype_signal": "strategist"},
            {"id": "d", "label": "Pitch them a small sandbox trial with one county department before committing resource reallocation.", "weight": 3, "archetype_signal": "builder"}
        ]
    },
    "lagos_competitor": {
        "id": 903,
        "level": 2,
        "text": "A well-funded Lagos-based competitor raises $5M and announces expansion into Kenya with a local team. You have been operating in Nairobi for 18 months. You:",
        "is_open_ended": True,
        "text": "A well-funded Lagos-based competitor raises $5M and announces expansion into Kenya. You have been in Nairobi for 18 months. What do you do in the next 30 days?"
    },
    "talent_drain": {
        "id": 904,
        "level": 2,
        "text": "Your lead engineer got a visa to relocate abroad and has a $180,000 global remote offer. They leave in 4 weeks. Your next fundraising round depends on a launch milestone in 6 weeks. You:",
        "is_open_ended": False,
        "choices": [
            {"id": "a", "label": "Contract them part-time for high hourly rates to guarantee the launch, and start local recruitment immediately.", "weight": 3, "archetype_signal": "operator"},
            {"id": "b", "label": "Promote a junior developer today, split the work, and pivot the product release scope to hit the deadline.", "weight": 3, "archetype_signal": "hustler"},
            {"id": "c", "label": "Offer them immediate equity top-up and a co-founder title to match their conviction with the company's growth.", "weight": 4, "archetype_signal": "missionary"},
            {"id": "d", "label": "Accept their exit gracefully, freeze new features, and present the transition transparently to active investors.", "weight": 4, "archetype_signal": "strategist"}
        ]
    }
}

CONVICTION_QUESTIONS = [
    {
        "id": 801,
        "level": 3,
        "text": "What is the strongest argument against this business? Not the obvious one — the one that actually keeps you up at night.",
        "is_open_ended": True,
        "choices": []
    },
    {
        "id": 802,
        "level": 3,
        "text": "What have you already been wrong about in building this? What did you change because of it?",
        "is_open_ended": True,
        "choices": []
    },
    {
        "id": 803,
        "level": 3,
        "text": "If this fails — and you have to explain why to someone who believed in you — what do you think you will say?",
        "is_open_ended": True,
        "choices": []
    },
    {
        "id": 804,
        "level": 3,
        "text": "When a user tells you they love your product, but active session logs show they haven't logged in for 3 weeks and went back to manual spreadsheets, you believe:",
        "is_open_ended": False,
        "choices": [
            {"id": "a", "label": "They are basically sold; they just have short-term distractions that we'll solve with push notifications.", "weight": 1, "archetype_signal": "delusion"},
            {"id": "b", "label": "The product failed to deliver immediate utility. Polite feedback is a polite lie, and we have zero retention.", "weight": 4, "archetype_signal": "operator"},
            {"id": "c", "label": "We need to re-engage their chama head to mandate usage of our digital ledger system.", "weight": 2, "archetype_signal": "strategist"},
            {"id": "d", "label": "Our payment or cash-out API fee is too high, making manual spreadsheets cheaper.", "weight": 3, "archetype_signal": "builder"}
        ]
    },
    {
        "id": 805,
        "level": 3,
        "text": "A sophisticated investor tells you that a global, well-funded competitor could launch your exact features as a minor update next month. You respond:",
        "is_open_ended": False,
        "choices": [
            {"id": "a", "label": "They won't. They are too corporate and slow, and our local passion is our unbeatable moat.", "weight": 1, "archetype_signal": "delusion"},
            {"id": "b", "label": "Our relationship-trust networks (chamas) cannot be replicated by foreign tech code alone.", "weight": 3, "archetype_signal": "community_catalyst"},
            {"id": "c", "label": "Acknowledge the risk. We would pivot to a deep integration that makes us a distribution node, not an app.", "weight": 4, "archetype_signal": "strategist"},
            {"id": "d", "label": "Our technology stack has proprietary features that would take them 12 months to reverse-engineer.", "weight": 2, "archetype_signal": "builder"}
        ]
    }
]

VOICE_CAPTURE_QUESTION = {
    "id": 850,
    "level": 4,
    "text": "Describe the last time this problem — not your solution, the underlying problem — stopped you from sleeping. What was happening? What were you thinking about?",
    "is_open_ended": True,
    "choices": []
}

# We define Q2 to Q8 for each stage and each path
PATH_QUESTIONS = {
    "idea": {
        "market_thesis": [
            {
                "id": 111, "level": 1,
                "text": "What specific shift — in behaviour, technology, or regulation — makes this the right moment for this idea?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "A regulatory adjustment is opening up access to informal sector finance.", "weight": 3, "archetype_signal": "strategist"},
                    {"id": "b", "label": "Mobile money infrastructure (like M-Pesa API) has matured enough to support automated micro-transactions.", "weight": 4, "archetype_signal": "visionary"},
                    {"id": "c", "label": "Customer frustration with current manual bank and chama solutions has reached a breaking point.", "weight": 4, "archetype_signal": "missionary"}
                ]
            },
            {
                "id": 112, "level": 1,
                "text": "Who is doing the closest thing to this already, and why is their approach insufficient?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "Legacy banks — they prioritize corporate balances and ignore micro-businesses entirely.", "weight": 3, "archetype_signal": "contrarian"},
                    {"id": "b", "label": "Global fintechs — they fail to understand the relationship trust models of East African merchants.", "weight": 4, "archetype_signal": "missionary"},
                    {"id": "c", "label": "Informal networks — they are highly local and fail to provide institutional-scale security.", "weight": 3, "archetype_signal": "builder"}
                ]
            },
            {
                "id": 113, "level": 1,
                "text": "Describe your ideal first customer in one sentence. Not a demographic — a specific person in a specific situation.",
                "is_open_ended": True
            },
            {
                "id": 114, "level": 2,
                "text": "What would need to be true about the market for this to be a $10M business in 5 years?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "We capture 15% of the informal merchant base across major East African urban centres.", "weight": 3, "archetype_signal": "strategist"},
                    {"id": "b", "label": "Our customer acquisition costs remain highly organic through word-of-mouth chamas.", "weight": 4, "archetype_signal": "community_catalyst"},
                    {"id": "c", "label": "We scale from micro-payments to trade credit lending with negligible default rates.", "weight": 4, "archetype_signal": "operator"}
                ]
            },
            {
                "id": 115, "level": 2,
                "text": "You have been working on this for 6 months and have zero users. What do you do next week?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "Tear down the prototype and sit in the shops of 20 prospective users to discover the gap.", "weight": 4, "archetype_signal": "missionary"},
                    {"id": "b", "label": "Run a targeted digital campaign offering cash-back incentives to force early trials.", "weight": 3, "archetype_signal": "hustler"},
                    {"id": "c", "label": "Shift the value proposition to target co-ops and associations who can mandate adoption.", "weight": 4, "archetype_signal": "strategist"}
                ]
            },
            {
                "id": 116, "level": 2,
                "text": "What is the version of this business that fails? Walk me through the mechanics.",
                "is_open_ended": True
            },
            {
                "id": 117, "level": 2,
                "text": "Why are you better positioned to build this than anyone else in East Africa right now?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "I have spent years navigating the regulatory and distributor networks in Safari Valley.", "weight": 4, "archetype_signal": "strategist"},
                    {"id": "b", "label": "I have technical architecture credentials that allow me to build this at a fraction of standard cost.", "weight": 3, "archetype_signal": "builder"},
                    {"id": "c", "label": "My deep personal experience makes me refuse to quit until this problem disappears.", "weight": 4, "archetype_signal": "missionary"}
                ]
            }
        ],
        "execution": [
            {
                "id": 121, "level": 1,
                "text": "What is your main operational bottleneck right now that holds back your speed?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "Engineering speed — translating my design specs into high-fidelity code takes too long.", "weight": 3, "archetype_signal": "builder"},
                    {"id": "b", "label": "Access to early pilot customers who are willing to deal with buggy first versions.", "weight": 4, "archetype_signal": "hustler"},
                    {"id": "c", "label": "Clear decision-making — co-founders debating minor product features rather than shipping.", "weight": 3, "archetype_signal": "operator"}
                ]
            },
            {
                "id": 122, "level": 1,
                "text": "How do you decide what features make it into the absolute smallest pilot product?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "Whatever directly allows a user to save money or earn more today — everything else is waste.", "weight": 4, "archetype_signal": "hustler"},
                    {"id": "b", "label": "The minimal security and ledger architecture that ensures user money is perfectly safe.", "weight": 3, "archetype_signal": "builder"},
                    {"id": "c", "label": "The features that early beta testers keep bringing up in private WhatsApp groups.", "weight": 4, "archetype_signal": "community_catalyst"}
                ]
            },
            {
                "id": 123, "level": 1,
                "text": "Describe the core mechanism of your product. How does a user get value in their first 60 seconds?",
                "is_open_ended": True
            },
            {
                "id": 124, "level": 2,
                "text": "How does your team handle conflicts when two co-founders have opposing product views?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "We build quick A/B tests or landing pages to let actual customer behavior decide.", "weight": 4, "archetype_signal": "operator"},
                    {"id": "b", "label": "The founder with primary domain authority makes the final call, and we execute immediately.", "weight": 3, "archetype_signal": "hustler"},
                    {"id": "c", "label": "We debate until we find the solution that aligns best with our core systemic mission.", "weight": 4, "archetype_signal": "missionary"}
                ]
            },
            {
                "id": 125, "level": 2,
                "text": "When you think about scaling, which operational layer has the highest risk of breaking?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "Customer support and merchant trust — local users need instant dispute resolutions.", "weight": 4, "archetype_signal": "operator"},
                    {"id": "b", "label": "Payment reconciliation across multiple local telecom cash points.", "weight": 3, "archetype_signal": "builder"},
                    {"id": "c", "label": "Acquiring field sales and agent channels to scale beyond central Nairobi.", "weight": 3, "archetype_signal": "hustler"}
                ]
            },
            {
                "id": 126, "level": 2,
                "text": "How do you evaluate if a team member is genuinely contributing at your speed?",
                "is_open_ended": True
            },
            {
                "id": 127, "level": 2,
                "text": "If you could only hire one non-technical person in the next 30 days, who would they be?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "A relentless operations manager who can handle customer onboarding and field problems.", "weight": 4, "archetype_signal": "operator"},
                    {"id": "b", "label": "A community manager who can activate informal chamagroups and micro-merchant circles.", "weight": 4, "archetype_signal": "community_catalyst"},
                    {"id": "c", "label": "A BD lead who can close corporate distributor integrations to drive volume.", "weight": 3, "archetype_signal": "strategist"}
                ]
            }
        ],
        "mission": [
            {
                "id": 131, "level": 1,
                "text": "Who exactly is harmed by this problem not being solved — describe one specific person and what their day looks like.",
                "is_open_ended": True
            },
            {
                "id": 132, "level": 1,
                "text": "How did you first encounter this problem personally? What were the circumstances?",
                "is_open_ended": True
            },
            {
                "id": 133, "level": 1,
                "text": "What have you already done — before any product, before any funding — to try to solve this?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "I personally volunteered with and researched the local micro-merchant communities.", "weight": 4, "archetype_signal": "missionary"},
                    {"id": "b", "label": "I manually hacked together a Google Sheet / WhatsApp group to connect people.", "weight": 3, "archetype_signal": "hustler"},
                    {"id": "c", "label": "I wrote a deep policy or market thesis outlining why this gap is structural.", "weight": 3, "archetype_signal": "strategist"}
                ]
            },
            {
                "id": 134, "level": 2,
                "text": "What would the community you are serving say about a tech solution to this problem? Have you asked them?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "They are skeptical — they trust cash and physical handshakes over tech apps.", "weight": 4, "archetype_signal": "missionary"},
                    {"id": "b", "label": "They are desperate for anything that reduces their daily operational costs.", "weight": 3, "archetype_signal": "hustler"},
                    {"id": "c", "label": "They are early adopters who already use digital tools but find them too complex.", "weight": 4, "archetype_signal": "community_catalyst"}
                ]
            },
            {
                "id": 135, "level": 2,
                "text": "What is the version of this that helps 100 people in Nairobi? What is the version that helps 1 million across East Africa?",
                "is_open_ended": True
            },
            {
                "id": 136, "level": 2,
                "text": "Who else is working on this problem that you respect? What are they getting right?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "Local community chamas — they have built deep, unbreakable relationship trust.", "weight": 4, "archetype_signal": "community_catalyst"},
                    {"id": "b", "label": "Non-profit/social enterprises — they focus deeply on impact but struggle with sustainability.", "weight": 4, "archetype_signal": "missionary"},
                    {"id": "c", "label": "Early agritech/distribution startups — they got the physical logistics right.", "weight": 3, "archetype_signal": "operator"}
                ]
            },
            {
                "id": 137, "level": 2,
                "text": "What are you willing to sacrifice to build this? What are you not willing to sacrifice?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "I will sacrifice high startup salaries and short-term comfort; I won't sacrifice product ethical integrity.", "weight": 4, "archetype_signal": "missionary"},
                    {"id": "b", "label": "I will sacrifice stable careers and nights; I won't sacrifice co-founder alignment.", "weight": 3, "archetype_signal": "operator"},
                    {"id": "c", "label": "I will sacrifice everything to scale this; I won't sacrifice our customer data ownership.", "weight": 3, "archetype_signal": "contrarian"}
                ]
            }
        ],
        "capital": [
            {
                "id": 141, "level": 1,
                "text": "What is the primary commercial engine that will fund this startup's initial operating expenses?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "Transactional fees on payments made through our secure infrastructure.", "weight": 3, "archetype_signal": "operator"},
                    {"id": "b", "label": "Merchants paying a small subscription to access our inventory tools.", "weight": 4, "archetype_signal": "builder"},
                    {"id": "c", "label": "Interest/fee margins on short-term stock working capital advances.", "weight": 4, "archetype_signal": "strategist"}
                ]
            },
            {
                "id": 142, "level": 1,
                "text": "If a global investor offers you $100K today but demands you pivot to a high-margin corporate focus, you:",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "Take it — money in the bank buys runway to survive, and we can return to our core customer later.", "weight": 2, "archetype_signal": "hustler"},
                    {"id": "b", "label": "Decline it — corporate finance lacks the market scale and deep mission impact we exist to achieve.", "weight": 4, "archetype_signal": "missionary"},
                    {"id": "c", "label": "Propose a structured compromise where a small percentage of capacity targets corporate pilots.", "weight": 4, "archetype_signal": "strategist"}
                ]
            },
            {
                "id": 143, "level": 1,
                "text": "Write a pitch in one sentence that details how this startup becomes a high-yielding asset for capital markets.",
                "is_open_ended": True
            },
            {
                "id": 144, "level": 2,
                "text": "Your runway is down to 3 months. You haven't proven PMF. Which move do you make?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "Cut expenses to the bone, launch a manual concierge service to bring in immediate cash flow.", "weight": 4, "archetype_signal": "hustler"},
                    {"id": "b", "label": "Spend 100% of my time pitching local angels using our deep vision and regional story.", "weight": 3, "archetype_signal": "missionary"},
                    {"id": "c", "label": "Launch a basic micro-lending feature to drive immediate high-interest fee revenue.", "weight": 3, "archetype_signal": "contrarian"}
                ]
            },
            {
                "id": 145, "level": 2,
                "text": "What is the single biggest capital asset of your startup that isn't cash in the bank?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "Our proprietary codebase and merchant ledger database.", "weight": 4, "archetype_signal": "builder"},
                    {"id": "b", "label": "The trust and organic relationship network we've built with 500+ local chama leaders.", "weight": 4, "archetype_signal": "community_catalyst"},
                    {"id": "c", "label": "Our custom distribution playbook that can be dropped into any city in East Africa.", "weight": 3, "archetype_signal": "operator"}
                ]
            },
            {
                "id": 146, "level": 2,
                "text": "How will you negotiate your valuation with local pre-seed investors who are highly risk-averse?",
                "is_open_ended": True
            },
            {
                "id": 147, "level": 2,
                "text": "If you could not raise any funding for 18 months, what would you build with your own time and money?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "A simple manual broker service that coordinates transactions using WhatsApp.", "weight": 3, "archetype_signal": "hustler"},
                    {"id": "b", "label": "A rock-solid open-source reconciliation ledger that other local startups can rely on.", "weight": 4, "archetype_signal": "builder"},
                    {"id": "c", "label": "A deep research library and advisory network that prepares merchants for institutional credit.", "weight": 4, "archetype_signal": "strategist"}
                ]
            }
        ],
        "uncertainty": [
            {
                "id": 151, "level": 1,
                "text": "When you think about the next 12 months, what makes you feel most uncertain?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "Whether local informal sector merchants will actually trust a digital application over cash.", "weight": 4, "archetype_signal": "missionary"},
                    {"id": "b", "label": "How local telecom policy adjustments will affect cash out and cash in API integrations.", "weight": 4, "archetype_signal": "strategist"},
                    {"id": "c", "label": "If we can hire engineers in Nairobi who don't leave for remote Silicon Valley roles within 6 months.", "weight": 3, "archetype_signal": "operator"}
                ]
            },
            {
                "id": 152, "level": 1,
                "text": "A mentor tells you that your business archetype is highly competitive and likely to fail. Your first reaction:",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "Ask them for specific case studies of similar failures so we can study their execution gaps.", "weight": 4, "archetype_signal": "strategist"},
                    {"id": "b", "label": "Feel early doubt, but resolve to build a 30-day trial that proves our specific customer retention.", "weight": 3, "archetype_signal": "operator"},
                    {"id": "c", "label": "Double down on our unique mission — a generic view always misses the community conviction.", "weight": 3, "archetype_signal": "missionary"}
                ]
            },
            {
                "id": 153, "level": 1,
                "text": "What is the biggest personal doubt you have about your own ability to lead this company to a Series A?",
                "is_open_ended": True
            },
            {
                "id": 154, "level": 2,
                "text": "How do you spend your time when you feel stuck or lack clear direction?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "I talk to our active users — their daily struggle clarifies what needs to be solved next.", "weight": 4, "archetype_signal": "missionary"},
                    {"id": "b", "label": "I read codebase architecture and refactor bottlenecks to keep technical momentum high.", "weight": 4, "archetype_signal": "builder"},
                    {"id": "c", "label": "I run competitor spreadsheets and analyze pricing moats to find an overlooked segment.", "weight": 3, "archetype_signal": "strategist"}
                ]
            },
            {
                "id": 155, "level": 2,
                "text": "What assumption at the core of your business model makes you feel most exposed?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "Our customer acquisition loops will scale organically without expensive offline advertising.", "weight": 3, "archetype_signal": "community_catalyst"},
                    {"id": "b", "label": "Our micro-payment transactional margin can support our tech engineering salaries.", "weight": 4, "archetype_signal": "operator"},
                    {"id": "c", "label": "Our regulatory compliance stands up to sudden central bank digital cash rules.", "weight": 4, "archetype_signal": "strategist"}
                ]
            },
            {
                "id": 156, "level": 2,
                "text": "If a sophisticated VC tells you your primary distribution strategy is broken, how do you respond?",
                "is_open_ended": True
            },
            {
                "id": 157, "level": 2,
                "text": "What does success look like in 6 months if the core technology takes twice as long to build?",
                "is_open_ended": False,
                "choices": [
                    {"id": "a", "label": "We run manual processes behind the scenes to prove the value proposition manually first.", "weight": 4, "archetype_signal": "hustler"},
                    {"id": "b", "label": "We focus purely on relationship trust building and chama registrations to prep the demand pipeline.", "weight": 4, "archetype_signal": "community_catalyst"},
                    {"id": "c", "label": "We narrow our MVP scope to exactly one single feature and ship that on a stable core ledger.", "weight": 3, "archetype_signal": "builder"}
                ]
            }
        ]
    },
    "mvp": {
        "market_thesis": [
            {"id": 211, "level": 1, "text": "Your MVP is live. 50 signups. After 2 weeks, 35 have never returned. Your immediate move?", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Study the 15 who came back first — they're already telling me something the others won't.", "weight": 4, "archetype_signal": "strategist"},
                {"id": "b", "label": "Call the 35 who left — I need to hear the rejection directly, not infer it from data.", "weight": 3, "archetype_signal": "missionary"},
                {"id": "c", "label": "Look at the drop-off in the funnel — which exact step loses them and why.", "weight": 3, "archetype_signal": "operator"}
            ]},
            {"id": 212, "level": 1, "text": "What is the single feature in your MVP that users spend the most time on?", "is_open_ended": False, "choices": [
                {"id": "a", "label": "The micro-ledger/reconciliation table — keeping track of manual cash matches.", "weight": 4, "archetype_signal": "builder"},
                {"id": "b", "label": "The instant WhatsApp/SMS notification triggers to their customer group.", "weight": 4, "archetype_signal": "community_catalyst"},
                {"id": "c", "label": "The express checkout / payment cash-out interface.", "weight": 3, "archetype_signal": "operator"}
            ]},
            {"id": 213, "level": 1, "text": "Describe your single best current customer. What do they use your product for, and why does it matter to them personally?", "is_open_ended": True},
            SCENARIOS["safaricom"],
            SCENARIOS["gov_tender"],
            SCENARIOS["lagos_competitor"],
            SCENARIOS["talent_drain"]
        ],
        "execution": [
            {"id": 221, "level": 1, "text": "Your MVP is live but the technical debt is slowing down releases. Your co-founder wants a complete rebuild. You:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Agree only if they can show the rebuild produces a measurable speed improvement within 30 days.", "weight": 3, "archetype_signal": "operator"},
                {"id": "b", "label": "Refuse until we have 10 paying customers who are willing to wait for it.", "weight": 4, "archetype_signal": "hustler"},
                {"id": "c", "label": "Agree — a product you're ashamed of is a ceiling on everything else.", "weight": 3, "archetype_signal": "builder"}
            ]},
            {"id": 222, "level": 1, "text": "How do you prioritize bug reports vs. shipping new features at MVP stage?", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Fix bugs that break the payment ledger immediately — core trust is non-negotiable.", "weight": 4, "archetype_signal": "operator"},
                {"id": "b", "label": "We build new value features that keep users coming back; minor visual bugs can wait.", "weight": 3, "archetype_signal": "hustler"},
                {"id": "c", "label": "Run weekly sprints where team handles bugs in the morning and new code in the afternoon.", "weight": 3, "archetype_signal": "builder"}
            ]},
            {"id": 223, "level": 1, "text": "Describe a specific decision you made in the last 90 days that you reversed. What did it cost you and what did you learn?", "is_open_ended": True},
            SCENARIOS["safaricom"],
            SCENARIOS["gov_tender"],
            SCENARIOS["lagos_competitor"],
            SCENARIOS["talent_drain"]
        ],
        "mission": [
            {"id": 231, "level": 1, "text": "An early user tells you the MVP doesn't solve their primary issue, but their chama friends love it. You:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Go deep with the user to discover why the product failed them — their feedback is the real signal.", "weight": 4, "archetype_signal": "missionary"},
                {"id": "b", "label": "Shift marketing focus entirely to chama referral groups who are already adopting organically.", "weight": 4, "archetype_signal": "community_catalyst"},
                {"id": "c", "label": "Add custom fields to let the single user adjust their ledger fields.", "weight": 3, "archetype_signal": "builder"}
            ]},
            {"id": 232, "level": 1, "text": "What is the single biggest change you made to your vision after seeing early user behavior?", "is_open_ended": False, "choices": [
                {"id": "a", "label": "We shifted from a complex wallet model to a simple ledger because merchants wanted basic transparency.", "weight": 4, "archetype_signal": "operator"},
                {"id": "b", "label": "We built manual offline agent cash collections because users struggled with digital credit.", "weight": 3, "archetype_signal": "hustler"},
                {"id": "c", "label": "We integrated community group chats because trade is highly collaborative.", "weight": 4, "archetype_signal": "community_catalyst"}
            ]},
            {"id": 233, "level": 1, "text": "Describe a conversation with an early user that deeply affected your conviction. What did they say, and how did it change your roadmap?", "is_open_ended": True},
            SCENARIOS["safaricom"],
            SCENARIOS["gov_tender"],
            SCENARIOS["lagos_competitor"],
            SCENARIOS["talent_drain"]
        ],
        "capital": [
            {"id": 241, "level": 1, "text": "Your MVP is launched and you have 100 users, but none are paying. An investor asks how you convert them. You:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Launch a transactional fee model next week — real payment utility is always worth paying for.", "weight": 4, "archetype_signal": "hustler"},
                {"id": "b", "label": "We keep it free to build deep network trust, then launch premium credit matching features.", "weight": 4, "archetype_signal": "strategist"},
                {"id": "c", "label": "Present usage retention cohorts that show our platform is essential to their business operations.", "weight": 4, "archetype_signal": "operator"}
            ]},
            {"id": 242, "level": 1, "text": "What is your main customer acquisition cost (CAC) channel for the MVP?", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Pure organic referrals — chama leaders showing neighbor merchants.", "weight": 4, "archetype_signal": "community_catalyst"},
                {"id": "b", "label": "Direct offline field sales — hiring local agents to walk the markets.", "weight": 3, "archetype_signal": "hustler"},
                {"id": "c", "label": "Digital target campaigns across local merchant social groups.", "weight": 3, "archetype_signal": "operator"}
            ]},
            {"id": 243, "level": 1, "text": "Detail the exact financial performance of your top 10 merchants. How much volume passes through their system?", "is_open_ended": True},
            SCENARIOS["safaricom"],
            SCENARIOS["gov_tender"],
            SCENARIOS["lagos_competitor"],
            SCENARIOS["talent_drain"]
        ],
        "uncertainty": [
            {"id": 251, "level": 1, "text": "Users say they love your MVP, but their active usage data shows a massive drop-off. That tells you:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Our core value proposition isn't strong enough — polite feedback is misleading.", "weight": 4, "archetype_signal": "missionary"},
                {"id": "b", "label": "The onboarding is too complex — users hit a technical wall in their first session.", "weight": 4, "archetype_signal": "operator"},
                {"id": "c", "label": "We're matching the wrong merchant archetype — we need to refine our ideal target.", "weight": 4, "archetype_signal": "strategist"}
            ]},
            {"id": 252, "level": 1, "text": "What keeps you up at night about the tech stack of your MVP?", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Reconciliation lags — if local payment cash cash-out signals fail, merchant trust is wiped.", "weight": 4, "archetype_signal": "builder"},
                {"id": "b", "label": "Security moats — if merchant accounts are compromised, our company is dead.", "weight": 3, "archetype_signal": "operator"},
                {"id": "c", "label": "Scalability — if 500 merchants register tomorrow, the server ledger will choke.", "weight": 3, "archetype_signal": "builder"}
            ]},
            {"id": 253, "level": 1, "text": "What is the single biggest question mark about your merchant value proposition that you still haven't resolved?", "is_open_ended": True},
            SCENARIOS["safaricom"],
            SCENARIOS["gov_tender"],
            SCENARIOS["lagos_competitor"],
            SCENARIOS["talent_drain"]
        ]
    },
    "traction": {
        "market_thesis": [
            {"id": 311, "level": 1, "text": "You have organic customer acquisition loops, but scale requires structured capital. You:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Document the loop metrics in a playbook, and hire a local agency to scale it.", "weight": 4, "archetype_signal": "operator"},
                {"id": "b", "label": "Double down on our organic chama networks — institutional capital will distort the engine.", "weight": 4, "archetype_signal": "community_catalyst"},
                {"id": "c", "label": "Raise a targeted pre-Series A round from active East African VCs.", "weight": 3, "archetype_signal": "strategist"}
            ]},
            {"id": 312, "level": 1, "text": "Which traction metric is the most reliable indicator of your product-market fit?", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Month-on-Month transactional value growth (GTV).", "weight": 3, "archetype_signal": "hustler"},
                {"id": "b", "label": "D30 merchant retention — whether they run their business on us every single day.", "weight": 4, "archetype_signal": "operator"},
                {"id": "c", "label": "Net Promoter Score and organic peer-to-peer referral rate.", "weight": 4, "archetype_signal": "community_catalyst"}
            ]},
            {"id": 313, "level": 1, "text": "Describe your hiring philosophy for scaling. How do you find and vet talent in Nairobi that fits your culture?", "is_open_ended": True},
            SCENARIOS["safaricom"],
            SCENARIOS["gov_tender"],
            SCENARIOS["lagos_competitor"],
            SCENARIOS["talent_drain"]
        ],
        "execution": [
            {"id": 321, "level": 1, "text": "Your growth channel converts at 35% but the backend ledger requires manual reconciliation daily. You:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Automate the ledger integration next week — operational clean lines scale, manual doesn't.", "weight": 4, "archetype_signal": "builder"},
                {"id": "b", "label": "Hire a low-cost operations intern to manage manual entries while we focus 100% on keeping the growth channel open.", "weight": 3, "archetype_signal": "hustler"},
                {"id": "c", "label": "Put co-founders on a rotation to reconcile manually every night so we keep direct contact with the cash flow dynamics.", "weight": 4, "archetype_signal": "operator"}
            ]},
            {"id": 322, "level": 1, "text": "Your best acquisition channel has a CAC of $300, but LTV is $250. Your immediate move:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Shut the channel down today — scaling on negative unit economics is operational suicide.", "weight": 4, "archetype_signal": "operator"},
                {"id": "b", "label": "Keep it running, and launch immediate merchant transactional upsells to fix LTV within 60 days.", "weight": 2, "archetype_signal": "hustler"},
                {"id": "c", "label": "Fix product retention first — the unit economics problem is actually a product utility problem.", "weight": 4, "archetype_signal": "strategist"}
            ]},
            {"id": 323, "level": 1, "text": "Describe a moment when you and a co-founder or key team member genuinely disagreed about the direction of the business. What was the disagreement and how did you resolve it?", "is_open_ended": True},
            SCENARIOS["safaricom"],
            SCENARIOS["gov_tender"],
            SCENARIOS["lagos_competitor"],
            SCENARIOS["talent_drain"]
        ],
        "mission": [
            {"id": 331, "level": 1, "text": "As volume scales, your team starts focusing purely on commercial margins, and early community impact language is slipping. You:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Formalize impact metrics alongside financial KPIs in every weekly dashboard.", "weight": 4, "archetype_signal": "missionary"},
                {"id": "b", "label": "Run a team retreat to share merchant success stories and realign on our core Nairobi vision.", "weight": 4, "archetype_signal": "community_catalyst"},
                {"id": "c", "label": "Realign the employee equity program to reward long-term community value creation.", "weight": 3, "archetype_signal": "contrarian"}
            ]},
            {"id": 332, "level": 1, "text": "Which regional expansion target has the highest strategic value for your mission?", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Uganda/Kampala — adjacent mobile money networks with lower merchant tax friction.", "weight": 4, "archetype_signal": "strategist"},
                {"id": "b", "label": "Tanzania/Dar es Salaam — massive underserved B2B informal retail market.", "weight": 4, "archetype_signal": "missionary"},
                {"id": "c", "label": "Nigeria/Lagos — huge commercial scale that validates pan-African market leader status.", "weight": 3, "archetype_signal": "hustler"}
            ]},
            {"id": 333, "level": 1, "text": "Detail the thing you are worst at that your team currently needs most. Who in your team is covering for that gap right now?", "is_open_ended": True},
            SCENARIOS["safaricom"],
            SCENARIOS["gov_tender"],
            SCENARIOS["lagos_competitor"],
            SCENARIOS["talent_drain"]
        ],
        "capital": [
            {"id": 341, "level": 1, "text": "An enterprise client offers a $500K contract — but requires 6 months of custom software work and local SLA support. You:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Take it — $500K non-dilutive revenue buys 2 years of runway and local institutional credibility.", "weight": 2, "archetype_signal": "hustler"},
                {"id": "b", "label": "Pass — custom enterprise work kills our core scalable product momentum.", "weight": 3, "archetype_signal": "visionary"},
                {"id": "c", "label": "Negotiate a 90-day B2B trial that proves value using our standard APIs first.", "weight": 4, "archetype_signal": "operator"}
            ]},
            {"id": 342, "level": 1, "text": "Your Series A lead investor demands you replace your local fractional CFO with a global finance hire. You:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Agree — our financial ledger needs institutional-grade international governance to close the round.", "weight": 3, "archetype_signal": "operator"},
                {"id": "b", "label": "Resist — a global hire lacks the operational context of navigating tax and chama models in East Africa.", "weight": 4, "archetype_signal": "missionary"},
                {"id": "c", "label": "Propose a transition where our fractional CFO stays on as local controller under a new CFO.", "weight": 4, "archetype_signal": "strategist"}
            ]},
            {"id": 343, "level": 1, "text": "Write a detailed description of your capital efficiency. What is your current monthly burn rate, and exactly when do you hit cash-flow break-even?", "is_open_ended": True},
            SCENARIOS["safaricom"],
            SCENARIOS["gov_tender"],
            SCENARIOS["lagos_competitor"],
            SCENARIOS["talent_drain"]
        ],
        "uncertainty": [
            {"id": 351, "level": 1, "text": "If you vanished for 2 weeks with zero contact, what would fail first?", "is_open_ended": False, "choices": [
                {"id": "a", "label": "The sales pipeline — too many key relationships depend on me personally.", "weight": 2, "archetype_signal": "hustler"},
                {"id": "b", "label": "The technical product roadmap — only I hold the context of where we're going.", "weight": 2, "archetype_signal": "visionary"},
                {"id": "c", "label": "Nothing major — I have spent the last quarter building systems, not dependencies.", "weight": 4, "archetype_signal": "operator"}
            ]},
            {"id": 352, "level": 1, "text": "Your board demands a weekly KPI dashboard, but you run on founder instinct and a weekly team huddle. You:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Build it — but negotiate the 3 metrics that actually matter vs. generic metrics.", "weight": 4, "archetype_signal": "operator"},
                {"id": "b", "label": "Share what I already track, and ask them to add value rather than compliance.", "weight": 3, "archetype_signal": "missionary"},
                {"id": "c", "label": "Hire an operations controller to compile it so I can stay focused on building.", "weight": 3, "archetype_signal": "visionary"}
            ]},
            {"id": 353, "level": 1, "text": "What is the single biggest threat to your company's growth that you are currently ignoring because it is uncomfortable to face?", "is_open_ended": True},
            SCENARIOS["safaricom"],
            SCENARIOS["gov_tender"],
            SCENARIOS["lagos_competitor"],
            SCENARIOS["talent_drain"]
        ]
    },
    "seed": {
        "market_thesis": [
            {"id": 411, "level": 1, "text": "In the first 10 minutes of a Tier 1 VC pitch meeting, you are primarily establishing:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "That the market timing is a structural shift, not a trend.", "weight": 3, "archetype_signal": "visionary"},
                {"id": "b", "label": "That I understand this customer more deeply than anyone else in the room.", "weight": 4, "archetype_signal": "missionary"},
                {"id": "c", "label": "That our unit economics are proven and we can scale predictably.", "weight": 4, "archetype_signal": "operator"}
            ]},
            {"id": 412, "level": 1, "text": "An investor says: 'The market is real, but I'm not sure you are the right team.' You:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Agree to disagree, and pivot immediately to our retention numbers.", "weight": 3, "archetype_signal": "hustler"},
                {"id": "b", "label": "Ask directly: 'What would the right team look like to you?' and use their answer to reframe.", "weight": 4, "archetype_signal": "strategist"},
                {"id": "c", "label": "Explain why the unique merchant insights we have could only be built by our team.", "weight": 4, "archetype_signal": "missionary"}
            ]},
            {"id": 413, "level": 1, "text": "Detail your hiring philosophy. How do you construct your leadership team (CFO, COO, VP of Eng) to survive scaling?", "is_open_ended": True},
            SCENARIOS["safaricom"],
            SCENARIOS["gov_tender"],
            SCENARIOS["lagos_competitor"],
            SCENARIOS["talent_drain"]
        ],
        "execution": [
            {"id": 421, "level": 1, "text": "Your Series A round closes. You need to hire 15 people in 90 days. The energy is shifting — slower, more meetings. Your first move:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Write the culture playbook today and enforce it loudly — culture scales through systems.", "weight": 4, "archetype_signal": "operator"},
                {"id": "b", "label": "1:1 with every new hire to understand what they thought they joined vs. what they found.", "weight": 3, "archetype_signal": "missionary"},
                {"id": "c", "label": "Kill one process that's slowing down releases as a visible signal to the company.", "weight": 3, "archetype_signal": "hustler"}
            ]},
            {"id": 422, "level": 1, "text": "A board member publicly contradicts your B2B strategy in a company all-hands. You:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Address it immediately in the room — the team is watching how I defend our direction.", "weight": 3, "archetype_signal": "missionary"},
                {"id": "b", "label": "Finish professionally, then have a documented private session with them within 24 hours.", "weight": 4, "archetype_signal": "operator"},
                {"id": "c", "label": "Raise it formally with the lead board partner as a governance violation.", "weight": 3, "archetype_signal": "strategist"}
            ]},
            {"id": 423, "level": 1, "text": "Describe the most important systemic bottleneck in your operations today. How are you building organizational infrastructure to handle it?", "is_open_ended": True},
            SCENARIOS["safaricom"],
            SCENARIOS["gov_tender"],
            SCENARIOS["lagos_competitor"],
            SCENARIOS["talent_drain"]
        ],
        "mission": [
            {"id": 431, "level": 1, "text": "A global VC offers a $3M term sheet, but insists you restructure the local board to give them full veto control over expansion. You:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Take it — $3M changes the game and buys regional scale; we can manage board relationships.", "weight": 2, "archetype_signal": "hustler"},
                {"id": "b", "label": "Refuse — veto control over expansion will paralyze our ability to serve underserved markets.", "weight": 4, "archetype_signal": "missionary"},
                {"id": "c", "label": "Negotiate a compromise where vetoes apply only to capital allocation above $500K.", "weight": 4, "archetype_signal": "strategist"}
            ]},
            {"id": 432, "level": 1, "text": "What does success look like in 10 years if this company becomes exactly what you want it to be?", "is_open_ended": False, "choices": [
                {"id": "a", "label": "We have digitized trade across East Africa, pulling 10M informal merchants into the formal financial system.", "weight": 4, "archetype_signal": "missionary"},
                {"id": "b", "label": "We have exited to Safaricom or a global bank for a record regional valuation.", "weight": 3, "archetype_signal": "hustler"},
                {"id": "c", "label": "We are a highly profitable, self-sustaining financial institution operating across 5 countries.", "weight": 4, "archetype_signal": "strategist"}
            ]},
            {"id": 433, "level": 1, "text": "Describe the core mission friction. What is the biggest compromise you have had to make between commercial margin and social impact?", "is_open_ended": True},
            SCENARIOS["safaricom"],
            SCENARIOS["gov_tender"],
            SCENARIOS["lagos_competitor"],
            SCENARIOS["talent_drain"]
        ],
        "capital": [
            {"id": 441, "level": 1, "text": "You have 3 term sheets. One: Tier 1 VC, high valuation, board control. Two: Sector specialist fund, fair valuation, operational partner. Three: Safaricom Ventures, strategic customer. You choose:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "The Tier 1 VC — brand signal gives us the strongest position for subsequent rounds.", "weight": 2, "archetype_signal": "hustler"},
                {"id": "b", "label": "The operational partner — board expertise adds more value than valuation at this stage.", "weight": 4, "archetype_signal": "missionary"},
                {"id": "c", "label": "Safaricom Ventures — converting capital into a customer changes the entire ecosystem narrative.", "weight": 3, "archetype_signal": "strategist"}
            ]},
            {"id": 442, "level": 1, "text": "What is the primary commercial objective of your Series A funding round?", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Proven scalable CAC — replicating the organic Nairobi growth loops predictably across East Africa.", "weight": 4, "archetype_signal": "operator"},
                {"id": "b", "label": "Core technology moat — finalizing our automated ledger reconciliation engine.", "weight": 4, "archetype_signal": "builder"},
                {"id": "c", "label": "Hiring a highly experienced regional operational leadership team.", "weight": 3, "archetype_signal": "operator"}
            ]},
            {"id": 443, "level": 1, "text": "Write the one paragraph that would make a sophisticated institutional VC write a $2M check tomorrow. What is the real, raw story?", "is_open_ended": True},
            SCENARIOS["safaricom"],
            SCENARIOS["gov_tender"],
            SCENARIOS["lagos_competitor"],
            SCENARIOS["talent_drain"]
        ],
        "uncertainty": [
            {"id": 451, "level": 1, "text": "Your lead board partner suggests bringing in an outside COO to 'free you up for the vision.' You:", "is_open_ended": False, "choices": [
                {"id": "a", "label": "Agree — the company needs systems scaling and my superpower is product vision, not ops management.", "weight": 3, "archetype_signal": "visionary"},
                {"id": "b", "label": "Resist — it only works if we first agree on clear decision rights, which nobody has detailed.", "weight": 3, "archetype_signal": "operator"},
                {"id": "c", "label": "Agree, but it's my hire — I choose the operator whose trust models match mine.", "weight": 4, "archetype_signal": "missionary"}
            ]},
            {"id": 452, "level": 1, "text": "If you could restart this company with everything you know now, what would you change?", "is_open_ended": False, "choices": [
                {"id": "a", "label": "The co-founder equity split — matching early equity with long-term operational execution.", "weight": 4, "archetype_signal": "operator"},
                {"id": "b", "label": "The cap table structure — keeping early angels clean so we didn't raise complex debt early.", "weight": 4, "archetype_signal": "strategist"},
                {"id": "c", "label": "The product complexity — launching with a single feature instead of a full ecosystem platform.", "weight": 3, "archetype_signal": "builder"}
            ]},
            {"id": 453, "level": 1, "text": "What does scaling mean for your own co-founder relationship? What is the single biggest unaddressed tension today?", "is_open_ended": True},
            SCENARIOS["safaricom"],
            SCENARIOS["gov_tender"],
            SCENARIOS["lagos_competitor"],
            SCENARIOS["talent_drain"]
        ]
    }
}
