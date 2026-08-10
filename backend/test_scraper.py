import asyncio
import os
from dotenv import load_dotenv

# Load env before importing app modules
load_dotenv()

from app.tasks.cron_events import run_events_cron

async def main():
    await run_events_cron()

if __name__ == "__main__":
    asyncio.run(main())
