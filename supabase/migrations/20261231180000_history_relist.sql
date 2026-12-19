-- ── List every news archive again, page by page to the end ────────────────────
-- Sites that send fewer than 100 posts a page and no page count (techcabal.com) were
-- taken as one page per year, so most of each year was never listed. deal-radar now
-- pages on until a page is empty; start every site over. Articles already found are
-- kept (duplicates are ignored) and articles already read are not read again.
UPDATE public.history_sites
   SET cursor = NULL, method = NULL, finished_at = NULL, last_error = NULL, listed_pages = 0
 WHERE active;
