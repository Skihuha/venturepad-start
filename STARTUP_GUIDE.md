# VenturePrep — Local Startup Guide

## Prerequisites
- Python 3.12+
- Node.js 18+
- Redis (for Celery background tasks)

---

## 1. Start the Backend (FastAPI)

```bash
cd backend

# Activate virtual environment (if not already)
.venv\Scripts\activate     # Windows
# OR
source .venv/bin/activate   # Mac/Linux

# Start the API server
# IMPORTANT: use --host 0.0.0.0 on Windows to avoid WinError 10013
uvicorn app.main:app --host 0.0.0.0 --reload --port 8000
```
.venv\Scripts\activate && uvicorn app.main:app --host 0.0.0.0 --reload --port 8000

The API will be at: http://localhost:8000
API docs at: http://localhost:8000/docs

> **Windows note:** If you see `[WinError 10013] An attempt was made to access a socket in a way forbidden…`
> it means something else holds `127.0.0.1:8000`. Use `--host 0.0.0.0` (shown above) to bind on
> all interfaces instead — this always works.
> To free port 8000 manually run:
> ```
> for /f "tokens=5" %a in ('netstat -ano ^| findstr 127.0.0.1:8000 ^| findstr LISTENING') do taskkill /PID %a /F
> ```

---

## 2. Start the Frontend (Vite + React)

```bash
cd frontend
npm install      # first time only
npm run dev
```

The app will be at: http://localhost:8080

---

## 3. (Optional) Start Celery Worker for Background Jobs

> Required for Agent 0 DNA report generation after completing the assessment.

```bash
# In a separate terminal, with Redis running
cd backend
.venv\Scripts\activate

celery -A app.workers.celery_app worker --loglevel=info
```

---

## 4. Environment Variables

Backend `.env` is at `backend/.env` — all keys are already configured.

If you need to add/update keys:
- `SUPABASE_JWT_SECRET` — from Supabase Dashboard → Settings → API
- `ANTHROPIC_API_KEY` — Claude API key for agent reports
- `DATABASE_URL` — Supabase Postgres connection string

---

## Testing Auth Flow

1. Go to http://localhost:8080
2. Click "Get Started" → Sign up as a Founder
3. Complete the 4-step signup (role → founder type → profile → credentials)
4. You'll be redirected to the dashboard
5. The backend auto-provisions your user profile on first login

---

## Agent Flow

1. From Dashboard, click "Execute Baseline" or go to http://localhost:8080/agent0
2. Answer all 9 questions across 3 levels
3. Submit your email to trigger report generation
4. If Celery is running, the report generates in ~30 seconds
5. Dashboard will show your archetype, strengths, and readiness score

---

## Simulation Flow

1. Go to http://localhost:8080/simulation
2. Choose an AI investor (Alex Chen, Priya Sharma, Marcus Okafor)
3. Choose difficulty (Easy → Brutal)
4. Type your pitch responses
5. Click "End & Assess" for your debrief

---

## Architecture Overview

```
frontend (Vite/React) ←→ backend (FastAPI) ←→ Supabase PostgreSQL
                                 ↓
                        Celery Worker (Redis)
                                 ↓
                      LLM (Claude/GPT-4) for reports
```

### Agent Configuration Files
```
backend/agents/
├── agent0/
│   ├── persona.md          ← Agent identity & archetypes
│   ├── skills.md           ← Agent capabilities
│   └── questions.json      ← Assessment questions (9 questions, 3 levels)
└── simulation/
    ├── skills.md           ← Simulation agent capabilities
    └── personas/
        ├── alex_chen.md    ← Pan-Africa Growth VC
        ├── priya_sharma.md ← Impact/DFI investor
        └── marcus_okafor.md← Series A growth partner
```

To add a new persona, create a new `.md` file in `backend/agents/simulation/personas/`
following the same format. It will automatically appear in the simulation picker.
