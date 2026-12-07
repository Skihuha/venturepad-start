-- ── Review fixes: data the site showed but shouldn't ─────────────────────────
-- 1. Events: switch off the 60 old rows with no real date (most link to news
--    articles, not event pages). They stay in the table; admins can re-enable one.
UPDATE public.networking_events
   SET is_active = false
 WHERE is_active AND event_date IS NULL AND starts_at IS NULL;

-- 2. Testimonials: the seeded quotes were not from real users. Hide them all until
--    real founders give permission to quote them (admins can add those).
UPDATE public.testimonials SET is_active = false WHERE is_active;

-- 3. Advisors: hide the two test profiles from the directory (accounts and any
--    request history are kept). The directory skips availability_status = 'hidden'.
UPDATE public.advisor_profiles
   SET availability_status = 'hidden'
 WHERE full_name IN ('dffdfgd', 'sam') AND COALESCE(jobs_completed, 0) = 0;

-- 4. Investor contacts: no more bulk download by any signed-in user. A founder sees
--    an investor's contacts once that profile is open to them (opened with a package,
--    the daily free profile, or delivered by the Investor Agent); admins see all.
DROP POLICY IF EXISTS "Signed-in users read contacts" ON public.investor_contacts;
DROP POLICY IF EXISTS "Read contacts of opened investors" ON public.investor_contacts;
CREATE POLICY "Read contacts of opened investors" ON public.investor_contacts
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.billing_unlocks u
     WHERE u.user_id = (SELECT auth.uid())
       AND u.investor_key = investor_contacts.investor_id::text
       AND u.expires_at > now()
  ));

-- 5. Investor Agent: forget the empty "people" results saved when the website or the
--    AI couldn't be reached, so they are looked up again.
DELETE FROM public.investor_enrichment WHERE people = '[]'::jsonb;
