-- ─────────────────────────────────────────────────────────────────────────────
-- Shared review links: a founder sends their Deck Doctor review to someone (an
-- advisor, a co-founder, an investor). The link opens a short public preview; the full
-- review downloads as a PDF once the reader has signed up to VenturePrep.
--
--   report_links            one link: owner, review, expiry, switched off, view and
--                           download counts. Only the report-link / email-report Edge
--                           Functions write; the founder reads their own links.
--   report_link_downloads   who downloaded (one row per reader). Server only: the
--                           founder sees a count, never the readers' accounts.
-- Safe to run twice.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.report_links (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token           text NOT NULL UNIQUE CHECK (token ~ '^[A-Za-z0-9_-]{20,64}$'),
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind            text NOT NULL DEFAULT 'deck' CHECK (kind IN ('deck')),
  report_id       uuid NOT NULL REFERENCES public.deck_reviews(id) ON DELETE CASCADE,
  sent_to         text,                           -- the address it was emailed to, if any
  views           integer NOT NULL DEFAULT 0,
  downloads       integer NOT NULL DEFAULT 0,
  last_opened_at  timestamptz,
  expires_at      timestamptz NOT NULL DEFAULT now() + interval '30 days',
  revoked_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS report_links_report_idx ON public.report_links (report_id, created_at DESC);
CREATE INDEX IF NOT EXISTS report_links_user_idx ON public.report_links (user_id, created_at DESC);
ALTER TABLE public.report_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Read own report links" ON public.report_links;
CREATE POLICY "Read own report links" ON public.report_links FOR SELECT TO authenticated USING (user_id = auth.uid());
REVOKE ALL ON public.report_links FROM anon, authenticated;
GRANT SELECT ON public.report_links TO authenticated;
GRANT ALL ON public.report_links TO service_role;

CREATE TABLE IF NOT EXISTS public.report_link_downloads (
  link_id     uuid NOT NULL REFERENCES public.report_links(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (link_id, user_id)
);
ALTER TABLE public.report_link_downloads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.report_link_downloads FROM anon, authenticated;
GRANT ALL ON public.report_link_downloads TO service_role;

-- A reader's first download counts once; returns true when it was new.
CREATE OR REPLACE FUNCTION public.report_link_downloaded(_link uuid, _user uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE fresh boolean;
BEGIN
  INSERT INTO public.report_link_downloads (link_id, user_id) VALUES (_link, _user) ON CONFLICT DO NOTHING;
  fresh := FOUND;
  IF fresh THEN UPDATE public.report_links SET downloads = downloads + 1 WHERE id = _link; END IF;
  RETURN fresh;
END $$;
REVOKE ALL ON FUNCTION public.report_link_downloaded(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.report_link_downloaded(uuid, uuid) TO service_role;
