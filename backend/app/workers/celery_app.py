import os
from celery import Celery
from app.config import settings

# This tells Celery to use Redis as the broker and backend
celery_app = Celery(
    "ventureprep",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
    include=[
        "app.tasks.deck_tasks",
        "app.tasks.agent0_tasks",
        "app.tasks.report_tasks",
    ]
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
)

# Load the beat schedule from a separate file
celery_app.config_from_object('app.workers.beat_schedule')
