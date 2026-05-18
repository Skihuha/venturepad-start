import os

files = [
    # backend root
    "backend/Dockerfile.web",
    "backend/Dockerfile.worker",
    "backend/.env.example",
    "docker-compose.yml",
    ".env.example",
    # backend/app
    "backend/app/__init__.py",
    "backend/app/main.py",
    "backend/app/config.py",
    "backend/app/database.py",
    "backend/app/auth.py",
    # backend/app/routers
    "backend/app/routers/__init__.py",
    "backend/app/routers/auth.py", 
    "backend/app/routers/agent0.py", 
    "backend/app/routers/decks.py", 
    "backend/app/routers/simulation.py",
    "backend/app/routers/voice.py", 
    "backend/app/routers/video.py", 
    "backend/app/routers/investors.py", 
    "backend/app/routers/advisor.py", 
    "backend/app/routers/prompts.py", 
    "backend/app/routers/admin.py", 
    "backend/app/routers/webhooks.py", 
    "backend/app/routers/account.py",
    "backend/app/routers/notifications.py",
    "backend/app/routers/dashboard.py",
    # backend/app/models
    "backend/app/models/__init__.py",
    "backend/app/models/users.py", 
    "backend/app/models/reference.py", 
    "backend/app/models/agent0.py", 
    "backend/app/models/decks.py", 
    "backend/app/models/sessions.py",
    "backend/app/models/listings.py", 
    "backend/app/models/advisor.py", 
    "backend/app/models/prompts.py", 
    "backend/app/models/platform.py",
    "backend/app/models/notifications.py",
    "backend/app/models/advisor_applications.py",
    # backend/app/schemas
    "backend/app/schemas/__init__.py",
    "backend/app/schemas/users.py", 
    "backend/app/schemas/reference.py", 
    "backend/app/schemas/agent0.py", 
    "backend/app/schemas/decks.py", 
    "backend/app/schemas/sessions.py",
    "backend/app/schemas/listings.py", 
    "backend/app/schemas/advisor.py", 
    "backend/app/schemas/prompts.py", 
    "backend/app/schemas/platform.py",
    "backend/app/schemas/notifications.py",
    "backend/app/schemas/advisor_applications.py",
    # backend/app/services
    "backend/app/services/__init__.py",
    "backend/app/services/claude_service.py", 
    "backend/app/services/pinecone_service.py", 
    "backend/app/services/storage_service.py",
    "backend/app/services/stripe_service.py", 
    "backend/app/services/resend_service.py", 
    "backend/app/services/deepgram_service.py",
    "backend/app/services/advisor_application_service.py",
    "backend/app/services/readiness_service.py",
    # backend/app/workers (Celery config & tasks)
    "backend/app/workers/__init__.py",
    "backend/app/workers/celery_app.py",
    "backend/app/workers/beat_schedule.py",
    "backend/app/workers/tasks/__init__.py",
    "backend/app/workers/tasks/deck_tasks.py",
    "backend/app/workers/tasks/report_tasks.py",
    "backend/app/workers/tasks/agent0_tasks.py",
    "backend/app/workers/tasks/pinecone_tasks.py",
    "backend/app/workers/tasks/stripe_tasks.py",
    "backend/app/workers/tasks/maintenance_tasks.py",
    # backend/app/utils
    "backend/app/utils/__init__.py",
    "backend/app/utils/data_deletion.py",
    # tests
    "backend/tests/__init__.py",
    "backend/tests/conftest.py",
]

for f in files:
    try:
        os.makedirs(os.path.dirname(f), exist_ok=True)
        with open(f, 'w') as fh:
            # write an empty placeholder
            fh.write("")
    except Exception as e:
        print(f"Error creating {f}: {e}")

print("Scaffolding completed.")
