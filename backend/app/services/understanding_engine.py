import re
import asyncio
from typing import Dict, Any, List, Optional


class UnderstandingEngine:
    """
    Progressive Intelligence System — stage-aware.

    Core principle: give the LLM ONE specific topic to ask about each turn.
    Never let it decide freely what to ask — it drifts and repeats.
    Track every topic covered, every avoidance, and always move forward.

    Topic progressions are customized per startup stage:
      pre_seed  → problem discovery, conviction, early validation
      seed      → PMF, early metrics, revenue model, team
      series_a  → ARR/growth, unit economics, GTM, retention, moat
      series_b  → scale, burn multiple, market dominance, path to profitability
    """

    # ═══════════════════════════════════════════════════════════════════
    # FILE: understanding_engine.py
    # PURPOSE: Stage-aware topic state machine that drives one specific question per turn
    # KEY SECTIONS: (grep "SECTION:" to find line numbers)
    #   • PHASES dict
    #   • STAGE_TOPICS dict (pre_seed, seed, series_a, series_b sub-sections)
    #   • get_current_topic()
    #   • determine_next_phase()
    #   • track_topic_coverage (advance_topic)
    #   • assess_vagueness (detect_vagueness)
    #   • build_turn_directive()
    #   • get_all_topic_keys()
    # EXTERNAL DEPS: re (stdlib only — no external services)
    # ═══════════════════════════════════════════════════════════════════

    # ── SECTION: PHASES dict ──────────────────────────────────────────────────
    PHASES = {
        1: "GROUNDING",
        2: "STRUCTURING",
        3: "PRESSURE"
    }

    # ── SECTION: STAGE_TOPICS dict ────────────────────────────────────────────
    # ── Stage-aware topic progressions ────────────────────────────────────────
    STAGE_TOPICS: Dict[str, List[dict]] = {

        # ── SECTION: STAGE_TOPICS — pre_seed ─────────────────────────────────
        "pre_seed": [
            # Phase 1 — Grounding
            {
                "key": "what_do_you_do", "phase": 1,
                "label": "what the company does",
                "question": "Tell me what you're building — one sentence.",
                "fallbacks": ["What does your company actually do, in plain language?"],
            },
            {
                "key": "problem", "phase": 1,
                "label": "the specific problem being solved",
                "question": "What exact problem are you solving — and how did you first notice it?",
                "fallbacks": [
                    "Describe the moment you realized this problem existed.",
                    "What's the specific pain — not the category, the real moment of frustration?",
                ],
            },
            {
                "key": "customer", "phase": 1,
                "label": "who specifically the customer is",
                "question": "Who experiences this problem most acutely — describe one real person.",
                "fallbacks": [
                    "Paint me a picture of the person who needs this most.",
                    "Can you name or describe one specific person this is built for?",
                ],
            },
            {
                "key": "founder_conviction", "phase": 1,
                "label": "why the founder is the right person to solve this",
                "question": "Why are you the right person to solve this problem?",
                "fallbacks": [
                    "What's your unfair insight here — something most people miss?",
                    "What do you know about this problem that others don't?",
                ],
            },
            # Phase 2 — Structuring
            {
                "key": "solution", "phase": 2,
                "label": "the proposed solution",
                "question": "Walk me through what your solution actually does.",
                "fallbacks": [
                    "What does a user experience when they use your product?",
                    "Take me through one use case from start to finish.",
                ],
            },
            {
                "key": "validation", "phase": 2,
                "label": "early validation and evidence",
                "question": "What's the earliest evidence you have that people actually want this?",
                "fallbacks": [
                    "Have you put this in front of real users yet — what happened?",
                    "What's the most concrete signal you've gotten that this solves a real problem?",
                ],
            },
            {
                "key": "differentiation", "phase": 2,
                "label": "why this approach over alternatives",
                "question": "What's the insight behind your approach that competitors have missed?",
                "fallbacks": [
                    "Why hasn't anyone built this already — or if they have, why do you win?",
                    "What makes your approach fundamentally different?",
                ],
            },
            # Phase 3 — Pressure
            {
                "key": "market_size", "phase": 3,
                "label": "market opportunity",
                "question": "How big is this opportunity — what's your evidence for that number?",
                "fallbacks": [
                    "Where does your market size estimate come from?",
                    "Give me a bottom-up view of how many people have this problem.",
                ],
            },
            {
                "key": "go_to_market", "phase": 3,
                "label": "first customer acquisition plan",
                "question": "How are you going to get your first 10 paying customers?",
                "fallbacks": [
                    "What's your exact plan to reach early customers?",
                    "Who's the first person you'd call — and why would they say yes?",
                ],
            },
            {
                "key": "moat", "phase": 3,
                "label": "long-term defensibility",
                "question": "If this works, what stops a big player from copying it in 12 months?",
                "fallbacks": [
                    "What's the long-term defensibility here?",
                    "Why will you still be winning in three years?",
                ],
            },
        ],

        # ── SECTION: STAGE_TOPICS — seed ─────────────────────────────────────
        "seed": [
            # Phase 1 — Grounding
            {
                "key": "what_do_you_do", "phase": 1,
                "label": "what the company does",
                "question": "What does your company do — and who is it for?",
                "fallbacks": ["Give me the one-sentence pitch."],
            },
            {
                "key": "pmf_signal", "phase": 1,
                "label": "product-market fit signal",
                "question": "What's the clearest signal you have that you've found product-market fit?",
                "fallbacks": [
                    "When did you first know people genuinely needed this?",
                    "What's the strongest user behavior that tells you this is working?",
                ],
            },
            {
                "key": "customer", "phase": 1,
                "label": "who specifically the customer is",
                "question": "Describe your best customer — the one who gets the most value.",
                "fallbacks": [
                    "Who is your ideal customer profile right now?",
                    "Of all your users, who would be most upset if you disappeared?",
                ],
            },
            # Phase 2 — Structuring
            {
                "key": "revenue", "phase": 2,
                "label": "revenue model and early metrics",
                "question": "What's your revenue model — who pays, how much, and how often?",
                "fallbacks": [
                    "What's the actual transaction? Who hands you money and for what?",
                    "Tell me your ARR or MRR right now.",
                ],
            },
            {
                "key": "customer_acquisition", "phase": 2,
                "label": "how customers find you",
                "question": "How did you get your last five customers?",
                "fallbacks": [
                    "Walk me through one specific acquisition — from first contact to closed.",
                    "What channel is working best for you right now?",
                ],
            },
            {
                "key": "team", "phase": 2,
                "label": "founding team and key hires",
                "question": "Tell me about the founding team — who's here and why are you the ones to do this?",
                "fallbacks": [
                    "What does the team look like today and what's the critical gap you need to fill?",
                    "Why is this the right team for this specific problem?",
                ],
            },
            # Phase 3 — Pressure
            {
                "key": "differentiation", "phase": 3,
                "label": "competitive differentiation",
                "question": "Who else is solving this — and why are you winning?",
                "fallbacks": [
                    "Name your top three competitors and tell me why customers choose you.",
                    "What do you offer that alternatives don't?",
                ],
            },
            {
                "key": "market_size", "phase": 3,
                "label": "market size",
                "question": "How big is this market and what data backs that?",
                "fallbacks": [
                    "Where does your market size number come from?",
                    "Give me a bottom-up view of the opportunity.",
                ],
            },
            {
                "key": "moat", "phase": 3,
                "label": "defensible advantage",
                "question": "What stops a well-funded competitor from copying you in 12 months?",
                "fallbacks": [
                    "What's your unfair advantage — something hard to replicate?",
                    "Why will you still be winning in three years?",
                ],
            },
            {
                "key": "use_of_funds", "phase": 3,
                "label": "use of this round",
                "question": "How much are you raising and exactly where does it go?",
                "fallbacks": [
                    "Break down your use of funds for me.",
                    "What does hitting your milestones require in terms of spend?",
                ],
            },
        ],

        # ── SECTION: STAGE_TOPICS — series_a ─────────────────────────────────
        "series_a": [
            # Phase 1 — Grounding
            {
                "key": "business_overview", "phase": 1,
                "label": "business and current traction",
                "question": "Give me the headline numbers — ARR, growth rate, and customer count.",
                "fallbacks": [
                    "What are your key metrics right now?",
                    "Walk me through your financial performance over the last 12 months.",
                ],
            },
            {
                "key": "icp", "phase": 1,
                "label": "ideal customer profile and why they win",
                "question": "Who is your ICP and why do they choose you over alternatives?",
                "fallbacks": [
                    "Describe the customer segment where you're winning most consistently.",
                    "What does your best customer look like and why do they pay?",
                ],
            },
            # Phase 2 — Structuring
            {
                "key": "unit_economics", "phase": 2,
                "label": "unit economics — CAC, LTV, payback period",
                "question": "Walk me through your unit economics — CAC, LTV, and payback period.",
                "fallbacks": [
                    "What does it cost to acquire a customer, and how long until they're profitable?",
                    "What's your LTV:CAC ratio right now?",
                ],
            },
            {
                "key": "gtm_efficiency", "phase": 2,
                "label": "GTM engine and efficiency",
                "question": "How is your go-to-market engine working — what's driving growth?",
                "fallbacks": [
                    "What's your primary acquisition channel and how efficient is it?",
                    "Walk me through your sales motion from lead to close.",
                ],
            },
            {
                "key": "retention", "phase": 2,
                "label": "retention and churn",
                "question": "What does your retention look like — churn rate and why customers stay?",
                "fallbacks": [
                    "What's your net revenue retention?",
                    "Why do customers cancel — and what are you doing about it?",
                ],
            },
            # Phase 3 — Pressure
            {
                "key": "moat", "phase": 3,
                "label": "competitive moat",
                "question": "What's your defensible moat — what makes you hard to displace once you're in?",
                "fallbacks": [
                    "Name one company that could kill you and tell me why they haven't.",
                    "What gets harder to compete with as you grow?",
                ],
            },
            {
                "key": "market_size", "phase": 3,
                "label": "total addressable market",
                "question": "How do you size this market and where are you in penetrating it?",
                "fallbacks": [
                    "What's your TAM and how much of it is realistically capturable?",
                    "Where does your market size number come from?",
                ],
            },
            {
                "key": "path_to_scale", "phase": 3,
                "label": "path to $100M+ ARR",
                "question": "What's the path from here to $100M ARR — what needs to be true?",
                "fallbacks": [
                    "What are the two or three things that need to go right to get to scale?",
                    "What's your five-year vision and what milestones get you there?",
                ],
            },
            {
                "key": "use_of_funds", "phase": 3,
                "label": "use of Series A capital",
                "question": "How much are you raising and what milestones does it buy you?",
                "fallbacks": [
                    "Break down exactly where this round's capital goes.",
                    "What does the next 18-24 months look like with this capital?",
                ],
            },
        ],

        # ── SECTION: STAGE_TOPICS — series_b ─────────────────────────────────
        "series_b": [
            # Phase 1 — Grounding
            {
                "key": "scale_metrics", "phase": 1,
                "label": "current scale and growth trajectory",
                "question": "Give me the full picture — ARR, growth rate, headcount, and burn.",
                "fallbacks": [
                    "What are your key operating metrics right now?",
                    "Walk me through your financial performance — ARR, growth, efficiency.",
                ],
            },
            {
                "key": "market_position", "phase": 1,
                "label": "market position and dominance",
                "question": "Are you the clear market leader in your segment — what's the evidence?",
                "fallbacks": [
                    "How would you describe your market position versus competitors?",
                    "Where are you in the competitive landscape and how is that changing?",
                ],
            },
            # Phase 2 — Structuring
            {
                "key": "burn_multiple", "phase": 2,
                "label": "burn multiple and capital efficiency",
                "question": "What's your burn multiple right now — how much are you spending per dollar of new ARR?",
                "fallbacks": [
                    "Walk me through your capital efficiency metrics.",
                    "How much are you burning and what are you getting for it?",
                ],
            },
            {
                "key": "expansion_strategy", "phase": 2,
                "label": "expansion strategy — new segments or geographies",
                "question": "What's the expansion strategy — new products, markets, or geographies?",
                "fallbacks": [
                    "Where is the next leg of growth coming from?",
                    "How are you thinking about expanding beyond your current beachhead?",
                ],
            },
            {
                "key": "org_structure", "phase": 2,
                "label": "organizational scaling and leadership",
                "question": "How are you scaling the organization — what does leadership look like?",
                "fallbacks": [
                    "Where are the gaps in your leadership team?",
                    "What's the org structure you're building toward?",
                ],
            },
            # Phase 3 — Pressure
            {
                "key": "net_revenue_retention", "phase": 3,
                "label": "net revenue retention and expansion",
                "question": "What's your NRR — and what's driving expansion revenue from existing customers?",
                "fallbacks": [
                    "How much of your growth comes from existing customers versus new ones?",
                    "Walk me through your expansion motion.",
                ],
            },
            {
                "key": "profitability_path", "phase": 3,
                "label": "path to profitability",
                "question": "When do you hit profitability and what does that path look like?",
                "fallbacks": [
                    "At what ARR do you reach breakeven — and how confident are you in that number?",
                    "What's the plan if you can't raise another round?",
                ],
            },
            {
                "key": "moat", "phase": 3,
                "label": "defensibility at scale",
                "question": "As you've scaled, has your moat gotten stronger or weaker — and why?",
                "fallbacks": [
                    "What makes you harder to displace now versus two years ago?",
                    "Name the biggest competitive threat and how you're handling it.",
                ],
            },
            {
                "key": "use_of_funds", "phase": 3,
                "label": "use of Series B capital",
                "question": "This round — how much, what milestones, and what does it get you to?",
                "fallbacks": [
                    "Break down Series B use of funds and what success looks like at the end of the runway.",
                    "What does this capital enable that you can't do today?",
                ],
            },
        ],
    }

    # ── Vague detection ────────────────────────────────────────────────────────
    VAGUE_PHRASES = [
        r"we make a difference", r"everyone is our customer",
        r"we are the best", r"no competitors", r"change the world",
        r"kind of like", r"something like that",
        r"many different", r"lots of people", r"various customers",
        r"most people", r"we are disrupting", r"and so on",
    ]

    CONVERSATIONAL_FILLERS = [
        r"\bbasically\b", r"it depends", r"\bsort of\b", r"in general",
    ]

    TECHNICAL_KEYWORDS = [
        r"\bapi\b", r"\bsaas\b", r"\bb2b\b", r"\bb2c\b", r"\bmrr\b", r"\barr\b",
        r"\bcac\b", r"\bltv\b", r"\bchama\b", r"\bmerchant\b", r"\breconciliation\b",
        r"\bledger\b", r"\bdatabase\b", r"\bfrontend\b", r"\bbackend\b", r"\bpython\b",
        r"\breact\b", r"\bpostgresql\b", r"\bsupabase\b", r"\btelecom\b", r"\bintegration\b",
        r"\bconversion\b", r"\bcohort\b", r"\bretention\b", r"\bvolume\b", r"\bfintech\b",
        r"\bliquidation\b", r"\bdilution\b", r"\bvaluation\b", r"\bpre-seed\b", r"\bseed\b",
        r"\bseries-a\b", r"\bpayback\b", r"\bchannel\b", r"\bacquisition\b", r"\bproduct-market fit\b",
        r"\bpmf\b", r"\bmvp\b", r"\bprototype\b", r"\bscalable\b", r"\barchitecture\b"
    ]

    METRICS_PATTERN = re.compile(
        r'\d+\s*%|\$[\d,]+\s*[kmb]?'
        r'|\d+\s*[kmb]\s*(?:users|customers|arr|mrr|revenue)'
        r'|\b(?:arr|mrr|cac|ltv|nps|churn|dau|mau)\b'
        r'|\b\d{1,3}(?:,\d{3})*\s*(?:users|customers|downloads|signups)\b',
        re.IGNORECASE
    )

    OVERCONFIDENT_SIGNALS = [
        r"\b100%\b", r"guaranteed", r"no risk", r"definitely will",
        r"we will dominate", r"we are the only", r"nobody else does this",
    ]

    # ── SECTION: get_current_topic() ──────────────────────────────────────────
    # ── Topic state management ─────────────────────────────────────────────────

    def _get_progression(self, reasoning_state: dict) -> List[dict]:
        stage = reasoning_state.get("startup_stage", "seed")
        return self.STAGE_TOPICS.get(stage, self.STAGE_TOPICS["seed"])

    def get_current_topic(self, reasoning_state: dict, current_phase: int) -> dict:
        """
        Return the next uncovered topic to ask about.
        Topics from earlier phases that were skipped are included.
        """
        covered = set(reasoning_state.get("covered_topics", []))
        progression = self._get_progression(reasoning_state)
        eligible = [t for t in progression if t["phase"] <= current_phase]

        for topic in eligible:
            if topic["key"] not in covered:
                return topic

        # All eligible topics covered — open challenges
        open_challenges = [
            {
                "key": "risk", "phase": 3,
                "label": "the biggest risk to the business",
                "question": "What's the biggest risk to this business and what are you doing about it?",
                "fallbacks": ["What keeps you up at night about this company?"],
            },
        ]
        for c in open_challenges:
            if c["key"] not in covered:
                return c

        return {
            "key": "open", "phase": 3,
            "label": "any remaining gaps",
            "question": "What's the most important thing I haven't asked about yet?",
            "fallbacks": ["What do you most want me to understand about this business?"],
        }

    # ── SECTION: track_topic_coverage (advance_topic) ────────────────────────
    def advance_topic(
        self,
        reasoning_state: dict,
        topic_key: str,
        quality: str,
        insight: str,
        avoidance: bool,
    ) -> dict:
        """
        Mark topic as covered and log insights/avoidances.
        Always advances — avoidance is noted but never blocks progress.
        """
        new_state = dict(reasoning_state)
        covered = list(new_state.get("covered_topics", []))
        avoided_log = list(new_state.get("avoided_log", []))

        if topic_key not in covered:
            covered.append(topic_key)
        new_state["covered_topics"] = covered

        if insight:
            insights = dict(new_state.get("topic_insights", {}))
            insights[topic_key] = insight[:200]
            new_state["topic_insights"] = insights

        if avoidance or quality in ("avoided", "vague"):
            avoided_log.append({"topic": topic_key, "quality": quality})
            new_state["avoided_log"] = avoided_log

        return new_state

    def get_fallback_question(self, topic: dict, attempt: int = 0) -> str:
        fallbacks = topic.get("fallbacks", [topic.get("question", "Tell me more.")])
        return fallbacks[min(attempt, len(fallbacks) - 1)]

    # ── SECTION: assess_vagueness (detect_vagueness) ─────────────────────────
    # ── Vagueness detection ────────────────────────────────────────────────────

    def detect_vagueness(self, text: str) -> Dict[str, Any]:
        word_count = len(text.split())
        if word_count < 5:
            return {"is_vague": True, "reason": "too_short", "severity": "high"}

        # Check for technical domain keywords first. If present, bypass generic vagueness.
        has_tech = any(re.search(p, text.lower()) for p in self.TECHNICAL_KEYWORDS)
        if has_tech:
            return {"is_vague": False, "reason": None, "severity": None}

        # Check main vague phrases
        matched = [p for p in self.VAGUE_PHRASES if re.search(p, text.lower())]
        if matched:
            severity = "high" if len(matched) >= 2 else "medium"
            return {"is_vague": True, "reason": "generic_language", "severity": severity}

        # Check conversational fillers (only trigger if it lacks specificity and is short)
        matched_fillers = [p for p in self.CONVERSATIONAL_FILLERS if re.search(p, text.lower())]
        
        # Exclude the first word from proper-noun check to avoid sentence-start false positives (e.g. "Basically")
        words = text.split()
        remaining_text = " ".join(words[1:]) if len(words) > 1 else ""
        has_specificity = bool(
            self.METRICS_PATTERN.search(text) or
            re.search(r'\b[A-Z][a-z]{3,}\b', remaining_text)
        )
        if matched_fillers and not has_specificity and word_count < 15:
            return {"is_vague": True, "reason": "conversational_filler_without_substance", "severity": "medium"}

        if word_count > 60 and not has_specificity:
            return {"is_vague": True, "reason": "long_but_generic", "severity": "medium"}

        return {"is_vague": False, "reason": None, "severity": None}

    async def detect_vagueness_llm(
        self,
        text: str,
        topic_label: str = "the topic",
        llm_service=None,
    ) -> Dict[str, Any]:
        """
        Section 6.3 — LLM-based vagueness pre-pass using claude-3-haiku.

        Uses a fast, cheap Haiku call to catch sophisticated vagueness that
        regex misses (e.g. 'we have strong customer relationships',
        'we're growing significantly'). Falls back to regex if LLM fails.

        Args:
            text:        The founder's last message.
            topic_label: The label of the topic we were asking about.
            llm_service: Optional LLMService instance. If None, falls back to regex.
        """
        # Fast regex pre-check — if clearly vague, skip LLM call
        regex_result = self.detect_vagueness(text)
        if regex_result["is_vague"] and regex_result["severity"] == "high":
            return regex_result

        # If too short to be meaningful, skip LLM call
        if len(text.split()) < 8 or llm_service is None:
            return regex_result

        system_prompt = (
            "You are an expert investor who evaluates whether startup founders give "
            "specific, evidence-backed answers or vague, generic ones.\n\n"
            "A vague answer:\n"
            "- Uses phrases like 'significant growth', 'strong relationships', 'good traction' without numbers\n"
            "- Makes claims without any concrete example or data point\n"
            "- Is evasive, circular, or avoids the actual question\n"
            "- Is fluffy marketing language with no operational specificity\n\n"
            "A specific answer:\n"
            "- Includes at least one concrete number, name, or verifiable claim\n"
            "- References a real situation, company, person, or metric\n"
            "- Directly addresses the question even if partially\n\n"
            "Respond with ONLY a JSON object on one line, no markdown:\n"
            '{"is_vague": true/false, "reason": "one phrase", "severity": "high/medium/low"}'
        )
        user_msg = (
            f"The investor asked about: {topic_label}\n"
            f"The founder said: {text[:600]}\n\n"
            "Is this answer vague? Reply with the JSON only."
        )
        try:
            # Use Groq/fast tier for near-instant vagueness classification (100-250ms) instead of 2-5s
            fast_model = "openai/gpt-oss-20b" if getattr(llm_service, "groq_client", None) else "claude-haiku-4-5"
            raw = await asyncio.wait_for(
                llm_service.generate_chat_response(
                    messages=[{"role": "user", "content": user_msg}],
                    system_prompt=system_prompt,
                    model=fast_model,
                    temperature=0.0,
                    timeout=2.5,
                    max_tokens=60,
                ),
                timeout=3.0,
            )
            import json
            result = json.loads(raw.strip())
            # Merge with regex result — escalate if LLM detects vagueness the regex missed
            if result.get("is_vague") and not regex_result["is_vague"]:
                return {
                    "is_vague": True,
                    "reason": result.get("reason", "llm_detected_vagueness"),
                    "severity": result.get("severity", "medium"),
                    "source": "llm",
                }
            return regex_result
        except Exception as e:
            # Fallback to regex silently
            return regex_result

    # ── Section 6.4: Proactive topic skip detection ───────────────────────────

    def detect_proactive_topic_coverage(
        self,
        founder_text: str,
        uncovered_topics: List[dict],
        current_topic_key: str,
    ) -> List[str]:
        """
        Section 6.4 — Detect when a founder proactively addresses a future topic.

        If the founder's answer also covers topics that haven't been asked yet,
        mark those as pre-covered so the simulation skips them. This makes the
        conversation feel like a real meeting rather than a checklist quiz.

        Returns a list of topic keys that should be auto-marked as covered.
        """
        text_lower = founder_text.lower()
        word_count = len(founder_text.split())

        # Only scan for skips on substantive answers (20+ words)
        if word_count < 20:
            return []

        # Keyword signals per topic key — if the founder uses these in an unprompted answer,
        # we treat the topic as proactively addressed.
        SKIP_SIGNALS: Dict[str, List[str]] = {
            "revenue":          [r"\b(?:arr|mrr|revenue|paying customers|monthly recurring)\b", r"\$[\d,]+"],
            "market_size":      [r"\b(?:tam|sam|som|billion|trillion|market size|total addressable)\b"],
            "unit_economics":   [r"\b(?:cac|ltv|payback period|customer acquisition cost|lifetime value)\b"],
            "team":             [r"\b(?:co-founder|cto|cpo|founding team|our team|team of)\b"],
            "use_of_funds":     [r"\b(?:use of funds|allocat|spending|18 months|24 months|runway)\b"],
            "moat":             [r"\b(?:moat|defensib|network effect|proprietary data|switching cost|patent)\b"],
            "differentiation":  [r"\b(?:competitor|unlike|differenti|unique|no one else|only (?:we|our))\b"],
            "go_to_market":     [r"\b(?:go.to.market|gtm|channel|sales motion|distribution|outreach)\b"],
            "retention":        [r"\b(?:churn|retention|nrr|net revenue retention|logo retention)\b"],
            "customer_acquisition": [r"\b(?:acquisition|how we get|our channel|marketing|cold outreach|referral)\b"],
            "pmf_signal":       [r"\b(?:product.market fit|pmf|retention|nps|customers say|users love)\b"],
            "burn_multiple":    [r"\b(?:burn multiple|burn rate|capital efficient|dollars per arr)\b"],
            "path_to_scale":    [r"\b(?:path to scale|100m|series b|series c|long.term|five year)\b"],
        }

        proactively_covered = []
        for topic in uncovered_topics:
            key = topic["key"]
            if key == current_topic_key:
                continue  # Skip the current topic — it's being addressed normally
            signals = SKIP_SIGNALS.get(key, [])
            if not signals:
                continue
            # Topic is proactively addressed if 2+ signals match OR 1 strong metrics match
            hits = sum(
                1 for pattern in signals
                if re.search(pattern, text_lower)
            )
            if hits >= 2 or (hits >= 1 and self.METRICS_PATTERN.search(founder_text)):
                proactively_covered.append(key)

        return proactively_covered

    # ── Founder segmentation ───────────────────────────────────────────────────

    def classify_founder(self, history: List[Dict], current_text: str) -> str:
        founder_texts = [current_text]
        for turn in history:
            if (turn.get("speaker") or turn.get("role", "")) in ("founder", "user"):
                founder_texts.append(turn.get("content", ""))
        all_text = " ".join(founder_texts)

        metrics_found = self.METRICS_PATTERN.findall(all_text)
        overconfident = sum(1 for p in self.OVERCONFIDENT_SIGNALS if re.search(p, all_text, re.IGNORECASE))
        vague_count = sum(1 for p in self.VAGUE_PHRASES if re.search(p, all_text, re.IGNORECASE))

        if len(metrics_found) >= 2 and vague_count <= 1:
            return "clear_thinker"
        if overconfident >= 2 and not metrics_found:
            return "overconfident"
        if vague_count >= 2:
            return "vague_thinker"
        if len(all_text.split()) < 40 and not metrics_found:
            return "underdeveloped"
        return "underdeveloped"

    # ── SECTION: determine_next_phase() ──────────────────────────────────────
    # ── Phase management ───────────────────────────────────────────────────────

    def determine_next_phase(
        self,
        current_phase: int,
        confidence: float,
        turn_count: int,
        founder_segment: str,
    ) -> int:
        thresholds = {
            1: {"clear_thinker": (0.50, 2), "overconfident": (0.40, 2),
                "vague_thinker": (0.65, 5), "underdeveloped": (0.60, 4)},
            2: {"clear_thinker": (0.70, 4), "overconfident": (0.60, 4),
                "vague_thinker": (0.82, 8), "underdeveloped": (0.80, 7)},
        }
        if current_phase not in thresholds:
            return current_phase
        conf_thr, turn_thr = thresholds[current_phase].get(founder_segment, (0.65, 5))
        if confidence >= conf_thr or turn_count >= turn_thr:
            return current_phase + 1
        return current_phase

    # ── SECTION: build_turn_directive() ──────────────────────────────────────
    # ── Directive builder ──────────────────────────────────────────────────────

    def build_turn_directive(
        self,
        current_topic: dict,
        phase: int,
        segment: str,
        vague_info: Dict[str, Any],
        consecutive_vague: int,
        avoided_log: List[dict],
        covered_insights: Dict[str, str],
    ) -> str:
        """
        Build the LLM instruction for this specific turn.
        One topic. One question. Always move forward.
        """
        lines = []

        # ── What to ask ───────────────────────────────────────────────────────
        lines.append("## YOUR ONE JOB THIS TURN")
        lines.append(f"Ask the founder about: **{current_topic['label'].upper()}**")
        lines.append(f'Suggested phrasing: "{current_topic["question"]}"')
        lines.append(
            "Rephrase naturally in your own voice. "
            "ONE question only — never bundle two questions together."
        )

        # ── Vagueness handling ────────────────────────────────────────────────
        if vague_info.get("is_vague"):
            if consecutive_vague <= 1:
                lines.append(
                    "\n## FOUNDER'S LAST ANSWER WAS VAGUE — reframe, don't repeat.\n"
                    "Acknowledge it briefly then ask for ONE concrete example: "
                    "a specific person, number, or real situation."
                )
            else:
                lines.append(
                    "\n## FOUNDER HAS BEEN VAGUE REPEATEDLY — INITIATE SILENCE LOCK.\n"
                    "Do NOT ask your question normally. You must use the Silence move.\n"
                    "Output exactly: *pauses* [SIGNAL:SILENCE]\n"
                    "Then ask ONE sharp, piercing follow-up on the same point. Do not let them off the hook."
                )

        # ── What you already know ─────────────────────────────────────────────
        if covered_insights:
            lines.append("\n## WHAT YOU ALREADY KNOW (do not re-ask about these):")
            for key, insight in list(covered_insights.items())[-6:]:
                lines.append(f"  — {key}: {insight}")

        # ── Segment tone ──────────────────────────────────────────────────────
        tone_map = {
            "clear_thinker":  "Founder is structured — skip basics, go deeper.",
            "vague_thinker":  "Founder gives generic answers — anchor every question to a specific example.",
            "overconfident":  "Founder makes bold claims without evidence — challenge assertions directly.",
            "underdeveloped": "Founder is early stage — ground them, don't attack.",
        }
        if segment in tone_map:
            lines.append(f"\n## TONE ADJUSTMENT: {tone_map[segment]}")

        # ── Topics they avoided (awareness only) ─────────────────────────────
        if avoided_log:
            flagged = [a["topic"] for a in avoided_log[-4:]]
            lines.append(
                f"\n## TOPICS FOUNDER AVOIDED SO FAR: {', '.join(flagged)}\n"
                "You may reference these if relevant, but keep moving forward."
            )

        # ── Mandatory output format ───────────────────────────────────────────
        lines.append("""
## MANDATORY OUTPUT — return ONLY this JSON, nothing else:
```json
{
  "analysis": {
    "topic_addressed": true,
    "address_quality": "full | partial | avoided | vague",
    "key_insight": "One sentence — what did the founder actually reveal?",
    "avoidance_detected": false
  },
  "intelligence_update": {
    "new_claims": ["specific claim from the founder's answer"],
    "confidence_increase": 0.08
  },
  "spoken_response": "Your words. Natural investor voice. Max 2 sentences. ONE question."
}
```""")

        return "\n".join(lines)


    # ── SECTION: get_all_topic_keys() ────────────────────────────────────────
    def get_all_topic_keys(self, stage: str) -> list:
        """Return all topic keys for a given stage."""
        topics = self.STAGE_TOPICS.get(stage, self.STAGE_TOPICS.get("seed", []))
        return [t["key"] for t in topics]


understanding_engine = UnderstandingEngine()
