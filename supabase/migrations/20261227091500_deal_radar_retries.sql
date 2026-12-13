-- ── Deal radar: an article we couldn't read is tried again ──────────────────
-- Some news sites are slow or drop requests now and then (weetracker.com: 15–40 s pages and
-- Cloudflare 52x errors). "unreadable" used to be final; now the radar keeps how many times it
-- tried, when, and why it failed, and tries again (up to 3 times, 6 hours apart: retryDue()
-- in _shared/investor-edge.ts). Rows already marked unreadable count as one try made when
-- they were first seen, so they come back on the next run that's due.
ALTER TABLE public.deal_radar_seen
  ADD COLUMN IF NOT EXISTS tries    int NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS tried_at timestamptz,
  ADD COLUMN IF NOT EXISTS detail   text;

UPDATE public.deal_radar_seen SET tried_at = seen_at WHERE tried_at IS NULL;
ALTER TABLE public.deal_radar_seen ALTER COLUMN tried_at SET DEFAULT now();

ALTER TABLE public.deal_radar_seen DROP CONSTRAINT IF EXISTS deal_radar_seen_tries_check;
ALTER TABLE public.deal_radar_seen ADD CONSTRAINT deal_radar_seen_tries_check CHECK (tries BETWEEN 1 AND 20);

CREATE INDEX IF NOT EXISTS deal_radar_seen_retry_idx ON public.deal_radar_seen (tried_at) WHERE outcome = 'unreadable';
