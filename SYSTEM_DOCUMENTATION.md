# VenturePrep Platform: Core System Documentation

VenturePrep is a high-performance "AI Pitch Coach" platform designed specifically for founders in emerging markets (particularly Africa) to bridge the gap between their current readiness and VC fundraising expectations.

---

## 🏗️ 1. Architecture & Framework

The platform follows a modern, asynchronous decoupled architecture designed for high scalability and real-time AI interactions.

### Backend Infrastructure
*   **Framework**: FastAPI (Python 3.12+). Selected for its native asynchronous support, type-safety with Pydantic, and high-performance ASGI capabilities.
*   **ORM**: SQLAlchemy 2.0 (Async). Handles complex relational mappings between founders, sessions, and AI-generated reports.
*   **Database**: PostgreSQL (Supabase). Utilizes JSONB fields for flexible AI "Knowledge Base" (DNA) storage and persistent session tracking.
*   **Server**: Uvicorn. High-speed ASGI server optimized for local development and cloud deployment.
*   **Integration**: Seamlessly interfaces with Supabase Auth for JWT-secured endpoints and role-based access control (Admin vs. Founder).

### Frontend Infrastructure
*   **Core**: React + TypeScript (Vite). Fast build times with static typing ensures UI reliability across complex states.
*   **Styling**: Tailwind CSS + shadcn/ui. Provides a premium, standard-compliant design system using the "Gold/Black/White" brand palette.
*   **State Management**: Zustand. Used for lightweight, global authentication and theme state without the overhead of Redux.
*   **Animations**: Framer Motion. Handles micro-interactions and smooth page transitions for a premium user experience.

---

## 🚀 2. Core Capabilities & Feature Roadmap

The system is built as a series of interconnected "Agents" that share a single source of truth: the **Founder Profile**.

### ✨ Feature A: Agent 0 (Readiness Assessment)
*   **Function**: A multi-level diagnostic tool that gauges a startup's "Readiness Score" based on Institutional VC criteria.
*   **Linkage**: Feeds initial data into the *Founder DNA* and identifies the primary "Objection" used by the *VC Simulator*.

### ✨ Feature B: Deck Doctor (Pitch Deck Analysis)
*   **Function**: Automated slide-by-slide teardown of uploaded PDFs. Analyzes TAM/SAM/SOM logic, solution clarity, and narrative flow.
*   **Linkage**: Results are aggregated into the *Smart Timeline* to show improvement trends.

### ✨ Feature C: VC Simulator (Mock Interviews)
*   **Function**: A text and voice-enabled simulation environment where founders can bat against different AI personas (The Skeptic, The Mentor, The Partner).
*   **Linkage**: Real-time dialogue is analyzed to synthesize the *Founder Voice* profile.

### ✨ Feature D: Knowledge Base (Founder DNA & Voice)
*   **Function**: The persistent memory bank of the platform.
    *   **DNA**: Stores factual data (Revenue, Team, Market).
    *   **Voice**: Stores communication style (Tone, Style, Paragraph examples).
*   **Linkage**: This is the "Engine Room" — all other agents query this pool to ensure responses are context-aware and authentic to the founder.

---

## 📊 3. Admin & Analytics Engine

The Admin Dashboard provides real-time visibility into platform health and user engagement:
*   **Global Sessions**: Tracks active user counts using persistent browser fingerprinting.
*   **Bounce Rate Analysis**: Identifies drop-off points in the funnel (e.g., between Agent 0 and Deck Upload).
*   **Engagement Metrics**: Tracks exactly how much time founders spend in simulations versus editing their DNA.

---

## ⚠️ 4. Known Limitations & Solutions

### Limitation 1: AI API Credit Exhaustion
*   **Issue**: Backend tasks (Investor seeding, Prompt generation) will fail if the LLM provider (Anthropic/OpenAI) balance is zero.
*   **Solution**: Purchase API credits in the provider console. The platform includes automatic fallback logic to try Gemini or GPT-4o if the primary provider (Claude) is unavailable.

### Limitation 2: Database Connection Congestion
*   **Issue**: On startup, dense background "cron" tasks (seeding investor data) can time out the database connection on lower-tier Supabase instances.
*   **Solution**: I have temporarily disabled automatic seeding in `app/main.py`. This should be re-enabled only once the database is upgraded or the initial schema is fully established.

### Limitation 3: Browser-Specific Voice Support
*   **Issue**: The VC Simulator uses the Web Speech API, which behaves differently across Chrome, Safari, and Firefox (e.g., voice availability and recognition accuracy).
*   **Solution**: Implement a server-side TTS/STT bridge (like Whisper or ElevenLabs) to ensure a uniform experience across all devices.

---

## 🛠️ 5. Deployment & Maintenance

### Starting the System
1.  **Database**: Ensure the SQL schema (located in your initialization scripts) is applied to the Supabase SQL editor.
2.  **Backend**: `uvicorn app.main:app --reload`
3.  **Frontend**: `npm run dev`

### Schema Synchronization
If the application throws an `UndefinedColumnError`, it means the database is out of sync with the models. Use the provided `force_schema_update.py` script to immediately reconcile the SQL tables with the latest AI features.
