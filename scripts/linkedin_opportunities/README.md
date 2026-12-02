# LinkedIn → Opportunities

Reads recent posts on investors' and accelerators' LinkedIn company pages and adds
the ones that announce a call to apply to the Opportunities page. Posts go through
the same checks as the daily RSS import (`supabase/functions/opportunities-feeds`):
a post is published only if it states a deadline at least 2 days away and links to an
official page that loads. Everything else waits in the admin review queue.

Runs on **your own computer** with **your own LinkedIn login**. It can't run on the
server: LinkedIn blocks data-centre addresses and needs a signed-in browser.

> LinkedIn's User Agreement prohibits automated access. LinkedIn can restrict or ban an
> account that does it. Use an account you're comfortable with, keep runs small, and stop
> if LinkedIn shows a warning or a security check.

## Set up (once)

```bash
cd scripts/linkedin_opportunities
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
playwright install chromium
cp .env.example .env    # then paste the service_role key into .env
python run.py login     # a browser opens: sign in to LinkedIn yourself
```

## Run

```bash
python run.py scrape --dry-run   # shows what would be added; saves nothing
python run.py scrape             # reads 25 pages (~15 minutes) and adds what passes
```

Options: `--max-pages N`, `--posts N` (per page), `--show-browser`, `--list-pages`.
Each run reads the pages that were read longest ago, so a few runs cover them all.
Add pages to `pages.txt`.

Private files (`linkedin_session.json`, `.env`, `state.json`) are git-ignored.
