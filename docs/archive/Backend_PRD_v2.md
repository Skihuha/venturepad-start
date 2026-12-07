# VenturePrep Backend PRD (v2.0 - Frontend Aligned)

## Overview
This PRD outlines the complete backend specifications for the VenturePrep application. It is aligned with the original `VenturePrep_PRD_v1.5` but includes significant additions to support the specific API requirements discovered in the Lovable frontend implementation.

## Tech Stack
- **Framework**: FastAPI (Python 3.12)
- **Database**: PostgreSQL (asyncpg), Supabase (Auth, Storage), Pinecone (Vector Search)
- **Background Jobs**: Celery + Redis
- **AI/ML**: Anthropic Claude (Text/Analysis), Deepgram (Voice/ASR), ElevenLabs (TTS), MediaPipe
- **Payments**: Stripe Connect

## Discrepancies Resolved from Frontend Analysis
The frontend implementation requires several endpoints that were absent from the original PRD. These have been added below:
1. **Dashboard Module**: Added endpoints for readiness score, history, progress, and recent activity.
2. **Notification Module**: Added endpoints for fetching and reading notifications.
3. **Simulation/Voice/Video**: The original PRD specified WebSockets, but the frontend also defines REST endpoints for starting sessions and fetching reports. We will support both or adapt the frontend to use WebSockets as planned in the PRD, but the REST endpoints have been defined.
4. **Agent 0**: Adjusted paths (e.g., `/api/v1/agent0/start` instead of `/session`).
5. **Account**: Added `/settings` endpoints.

## Database Schema (26 Tables)
In addition to the 24 tables specified in v1.5, we add:
25. `notifications`: Tracks user notifications (toast/bell).
26. `dashboard_activity`: Materialized view or table to track recent activity across modules.

## Complete API Reference (Frontend-Aligned)
All endpoints are prefixed with `/api/v1`.

### 1. Auth & Account
- `GET /account/settings`: Retrieve user profile and settings.
- `PUT /account/settings`: Update user profile (name, company, preferences).
- `DELETE /account/delete`: Perform full cascading deletion of user data and anonymize agent0_sessions.

### 2. Dashboard
- `GET /readiness/score`: Retrieve the current readiness score and threshold.
- `GET /readiness/history`: Retrieve the historical progression of the readiness score.
- `GET /dashboard/modules`: Retrieve progress summary for Agent 0, Deck, Simulation, Voice, and Video.
- `GET /dashboard/activity`: Retrieve the last 5 activities for the user timeline.

### 3. Agent 0
- `POST /agent0/start`: Initialize a new Agent 0 session.
- `GET /agent0/questions/{questionNumber}`: Fetch specific question data.
- `POST /agent0/{sessionId}/answer`: Submit an answer (requires `question_id`, `choice_id`).
- `POST /agent0/{sessionId}/report`: Capture email and trigger Celery task `generate_dna_report_task`.
- `GET /agent0/report/{sessionId}`: Fetch the completed DNA report.

### 4. Deck Studio
- `POST /decks/upload`: Upload PDF (multipart/form-data) to Supabase Storage, trigger `analyse_deck_task`.
- `GET /decks/{deckId}/analysis`: Retrieve analysis results.
- `PUT /decks/{deckId}/slides/{slideNumber}/fixes/{fixId}`: Mark a specific fix as resolved or unresolved.
- `POST /decks/build/start`: Start a deck building session based on business/investor type.
- `POST /decks/build/{buildId}/slides/{slideNumber}/accept`: Accept an AI draft slide.
- `POST /decks/build/{buildId}/slides/{slideNumber}/reject`: Reject an AI draft slide.
- `POST /decks/build/{buildId}/slides/{slideNumber}/rewrite`: Instruct AI to rewrite the slide.
- `POST /decks/build/{buildId}/export`: Trigger `export_deck_task` to generate a `.pptx` file.

### 5. Simulation Room
- `GET /simulation/personas`: Fetch available investor personas.
- `POST /simulation/start`: Initialize a simulation session with a selected persona.
- `POST /simulation/{sessionId}/message`: Send a chat message (if fallback to REST) or handled via WS `/simulation/ws/{sessionId}`.
- `POST /simulation/{sessionId}/end`: End the session, trigger `generate_simulation_report_task`.
- `GET /simulation/{sessionId}/report`: Fetch the post-session report.

### 6. Voice & Video
- `POST /voice/start`: Start a voice session, returns Deepgram token.
- `POST /voice/{sessionId}/end`: Trigger `generate_voice_report_task`.
- `GET /voice/{sessionId}/report`: Retrieve Voice analysis report.
- `POST /video/start`: Start a video session, returns Deepgram token + session init.
- `POST /video/{sessionId}/end`: Trigger `generate_video_report_task`.
- `GET /video/{sessionId}/report`: Retrieve Video analysis report.
- *Note*: WebSocket endpoints for streaming Deepgram and MediaPipe Landmarks will remain at `/ws/...` as per PRD.

### 7. Investor Database
- `GET /investors/listings`: Paginated and filtered fetching of investor listings.
- `GET /investors/recommendations`: Fetch Pinecone-backed recommendations based on user's profile.
- `GET /investors/listings/{id}`: Detailed listing info.

### 8. Advisor Portal
- `GET /advisors`: List of all approved advisors.
- `GET /advisor/jobs`: List of jobs associated with the current founder or advisor.
- `GET /advisor/jobs/{jobId}`: Detailed job info.
- `POST /advisor/request`: Founder requests an advisor job (requires Stripe auth).
- `POST /advisor/jobs/{jobId}/accept`: Advisor accepts the job, sets price and deadline.
- `POST /advisor/jobs/{jobId}/decline`: Advisor declines the job.
- `POST /advisor/jobs/{jobId}/deliver`: Advisor uploads final deliverables.
- `POST /advisor/jobs/{jobId}/messages`: Send a message to the job thread.
- `POST /advisor/apply`: Public endpoint to apply to be an advisor.

### 9. Prompt Library
- `GET /prompts`: Paginated search (Lexical + Pinecone).
- `GET /prompts/categories`: Fetch available prompt categories.

### 10. Admin Portal
- `GET /admin/stats`: Fetch high-level KPIs and metrics.
- `GET /admin/advisor/applications`: Fetch pending/approved/rejected advisor applications.
- `POST /admin/advisor/applications/{id}/approve`: Approve advisor and provision account.
- `POST /admin/advisor/applications/{id}/reject`: Reject with a mandatory reason.

### 11. Notifications
- `GET /notifications`: Retrieve unread and recent notifications.
- `PUT /notifications/{id}/read`: Mark specific notification as read.
- `PUT /notifications/read-all`: Mark all notifications as read.
