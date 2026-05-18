# Celery Beat Schedules
# Only reference tasks that exist in app/tasks/.
# Commented entries are planned but not yet implemented.
beat_schedule = {
    # Future: add maintenance tasks here as they are built
    # 'overdue_job_detector': {
    #     'task': 'app.tasks.maintenance_tasks.overdue_job_detector',
    #     'schedule': crontab(hour=8, minute=0),
    # },
}
