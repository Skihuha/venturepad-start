"""LinkedIn → VenturePrep Opportunities.

Reads the latest posts on investors' and accelerators' LinkedIn company pages and
sends the ones that announce a call to apply to the `opportunities-feeds` Edge
Function. That function applies the same rules as the RSS import: a post goes live
only if it states a deadline at least 2 days away and links to a working official
page; everything else is held for review in the admin panel.

Run this on your own computer, signed in with your own LinkedIn account. Your
LinkedIn session is saved to ./linkedin_session.json and never leaves this machine.

  python run.py login              # once: opens a browser, sign in to LinkedIn yourself
  python run.py scrape --dry-run   # see what would be added, nothing saved
  python run.py scrape             # add them

LinkedIn's terms do not allow automated access, and LinkedIn may restrict an account
that does it. Keep runs small (default 25 pages, slow pace) and stop if LinkedIn warns you.
"""
import argparse
import asyncio
import json
import os
import random
import re
import sys
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
SESSION = Path(os.environ.get("LINKEDIN_SESSION_PATH", HERE / "linkedin_session.json"))
STATE = HERE / "state.json"          # when each page was last read, so runs rotate through them
PAGES_FILE = HERE / "pages.txt"
SUPABASE_URL = os.environ.get("SUPABASE_URL", "https://bujqxjqwhrisugtipdfn.supabase.co").rstrip("/")

# Same idea as the server-side filter; cuts the upload to posts that could be calls.
CALL = re.compile(r"\b(apply|applications?|deadline|call for|nominations?|register)\b", re.I)
ABOUT = re.compile(r"\b(start-?ups?|entrepreneur\w*|founders?|accelerat\w+|incubat\w+|venture|smes?|small business\w*|pitch|grant|fund(ing)?|prize|challenge|fellowship)\b", re.I)


def load_env() -> None:
    env = HERE / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def service_key() -> str:
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not key:
        sys.exit("Set SUPABASE_SERVICE_ROLE_KEY in scripts/linkedin_opportunities/.env (Supabase dashboard → Project Settings → API keys → legacy service_role).")
    return key


def http_json(url: str, *, data=None, headers=None, timeout=180):
    req = urllib.request.Request(url, method="POST" if data is not None else "GET",
                                 data=json.dumps(data).encode() if data is not None else None,
                                 headers={"Content-Type": "application/json", "User-Agent": "VenturePrepLinkedIn/1.0", **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def company_root(url: str) -> str | None:
    m = re.match(r"https?://(?:[\w-]+\.)?linkedin\.com/(company|school|showcase)/([^/?#]+)", url.strip())
    return f"https://www.linkedin.com/{m.group(1)}/{m.group(2)}/" if m else None


def page_list() -> dict[str, str]:
    """url -> display name: pages.txt first, then investors' company pages from the database."""
    pages: dict[str, str] = {}
    if PAGES_FILE.exists():
        for line in PAGES_FILE.read_text().splitlines():
            line = line.split("#", 1)[0].strip()
            if not line:
                continue
            url, _, name = line.partition(" ")
            root = company_root(url)
            if root:
                pages[root] = name.strip() or root.rstrip("/").rsplit("/", 1)[-1]
    key = service_key()
    rows = http_json(f"{SUPABASE_URL}/rest/v1/investors?select=name,linkedin_url&linkedin_url=ilike.*linkedin.com/company/*&limit=1000",
                     headers={"apikey": key, "Authorization": f"Bearer {key}"})
    for r in rows:
        root = company_root(r["linkedin_url"] or "")
        if root:
            pages.setdefault(root, r["name"])
    return pages


async def login() -> None:
    from linkedin_scraper import BrowserManager, wait_for_manual_login
    async with BrowserManager(headless=False) as browser:
        await browser.page.goto("https://www.linkedin.com/login")
        print("Sign in to LinkedIn in the window that opened (up to 5 minutes)…")
        await wait_for_manual_login(browser.page, timeout=300_000)
        await browser.save_session(str(SESSION))
    print(f"Saved your session to {SESSION}. Keep this file private.")


async def scrape(max_pages: int, posts_per_page: int, dry_run: bool, headless: bool) -> None:
    from linkedin_scraper import BrowserManager, CompanyPostsScraper, RateLimitError, AuthenticationError, is_logged_in, login_with_cookie

    pages = page_list()
    state = json.loads(STATE.read_text()) if STATE.exists() else {}
    # Least recently read first, so successive runs cover every page.
    order = sorted(pages, key=lambda u: state.get(u, 0))[:max_pages]
    print(f"{len(pages)} LinkedIn pages known; reading {len(order)} this run.")

    collected: list[dict] = []
    async with BrowserManager(headless=headless) as browser:
        if SESSION.exists():
            await browser.load_session(str(SESSION))
        elif os.environ.get("LINKEDIN_LI_AT"):
            await login_with_cookie(browser.page, os.environ["LINKEDIN_LI_AT"])
        else:
            sys.exit("No LinkedIn session. Run: python run.py login")
        await browser.page.goto("https://www.linkedin.com/feed/")
        if not await is_logged_in(browser.page, wait_timeout=10):
            sys.exit("LinkedIn session expired. Run: python run.py login")

        scraper = CompanyPostsScraper(browser.page)
        for i, url in enumerate(order, 1):
            name = pages[url]
            try:
                posts = await scraper.scrape(url, limit=posts_per_page)
            except RateLimitError:
                print("LinkedIn is rate-limiting this account. Stopping now; try again tomorrow.")
                break
            except AuthenticationError:
                print("LinkedIn asked to sign in again. Run: python run.py login")
                break
            except Exception as e:  # one bad page shouldn't end the run
                print(f"  [{i}/{len(order)}] {name}: skipped ({type(e).__name__})")
                state[url] = time.time()
                continue
            state[url] = time.time()
            keep = [p for p in posts if p.text and p.linkedin_url and CALL.search(p.text) and ABOUT.search(p.text)]
            print(f"  [{i}/{len(order)}] {name}: {len(posts)} posts, {len(keep)} look like calls")
            collected += [{"url": p.linkedin_url, "text": p.text, "posted_date": p.posted_date,
                           "article_url": p.article_url, "page": name} for p in keep]
            await asyncio.sleep(random.uniform(20, 45))  # slow, human pace
        await browser.save_session(str(SESSION))       # keep refreshed cookies

    STATE.write_text(json.dumps(state))
    if not collected:
        print("No calls to apply found this run.")
        return
    key = service_key()
    for start in range(0, len(collected), 40):
        batch = collected[start:start + 40]
        res = http_json(f"{SUPABASE_URL}/functions/v1/opportunities-feeds",
                        data={"posts": batch, "dry_run": dry_run, "list": dry_run},
                        headers={"Authorization": f"Bearer {key}"})
        print(("DRY RUN — nothing saved. " if dry_run else "") + f"Sent {len(batch)} posts.")
        for t in res.get("published", []):
            print(f"  live:   {t}")
        for t in res.get("review", []):
            print(f"  held:   {t}")
        if res.get("known"):
            print(f"  already on the site: {res['known']}")


def main() -> None:
    load_env()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("login", help="Sign in to LinkedIn in a browser window and save the session")
    s = sub.add_parser("scrape", help="Read company pages and send calls to apply")
    s.add_argument("--max-pages", type=int, default=25)
    s.add_argument("--posts", type=int, default=10, help="posts read per page")
    s.add_argument("--dry-run", action="store_true")
    s.add_argument("--show-browser", action="store_true")
    s.add_argument("--list-pages", action="store_true", help="only print the pages that would be read")
    a = ap.parse_args()
    if a.cmd == "login":
        asyncio.run(login())
    elif a.list_pages:
        for url, name in page_list().items():
            print(url, name)
    else:
        asyncio.run(scrape(a.max_pages, a.posts, a.dry_run, headless=not a.show_browser))


if __name__ == "__main__":
    main()
