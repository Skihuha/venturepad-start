-- Data room welcome screen and folders.
--  ask_email: show an optional email box on the welcome screen (investors can skip it).
--             require_email / verify_email still make it compulsory.
--  folder:    which folder an investor opened (event 'folder_open'), so founders see
--             what each investor looked at and what they skipped.
-- For room links, visible_sections now also limits which folders that link shows.
ALTER TABLE public.dataroom_shares ADD COLUMN IF NOT EXISTS ask_email boolean NOT NULL DEFAULT true;
ALTER TABLE public.dataroom_views ADD COLUMN IF NOT EXISTS folder text;
ALTER TABLE public.dataroom_views DROP CONSTRAINT IF EXISTS dataroom_views_folder_len;
ALTER TABLE public.dataroom_views ADD CONSTRAINT dataroom_views_folder_len CHECK (folder IS NULL OR length(folder) <= 120);
CREATE INDEX IF NOT EXISTS dataroom_views_share_event_idx ON public.dataroom_views (share_id, event);
