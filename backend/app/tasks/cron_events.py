import asyncio
import logging
from urllib.parse import urlparse
from bs4 import BeautifulSoup
from playwright.async_api import async_playwright
import json

from app.database import AsyncSessionLocal
from app.models.networking_event import NetworkingEvent
from sqlalchemy.future import select
from app.services.llm_service import llm_service

logger = logging.getLogger(__name__)

async def fetch_luma_nairobi_events():
    events_data = []
    
    # We will search DuckDuckGo for Luma events in Nairobi
    search_url = "https://html.duckduckgo.com/html/?q=site:lu.ma+Nairobi+Tech+Events"

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36"
        )
        page = await context.new_page()
        
        try:
            await page.goto(search_url, timeout=30000)
            html = await page.content()
            soup = BeautifulSoup(html, "html.parser")
            
            # Extract links
            results = soup.find_all('a', class_='result__snippet')
            links = []
            for r in results:
                href = r.get('href')
                if href and "lu.ma" in href and "lu.ma/u/" not in href:
                    links.append(href)

            # Now visit each link to get details
            for link in set(links[:5]): # limit to 5 for v1 to avoid blocks
                # follow duckduckgo redirect
                actual_link = link
                if "uddg=" in link:
                    from urllib.parse import unquote
                    actual_link = unquote(link.split("uddg=")[1].split("&")[0])

                # Re-validate the *actual* navigation target, not just the
                # pre-redirect href checked above -- the earlier substring
                # check ran against the DuckDuckGo wrapper URL, not the real
                # destination this unwraps to. A proper host check (not
                # substring, which "evil.com/lu.ma-fake" would pass) on the
                # real target before the headless browser navigates there.
                host = urlparse(actual_link).netloc.lower()
                if host != "lu.ma" and not host.endswith(".lu.ma"):
                    logger.warning(f"Skipping non-lu.ma link after redirect unwrap: {actual_link}")
                    continue

                try:
                    await page.goto(actual_link, timeout=20000)
                    # wait for content to render
                    await page.wait_for_timeout(3000) 
                    page_content = await page.content()
                    events_data.append({"url": actual_link, "html": page_content})
                except Exception as e:
                    logger.error(f"Error visiting {actual_link}: {e}")
                    
        except Exception as e:
            logger.error(f"Error scraping duckduckgo: {e}")
            
        finally:
            await browser.close()
            
    return events_data

async def run_events_cron():
    """Weekly cron job to scrape and add Kenyan tech events."""
    logger.info("[cron_events] Starting weekly Kenyan events scrape...")
    
    try:
        raw_events = await fetch_luma_nairobi_events()
        
        if not raw_events:
            logger.warning("[cron_events] No events found on DuckDuckGo.")
            return

        async with AsyncSessionLocal() as db:
            for ev in raw_events:
                # Check if exists
                existing = await db.execute(select(NetworkingEvent).where(NetworkingEvent.link == ev['url']))
                if existing.scalars().first():
                    logger.info(f"[cron_events] Skipping existing event: {ev['url']}")
                    continue
                
                # Parse with LLM
                soup = BeautifulSoup(ev['html'], "html.parser")
                text_content = soup.get_text(separator=" ", strip=True)[:3000] # send top 3000 chars
                
                prompt = f"""
                Extract event details from this page text. Return ONLY valid JSON matching this schema:
                {{
                    "title": "Event Name",
                    "date_time": "Date and Time e.g., Thursday, Oct 12, 6:00 PM",
                    "location": "Nairobi, Kenya or Specific Venue",
                    "category": "mixer" | "pitch" | "panel" | "demo-day",
                    "key_investors": "Comma separated list of VCs/Investors mentioned, or null",
                    "confirmed_attendees": "Comma separated notable attendees, or null",
                    "tips": "One sentence networking tip based on the event context"
                }}
                
                Text:
                {text_content}
                """
                
                try:
                    response = await llm_service.generate_chat_response(
                        messages=[{"role": "user", "content": prompt}],
                        model="gemini-1.5-flash", # fast model
                        temperature=0.1
                    )
                    
                    # Clean markdown
                    clean = response.strip()
                    if "```json" in clean:
                        clean = clean.split("```json")[1].split("```")[0].strip()
                    elif "```" in clean:
                        clean = clean.split("```")[1].strip()
                        
                    data = json.loads(clean)
                    
                    new_event = NetworkingEvent(
                        title=data.get("title", "Tech Event Nairobi"),
                        date_time=data.get("date_time", "TBD"),
                        location=data.get("location", "Nairobi, Kenya"),
                        link=ev['url'],
                        category=data.get("category", "mixer"),
                        key_investors=data.get("key_investors"),
                        confirmed_attendees=data.get("confirmed_attendees"),
                        tips=data.get("tips")
                    )
                    db.add(new_event)
                    await db.commit()
                    logger.info(f"[cron_events] Added new event: {new_event.title}")
                    
                except Exception as e:
                    logger.error(f"[cron_events] LLM parsing failed for {ev['url']}: {e}")
                    
    except Exception as e:
        logger.error(f"[cron_events] Scraping job failed: {e}")
        
    logger.info("[cron_events] Finished Kenyan events scrape.")
