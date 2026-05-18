# VenturePrep — Project Map

AI-powered pitch training platform for African founders: investor simulation, deck analysis, voice/video coaching, advisor marketplace, and founder DNA profiling.

---

## How to Use This File

- **Never read whole files.** Use line offsets: `Read file.py offset=420 limit=60`.
- **Find anchor comments:** grep for `# ── SECTION:` (Python) or `// ──` (TypeScript) to jump to named blocks.
- **Grep for symbols:** `grep -n "function_name\|ClassName" path/to/file.py` to pin a line before reading.
- **Line numbers are approximate** (±10 lines) — always verify with a quick grep before editing.
- All paths below are **relative to project root** `C:\Users\Admin\Documents\VprepClaude\`.

---

## Change Request Template

```
File: [exact path from root, e.g. backend/app/routers/simulation.py]
Section: [section name from map below]
Approx line: [L###]
Change: [one sentence describing what to change]
Context: [any relevant background]
```

---

## Architecture Overview

- **Frontend:** React + TypeScript + Vite, Tailwind CSS, shadcn/ui, TanStack Query, Zustand stores — `frontend/src/`
- **Backend:** FastAPI + SQLAlchemy (PostgreSQL via Supabase), Celery + Redis for async tasks — `backend/app/`
- **Auth:** Supabase JWT (OTP-based, no passwords) — verified in `backend/app/auth.py`, stored in `auth-store.ts`
- **LLM:** Multi-provider via `llm_service.py` — Claude (primary), OpenAI, Gemini, Deepseek, Groq; structured fallback chain
- **AI Pipeline:** Simulation uses `understanding_engine.py` (topic/phase state machine) + `simulation_vc.txt` persona prompt
- **Storage:** Supabase Storage (decks, vault files), Pinecone (RAG vectors), Redis (Celery broker + job state)

---

## Feature Map

### Investor Simulation
| Layer | File | Key Lines |
|-------|------|-----------|
| Frontend page | `frontend/src/pages/SimulationPage.tsx` | Full: 1315 lines |
| — Imports + types | | L1–100 |
| — State variables | | L178–185 |
| — Timer: startQuestionTimer / stopQuestionTimer | | L284–310 |
| — handleInvestorResponse | | L311–390 |
| — handleSend | | L392–445 |
| — Vault Brief Modal UI | | L680–720 |
| — Auto-end banner | | L725–745 |
| — Chat UI render | | L750–830 |
| — Question timer bar | | L860–880 |
| — Verbal forensics debrief | | L600–660 |
| Backend router | `backend/app/routers/simulation.py` | Full: 903 lines |
| — Helpers + extract_json | | L30–67 |
| — build_investor_system_prompt | | L67–115 |
| — get_base_system_prompt | | L115–128 |
| — Request schemas (MessageRequest, timed_out field) | | L128–141 |
| — Whisper STT endpoint | | L144–156 |
| — GET /personas (from investor_listings DB) | | L158–239 |
| — POST /start (session start) | | L241–376 |
| — POST /{session_id}/message (main handler) | | L378–631 |
| ——— timed_out handling | | L449–460 |
| ——— SIGNAL:SILENCE detection | | L588–599 |
| ——— VERDICT signal + auto-termination | | L600–617 |
| ——— TEMP_LEVELS mapping + temperature_numeric | | L615–651 |
| — GET /{session_id}/history | | L634–656 |
| — POST /{session_id}/end + 4-step brutal analysis | | L658–903 |
| ——— Haiku forensics pre-pass | | L790–822 |
| ——— verbal_forensics return | | L917–930 |
| Topic/phase state machine | `backend/app/services/understanding_engine.py` | Full: 647 lines |
| — STAGE_TOPICS dict | | L26–390 |
| — _get_progression | | L415–419 |
| — get_current_topic | | L419–452 |
| — advance_topic | | L452–483 |
| — detect_vagueness | | L489–508 |
| — classify_founder | | L510–531 |
| — determine_next_phase | | L533–553 |
| — build_turn_directive | | L555–640 |
| — get_all_topic_keys | | L641–647 |
| Investor persona prompt | `backend/app/prompts/simulation_vc.txt` | Controls AI persona behavior |
| Report format prompt | `backend/app/prompts/simulation_report.txt` | Controls brutal critic report |
| Persona .md files | `backend/agents/simulation/personas/*.md` | 8 investor personas |
| Schemas | `backend/app/schemas/sessions.py` | L4–76 |
| — SimPersonaSchema | | L4 |
| — SimMessageSchema | | L15 |
| — SimSessionResponse | | L21 |
| — SimReportSchema | | L42 |

### Agent 0 — Founder DNA
| Layer | File | Key Lines |
|-------|------|-----------|
| Frontend page | `frontend/src/pages/Agent0Page.tsx` | Full: 1289 lines |
| Backend router | `backend/app/routers/agent0.py` | Full: 557 lines |
| — GET /questions/{level} | | L105 |
| — GET /levels | | L119 |
| — POST /sessions (create) | | L140 |
| — POST /sessions/{id}/answer | | L201 |
| — POST /sessions/{id}/report | | L261 |
| — POST /complete | | L345 |
| — GET /my-report | | L413 |
| — GET /personas | | L518 |
| Async tasks | `backend/app/tasks/agent0_tasks.py` | Full: 444 lines |
| Schemas | `backend/app/schemas/agent0.py` | Full: 126 lines |
| — Agent0SessionSchema | | L42 |
| — Agent0ReportSchema | | L70 |
| — Agent0CompleteResponse | | L124 |
| Persona config | `backend/agents/agent0/persona.md` | Agent 0 system persona |
| Questions bank | `backend/agents/agent0/questions.json` | All DNA questions |

### VentureChat (Vee AI Co-Founder)
| Layer | File | Key Lines |
|-------|------|-----------|
| Frontend component | `frontend/src/components/layout/VentureChat.tsx` | |
| — MEMORY_KEY + CfMemory interface | | L19–44 |
| — promptChips() — page-aware prompt suggestions | | L63–75 |
| — Cross-session memory restore (useEffect) | | L98–120 |
| — handleSend + WhatsApp escalation | | L169–234 |
| — WhatsApp inline button in chat | | L317–330 |
| — Footer WhatsApp link | | L349+ |
| Backend endpoint | `backend/app/routers/chat.py` | Full: 317 lines |
| — RAG_NAMESPACES dict (page → Pinecone namespace) | | L20–145 |
| — get_rag_context() | | L145–163 |
| — BASE_SYSTEM_PROMPT | | L163–218 |
| — ChatMessage / ChatRequest schemas | | L218–232 |
| — POST /ventureprep endpoint | | L234–317 |
| RAG vector store | `backend/app/services/pinecone_service.py` | Full: 102 lines |

### Platform Tour / Onboarding
| Layer | File | Key Lines |
|-------|------|-----------|
| Joyride tour | `frontend/src/components/layout/GlobalTour.tsx` | |
| — Step definitions (TOUR_STEPS) | | L19–83 |
| — Joyride styles | | L83–139 |
| — Component + run/step state | | L139–198 |
| Ghost cursor tour | `frontend/src/components/onboarding/GhostCursorTour.tsx` | |
| Onboarding flow | `frontend/src/components/onboarding/LayoutOnboarding.tsx` | |
| Onboarding tour | `frontend/src/components/onboarding/OnboardingTour.tsx` | |
| Tour store | `frontend/src/stores/tour-store.ts` | L1–22 — activeTour, run, stepIndex, startTour |

### Deck Master (Upload + Review + Build)
| Layer | File | Key Lines |
|-------|------|-----------|
| Upload/review page | `frontend/src/pages/DeckReviewPage.tsx` | Full: 995 lines |
| Build page | `frontend/src/pages/DeckBuildPage.tsx` | Full: 1084 lines |
| Deck page (simple) | `frontend/src/pages/DeckPage.tsx` | Full: 121 lines |
| Backend router | `backend/app/routers/decks.py` | Full: 718 lines |
| — GET / (list decks) | | L122 |
| — POST /upload | | L147 |
| — GET /poll/{deck_id} | | L218 |
| — GET /analysis/{deck_id} | | L297 |
| — POST /slides/{id}/slide/{n}/rewrite | | L333 |
| — PATCH /slides/{id}/slide/{n}/fix/{fix_id} | | L394 |
| — POST /build/start | | L488 |
| — POST /build/{id}/slides/{n}/action | | L575 |
| — POST /build/{id}/export | | L654 |
| — GET /build/{id}/download | | L698 |
| Async tasks | `backend/app/tasks/deck_tasks.py` | Full: 1372 lines |
| — _extract_pdf_slides | | L110 |
| — analyse_deck_task | | L871 |
| — _build_template_deck | | L883 |
| — export_deck_task | | L1367 |
| Prompts | `backend/app/prompts/deck_architect.txt` | Deck build AI |
| | `backend/app/prompts/deck_architect_rewrite.txt` | Slide rewrite AI |
| | `backend/app/prompts/deck_reviewer.txt` | Deck review/scoring AI |
| Schemas | `backend/app/schemas/decks.py` | Full: 90 lines |

### Pitch & Voice Analysis
| Layer | File | Key Lines |
|-------|------|-----------|
| Voice page | `frontend/src/pages/VoicePage.tsx` | Full: 745 lines |
| Pitch analysis page | `frontend/src/pages/PitchAnalysisPage.tsx` | Full: 753 lines |
| Video page | `frontend/src/pages/VideoPage.tsx` | Full: 679 lines |
| Backend voice router | `backend/app/routers/voice.py` | Full: 264 lines |
| — POST /start | | L26 |
| — POST /upload | | L54 |
| — POST /context | | L78 |
| — POST /{session_id}/end | | L115 |
| — GET /scripts | | L258 |
| Backend video router | `backend/app/routers/video.py` | Full: 161 lines |
| Voice prompt | `backend/app/prompts/voice_analyst.txt` | Voice scoring criteria |
| Video prompt | `backend/app/prompts/video_analyst.txt` | Video scoring criteria |
| Schemas | `backend/app/schemas/sessions.py` | VoiceSessionSchema L65, VideoSessionSchema L72 |

### Investor CRM
| Layer | File | Key Lines |
|-------|------|-----------|
| CRM page | `frontend/src/pages/InvestorCRMPage.tsx` | Full: 734 lines |
| CRM store | `frontend/src/stores/investor-crm-store.ts` | Full: 157 lines — pipeline state + API |
| Backend router | `backend/app/routers/crm.py` | Full: 263 lines |
| — GET /investors | | L97 |
| — POST /investors | | L112 |
| — PATCH /investors/{id} | | L147 |
| — GET /stages | | L206 |
| — POST /stages | | L226 |
| Investors DB router | `backend/app/routers/investors.py` | Full: 447 lines |
| — Static fallback DB | | L22–114 |
| — GET /all | | L114 |
| — GET /search | | L183 |
| — GET /matched | | L281 |
| — POST /{id}/enrich | | L320 |

### Advisor System
| Layer | File | Key Lines |
|-------|------|-----------|
| Advisors directory page | `frontend/src/pages/AdvisorsPage.tsx` | Full: 1090 lines |
| Advisor panel page | `frontend/src/pages/AdvisorPanelPage.tsx` | Full: 1153 lines |
| Advisor dashboard page | `frontend/src/pages/AdvisorDashboardPage.tsx` | Full: 278 lines |
| Advisor apply page | `frontend/src/pages/AdvisorApplyPage.tsx` | Full: 298 lines |
| Advisor insights page | `frontend/src/pages/AdvisorInsightsPage.tsx` | Full: 430 lines |
| Backend router | `backend/app/routers/advisor.py` | Full: 1479 lines |
| — POST /apply | | L191 |
| — GET /application-status | | L226 |
| — GET /directory | | L249 |
| — GET /jobs (founder view) | | L342 |
| — POST /jobs/{advisor_id} (create job) | | L406 |
| — PATCH /jobs/{id}/status | | L500 |
| — GET /jobs/{id}/messages | | L562 |
| — POST /jobs/{id}/messages | | L591 |
| — POST /jobs/{id}/message (advisor send) | | L664 |
| — POST /jobs/{id}/deliverables | | L678 |
| — PATCH /jobs/{id}/deliverables/{did}/accept | | L748 |
| — POST /vault/grants (vault access) | | L844 |
| — POST /reviews | | L988 |
| — GET /panel (advisor dashboard data) | | L1102 |
| — PATCH /panel/availability | | L1272 |
| — POST /jobs/{id}/pay/initialize (Paystack) | | L1325 |
| — POST /jobs/{id}/pay/verify | | L1419 |
| Payment service | `backend/app/services/paystack_service.py` | Full: 166 lines |
| Schemas | `backend/app/schemas/advisor.py` | AdvisorProfileSchema L4, AdvisorJobSchema L24 |

### Admin / Prompts
| Layer | File | Key Lines |
|-------|------|-----------|
| Admin dashboard page | `frontend/src/pages/AdminDashboardPage.tsx` | Full: 899 lines |
| Prompts page | `frontend/src/pages/PromptsPage.tsx` | Full: 1136 lines |
| Admin investor scraper page | `frontend/src/pages/AdminInvestorScraperPage.tsx` | |
| Admin prompts workflow page | `frontend/src/pages/AdminPromptsWorkflowPage.tsx` | |
| Backend admin router | `backend/app/routers/admin.py` | Full: 813 lines |
| — GET /stats | | L32 |
| — GET /users | | L60 |
| — PATCH /users/{id}/role | | L87 |
| — GET /advisor-applications | | L110 |
| — POST /advisor-applications/{id}/review | | L159 |
| — GET /engines (decision engine config) | | L219 |
| — GET /audit | | L437 |
| — GET /investors (admin investor mgmt) | | L575 |
| — POST /triggers/investors (manual cron) | | L732 |
| — POST /triggers/prompts | | L746 |
| Backend prompts router | `backend/app/routers/prompts.py` | Full: 180 lines |
| Prompt engine | `backend/app/services/prompt_engine.py` | Full: 751 lines |
| Prompt knowledge base | `backend/app/services/prompt_knowledge_base.py` | Full: 1163 lines |
| Cron: articles | `backend/app/tasks/cron_articles.py` | Full: 202 lines |
| Cron: investors | `backend/app/tasks/cron_investors.py` | Full: 266 lines |
| Cron: prompts | `backend/app/tasks/cron_prompts.py` | Full: 209 lines |

### Auth & Account
| Layer | File | Key Lines |
|-------|------|-----------|
| Auth page | `frontend/src/pages/AuthPage.tsx` | Full: 671 lines |
| Account settings page | `frontend/src/pages/AccountSettingsPage.tsx` | Full: 95 lines |
| Personalization page | `frontend/src/pages/PersonalizationPage.tsx` | Full: 703 lines |
| Auth store | `frontend/src/stores/auth-store.ts` | Full: 24 lines — user, token, setUser, logout |
| Backend auth router | `backend/app/routers/auth.py` | Full: 113 lines |
| — In-memory OTP store | | L17 |
| — POST /otp/send | | L41 |
| — POST /otp/verify | | L58 |
| — GET /me | | L79 |
| — POST /logout | | L107 |
| Backend account router | `backend/app/routers/account.py` | Full: 100 lines |
| JWT verification | `backend/app/auth.py` | Supabase JWT decode |
| Personalization router | `backend/app/routers/personalization.py` | Full: 434 lines |
| Persona selector | `frontend/src/components/personalization/PersonaSelector.tsx` | |
| Schemas | `backend/app/schemas/account.py` | AccountSettingsSchema L14 |

### Credits & Billing
| Layer | File | Key Lines |
|-------|------|-----------|
| Credits page | `frontend/src/pages/CreditsPage.tsx` | Full: 303 lines |
| Backend credits router | `backend/app/routers/credits.py` | Full: 410 lines |
| — GET /balance | | L119 |
| — GET /packs | | L153 |
| — POST /purchase (Paystack init) | | L163 |
| — POST /webhook (Paystack callback) | | L242 |
| — GET /verify/{reference} | | L316 |
| — POST /grant (admin grant) | | L386 |
| Paystack service | `backend/app/services/paystack_service.py` | Full: 166 lines |
| Webhooks router | `backend/app/routers/webhooks.py` | Full: 146 lines |

### Notifications
| Layer | File | Key Lines |
|-------|------|-----------|
| Notification dropdown | `frontend/src/components/layout/NotificationDropdown.tsx` | |
| Notification store | `frontend/src/stores/notification-store.ts` | Full: 41 lines — notifications, unread, markRead |
| Backend router | `backend/app/routers/notifications.py` | Full: 85 lines |
| — GET / (list) | | L14 |
| — PUT /{id}/read | | L40 |
| — PUT /read-all | | L73 |
| Notification service | `backend/app/services/notification_service.py` | Full: 200 lines |
| Email service | `backend/app/services/resend_service.py` | Full: 230 lines |

### Other Features
| Feature | Frontend | Backend |
|---------|----------|---------|
| Skills Engine | `pages/SkillsPage.tsx` (807 lines) | `routers/skills.py` (147 lines), `services/skills_engine.py` (1079 lines) |
| Founder Vault | `pages/ProjectKnowledgePage.tsx` (784 lines) | `routers/vault.py` (408 lines) |
| Toolbox | `pages/ToolboxPage.tsx` (1507 lines) | (calculators, DIY tools, how-to guides) |
| Team | `pages/TeamPage.tsx` (571 lines) | `routers/team.py` (205 lines) |
| Referrals | `pages/ReferralPage.tsx` (209 lines) | `routers/referrals.py` (163 lines), `services/referral_service.py` (169 lines) |
| Articles | `pages/Index.tsx` (dashboard hub, 1068 lines) | `routers/articles.py` (460 lines) |
| Group Sessions | `pages/GroupSessionsPage.tsx` (412 lines) | `routers/group_sessions.py` (365 lines) |
| Runway Calculator | `pages/RunwayCalculatorPage.tsx` (290 lines) | (client-side only) |
| Dilution Calculator | `pages/DilutionCalculatorPage.tsx` (276 lines) | (client-side only) |
| Dashboard | `pages/DashboardPage.tsx` (306 lines) | `routers/dashboard.py` (346 lines) |

---

## Large Files Index

### `backend/app/routers/advisor.py` (1479 lines)
| Section | Lines |
|---------|-------|
| Helpers (_fmt_ts, _serialize_*) | L105–178 |
| Request body schemas | L179–341 |
| GET /jobs (founder) | L342–386 |
| GET /jobs/{id} | L386–406 |
| POST /jobs/{advisor_id} (create) | L406–500 |
| PATCH /jobs/{id}/status | L500–562 |
| Messaging endpoints | L562–678 |
| Deliverables endpoints | L678–844 |
| Vault grants | L844–960 |
| Reviews | L988–1090 |
| POST /upload | L1090–1102 |
| GET /panel (advisor dashboard) | L1102–1272 |
| PATCH /panel/availability | L1272–1301 |
| Payment: initialize / verify | L1325–1479 |

### `backend/app/tasks/deck_tasks.py` (1372 lines)
| Section | Lines |
|---------|-------|
| Background DB session factory | L38–110 |
| PDF slide extraction | L110–225 |
| PDF text extraction | L225–241 |
| JSON parse helpers | L248–871 |
| analyse_deck_task (main entry) | L871–883 |
| _build_template_deck | L883–1367 |
| export_deck_task | L1367–1372 |

### `backend/app/services/prompt_knowledge_base.py` (1163 lines)
| Section | Lines |
|---------|-------|
| Knowledge base data (all topics) | L1–1000 |
| Query / retrieval functions | L1000–1163 |

### `backend/app/services/skills_engine.py` (1079 lines)
| Section | Lines |
|---------|-------|
| Skill Schema | L14–60 |
| Skills data (all skill objects) | L60–1015 |
| score_skill() | L1017–1056 |
| get_recommended_skills() | L1056–1066 |
| get_skills_by_gap() | L1066–1071 |
| get_all_skills() | L1078 |

### `backend/app/services/understanding_engine.py` (647 lines)
| Section | Lines |
|---------|-------|
| STAGE_TOPICS dict (full state machine) | L26–390 |
| Vague detection | L390–413 |
| Topic state management | L413–487 |
| Vagueness detection | L489–508 |
| Founder segmentation | L510–531 |
| Phase management | L533–553 |
| Directive builder | L555–640 |
| get_all_topic_keys | L641–647 |

### `backend/app/services/prompt_engine.py` (751 lines)
| Section | Lines |
|---------|-------|
| FounderContext dataclass | L8–60 |
| Prompt rendering functions | L60–751 |

### `frontend/src/pages/ToolboxPage.tsx` (1507 lines)
| Section | Lines |
|---------|-------|
| Tool definitions / registry | L1–200 |
| Calculator components | L200–800 |
| DIY tools UI | L800–1200 |
| Render + tabs | L1200–1507 |

### `frontend/src/pages/SimulationPage.tsx` (1315 lines)
*(See Investor Simulation section above for detailed breakdown)*

### `frontend/src/pages/Agent0Page.tsx` (1289 lines)
| Section | Lines |
|---------|-------|
| Types + question constants | L1–80 |
| State + fetch hooks | L80–200 |
| Answer handler | L200–320 |
| Report generation | L320–500 |
| Famous Mirror UI | L500–700 |
| Full report render | L700–1289 |

### `frontend/src/components/layout/AppLayout.tsx` (~400 lines)
| Section | Lines |
|---------|-------|
| Theme hook | L61–95 |
| Layout preference hook | L95–110 |
| Nav definitions | L109–144 |
| useNavItems() | L144–152 |
| CreditsBalance component | L152–163 |
| AgentsDropdown | L163–236 |
| ToolboxDropdown | L247–314 |
| AppLayout (main shell) | L314–end |

---

## Shared Infrastructure

### Stores (`frontend/src/stores/`)
| File | Size | Key exports |
|------|------|-------------|
| `auth-store.ts` | 24 lines | `useAuthStore` — user, token, setUser, logout |
| `tour-store.ts` | 22 lines | `useTourStore` — activeTour, run, stepIndex, startTour |
| `notification-store.ts` | 41 lines | `useNotificationStore` — notifications, unreadCount, markRead |
| `investor-crm-store.ts` | 157 lines | `useCRMStore` — pipeline state, API calls |

### Types (`frontend/src/types/api.ts`) — 384 lines
Key interfaces: `User` L6, `AuthSession` L22, `ReadinessScore` L29, `Agent0Report` L71, `SimSession` L143, `SimMessage` L151, `SimReport` L158, `InvestorListing` L217, `AdvisorJob` L258, `Notification` L324, `AccountSettings` L370

### API Client (`frontend/src/lib/api-client.ts`) — 166 lines
- `API_BASE_URL`: reads `VITE_API_BASE_URL` env var, falls back to `/api/v1`
- `DEFAULT_TIMEOUT_MS`: 30,000ms
- `export const apiClient` L165 — singleton instance

### Services (`frontend/src/services/index.ts`) — 120 lines
Thin wrappers around `apiClient` for each domain.

### Hooks
| Hook | File |
|------|------|
| `useAnalytics` | `frontend/src/hooks/use-analytics.ts` |
| `useToast` | `frontend/src/hooks/use-toast.ts` |
| `useMobile` | `frontend/src/hooks/use-mobile.tsx` |

### LLM Service (`backend/app/services/llm_service.py`) — 344 lines
| Method | Lines |
|--------|-------|
| `__init__` (provider setup) | L19–47 |
| `generate_chat_response` (main, Claude/OpenAI/Gemini) | L47–112 |
| `_gemini_response` | L112–176 |
| `generate_with_fallback` (multi-provider) | L176–231 |
| `generate_structured_report` | L231–255 |
| `extract_founder_dna` | L255–305 |
| `extract_founder_voice` | L305–end |

Provider priority: Claude Sonnet → OpenAI GPT-4o → Gemini → Deepseek → Groq

### App Entry Points
- `backend/app/main.py` — FastAPI app, all router registrations L144–168
- `frontend/src/App.tsx` — React router, all page routes
- `backend/app/config.py` — All env vars (Pydantic Settings)

### Config Env Vars (`backend/app/config.py`)
| Category | Variables |
|----------|-----------|
| DB | `DATABASE_URL`, `REDIS_URL` |
| Auth | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET` |
| LLM | `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `DEEPSEEK_API_KEY`, `GROQ_API_KEY` |
| Vector | `PINECONE_API_KEY`, `PINECONE_ENV`, `PINECONE_INDEX` (default: "ventureprep") |
| Payments | `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY` |
| Email | `RESEND_API_KEY` |
| Monitoring | `SENTRY_DSN` |

---

## Prompts & Personas

### Prompt Files (`backend/app/prompts/`)
| File | Controls | Key Tokens |
|------|----------|------------|
| `simulation_vc.txt` | Investor persona behavior during live sim | `[SIGNAL:SILENCE]` — investor goes quiet/locks UI; `[VERDICT:pass\|fail\|interested]` — triggers auto-termination; `[TEMP:engaged\|curious\|neutral\|skeptical\|checking_out]` — room temperature signal |
| `simulation_report.txt` | Post-session brutal critic report format | Structures 4-dimensional scoring + verbal forensics |
| `deck_architect.txt` | AI deck builder (build mode) | Slide-by-slide generation instructions |
| `deck_architect_rewrite.txt` | AI slide rewrite in build mode | Rewrite + improve single slide |
| `deck_reviewer.txt` | Deck upload analysis + scoring | Slide verdict (pass/concern/fail), fix suggestions |
| `video_analyst.txt` | Video pitch scoring | Body language, eye contact, energy scoring |
| `voice_analyst.txt` | Voice pitch analysis | Pace, filler words, confidence scoring |

### Investor Personas (`backend/agents/simulation/personas/`)
| File | Character |
|------|-----------|
| `alex_chen.md` | Silicon Valley VC, Series A focus |
| `amara_diallo.md` | Pan-African impact investor |
| `ben_horowitz.md` | Aggressive growth investor |
| `chen_wei.md` | Asia-Pacific strategic investor |
| `david_kopelman.md` | Early-stage seed investor |
| `grace_mukami.md` | East Africa focused VC |
| `marcus_okafor.md` | West Africa ecosystem builder |
| `priya_sharma.md` | South Asia/global emerging markets |

### Agent Config Service (`backend/app/services/agent_config_service.py`) — 142 lines
Loads persona `.md` files and merges them into system prompts at runtime.

---

## Database Models

All models inherit from `Base` (SQLAlchemy declarative).

| Model Class | Table | File |
|-------------|-------|------|
| `User` | `users` | `models/users.py` |
| `FounderProfile` | `founder_profiles` | `models/users.py` |
| `TeamMember` | `team_members` | `models/users.py` |
| `AdvisorProfile` | `advisor_profiles` | `models/users.py` |
| `SimulationSession` | `simulation_sessions` | `models/sessions.py` |
| `SimulationTurn` | `simulation_turns` | `models/sessions.py` |
| `VoiceSession` | `voice_sessions` | `models/sessions.py` |
| `VideoSession` | `video_sessions` | `models/sessions.py` |
| `Agent0Session` | `agent0_sessions` | `models/agent0.py` |
| `Agent0Answer` | `agent0_answers` | `models/agent0.py` |
| `Agent0Report` | `agent0_reports` | `models/agent0.py` |
| `DeckUpload` | `deck_uploads` | `models/decks.py` |
| `DeckAnalysis` | `deck_analyses` | `models/decks.py` |
| `DeckBuildSession` | `deck_build_sessions` | `models/decks.py` |
| `VaultFile` | `vault_files` | `models/vault.py` |
| `VaultAccessGrant` | `vault_access_grants` | `models/vault.py` |
| `AdvisorRequest` | `advisor_requests` | `models/advisor.py` |
| `AdvisorMessage` | `advisor_messages` | `models/advisor.py` |
| `AdvisorDeliverable` | `advisor_deliverables` | `models/advisor.py` |
| `AdvisorTransaction` | `advisor_transactions` | `models/advisor.py` |
| `AdvisorReassignment` | `advisor_reassignments` | `models/advisor.py` |
| `AdvisorReview` | `advisor_reviews` | `models/advisor.py` |
| `AdvisorApplication` | `advisor_applications` | `models/advisor_application.py` |
| `InvestorListing` | `investor_listings` | `models/listings.py` |
| `ListingSector` | `listing_sectors` | `models/listings.py` |
| `ListingGeography` | `listing_geographies` | `models/listings.py` |
| `ScrapeJob` | `scrape_jobs` | `models/listings.py` |
| `ListingQueue` | `listing_queue` | `models/listings.py` |
| `CRMInvestorEntry` | `crm_investor_entries` | `models/crm.py` |
| `CRMCustomStage` | `crm_custom_stages` | `models/crm.py` |
| `Notification` | `notifications` | `models/notifications.py` |
| `UserCredits` | `user_credits` | `models/credits.py` |
| `CreditTransaction` | `credit_transactions` | `models/credits.py` |
| `Article` | `articles` | `models/articles.py` |
| `ArticleLike` | `article_likes` | `models/articles.py` |
| `Prompt` | `prompts` | `models/prompts.py` |
| `PromptSession` | `prompt_sessions` | `models/prompts.py` |
| `PromptQueue` | `prompt_queue` | `models/prompts.py` |
| `PromptScrapeJob` | `prompt_scrape_jobs` | `models/prompts.py` |
| `GroupSession` | `group_sessions` | `models/group_sessions.py` |
| `GroupSessionAttendee` | `group_session_attendees` | `models/group_sessions.py` |
| `ReferralCode` | `referral_codes` | `models/referral.py` |
| `Referral` | `referrals` | `models/referral.py` |
| `UserSession` | `user_sessions` | `models/analytics.py` |
| `PageVisit` | `page_visits` | `models/analytics.py` |
| `DashboardActivity` | `dashboard_activity` | `models/platform.py` |
| `AdminAuditLog` | `admin_audit_log` | `models/platform.py` |
| `ReferenceTag` | `reference_tags` | `models/reference.py` |
| `PromptCategory` | `prompt_categories` | `models/reference.py` |

---

## Backend Schemas

| File | Key Classes |
|------|-------------|
| `schemas/sessions.py` | `SimPersonaSchema`, `SimMessageSchema`, `SimSessionResponse`, `SimDimensionFeedback`, `SimKeyMoment`, `TrustLossMoment`, `SimReportSchema`, `VoiceSessionSchema`, `VideoSessionSchema` |
| `schemas/agent0.py` | `Agent0QuestionSchema`, `Agent0LevelSchema`, `Agent0SessionSchema`, `Agent0ReportSchema`, `FamousMirrorSchema`, `LevelInsightsSchema`, `Agent0CompleteResponse` |
| `schemas/decks.py` | `SlideFixSchema`, `SlideAnalysisSchema`, `DeckAnalysisSchema`, `DeckUploadResponse`, `DeckBuildSessionSchema`, `DeckBuildStartRequest`, `SlideActionRequest` |
| `schemas/advisor.py` | `AdvisorProfileSchema`, `AdvisorMessageSchema`, `AdvisorJobSchema`, `AdvisorApplicationSchema` |
| `schemas/users.py` | `UserBase`, `FounderProfileBase`, `UserWithProfile` |
| `schemas/dashboard.py` | `ReadinessScoreSchema`, `ScoreHistoryEntry`, `ModuleProgressSchema`, `ActivityItemSchema` |
| `schemas/account.py` | `AccountSettingsSchema`, `UpdateAccountSettingsSchema`, `NotificationPreferences` |
| `schemas/admin.py` | `AdminStatsSchema` |
| `schemas/listings.py` | `InvestorListingSchema`, `InvestorSearchParams` |
| `schemas/notifications.py` | `NotificationSchema`, `NotificationMarkRead` |
| `schemas/prompts.py` | `PromptSchema` |

---

## Section Anchor Format

The codebase uses these comment conventions to mark named sections — use these as grep targets:

**Python (backend):**
```python
# ── SECTION: Section Name ──────────────────────────────────────────────────
# ── Section Name ────────────────────────────────────────────────────────────
```

**TypeScript (frontend):**
```typescript
// ── Section Name ─────────────────────────────────────────────────────────────
```

**Examples to grep:**
- `grep -n "# ── " backend/app/routers/simulation.py` → all named sections
- `grep -n "// ── " frontend/src/components/layout/VentureChat.tsx` → all named sections
- `grep -n "SECTION:" backend/app/routers/simulation.py` → only SECTION-tagged blocks

**Simulation router specific anchors** (exact strings to search):
- `"# ── Helpers"` → L30
- `"# ── Request schemas"` → L128
- `"# ── Session start"` → L239
- `"# ── Message handler"` → L376
- `"SECTION: Timer / timed_out"` → L449
- `"SECTION: SIGNAL:SILENCE"` → L588
- `"SECTION: VERDICT signal"` → L600
- `"# ── Session end + 4-step"` → L656
- `"SECTION: Report return / verbal_forensics"` → L917

---

*Last updated: 2026-04-14. Re-run targeted greps when line counts shift significantly after large refactors.*
