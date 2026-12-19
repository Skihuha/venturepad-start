-- ── Market data plans: passes, renewal, seats, invoices, exports (plan §7.2, phase 4) ──
-- Plans are ordinary billing_products whose allowances carry "data":1 plus:
--   data_export  CSV rows a calendar month (Nairobi)      data_alerts  saved alerts
--   data_seats   people on the plan, owner included        data_api     1 = API keys
-- Prices are the plan's proposal at KES 130 per USD and start NOT for sale (public =
-- false): an admin sets the price and switches a plan on in billing_products.
-- Without a plan: 2 alerts, no export, no API. What is free to read is unchanged.
-- Renewal: paying again for a data plan adds its time after the current end date.
-- Invoices: every successful payment gets a number (VP-<year>-<000001>); the payer can
-- add the name, address and tax PIN to print on it; the issuer lines come from the
-- 'invoice_issuer' setting.

INSERT INTO public.billing_products (id, name, tagline, price_kes, hours, allowances, sort, public) VALUES
  ('data_pro_month', 'Market Pro (month)', 'Full funding data, CSV exports and alerts for one person', 6370, 720,
     '{"data":1,"data_export":500,"data_alerts":10,"data_seats":1}', 20, false),
  ('data_pro_year', 'Market Pro (year)', 'Twelve months of Market Pro, two months free', 63700, 8760,
     '{"data":1,"data_export":500,"data_alerts":10,"data_seats":1}', 21, false),
  ('data_team_year', 'Market Team (year)', 'Five people, shared alerts, 5,000 rows a month', 195000, 8760,
     '{"data":1,"data_export":5000,"data_alerts":30,"data_seats":5}', 22, false),
  ('data_licence_year', 'Data licence (year)', 'API access and bulk exports for your systems', 650000, 8760,
     '{"data":1,"data_export":100000,"data_alerts":100,"data_seats":5,"data_api":1}', 23, false)
ON CONFLICT (id) DO NOTHING;

-- ── Renewal adds time after the current end ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.billing_passes_renew() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE cur timestamptz;
BEGIN
  IF COALESCE((NEW.allowances->>'data')::int, 0) = 0 THEN RETURN NEW; END IF;
  SELECT max(ends_at) INTO cur FROM public.billing_passes
   WHERE user_id = NEW.user_id AND product_id = NEW.product_id AND ends_at > now();
  IF cur IS NOT NULL AND cur > NEW.starts_at THEN
    NEW.ends_at := cur + (NEW.ends_at - NEW.starts_at);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS billing_passes_renew ON public.billing_passes;
CREATE TRIGGER billing_passes_renew BEFORE INSERT ON public.billing_passes FOR EACH ROW EXECUTE FUNCTION public.billing_passes_renew();

-- ── Seats: the owner adds people by email; the seat counts once they sign in ──
CREATE TABLE IF NOT EXISTS public.data_seats (
  owner_id   uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email      text NOT NULL CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length(email) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, email)
);
ALTER TABLE public.data_seats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.data_seats FROM anon, authenticated;
GRANT ALL ON public.data_seats TO service_role;

-- The best live data pass a person can use: their own, or one whose owner gave them a seat.
CREATE OR REPLACE FUNCTION public.data_plan_pass(_user uuid)
RETURNS TABLE (pass_id uuid, owner_id uuid, product_id text, ends_at timestamptz, allowances jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH me AS (SELECT lower(email) AS email FROM auth.users WHERE id = _user),
  cand AS (
    SELECT p.id, p.user_id, p.product_id, p.ends_at, p.allowances FROM public.billing_passes p
     WHERE p.user_id = _user AND p.ends_at > now() AND p.starts_at <= now() AND COALESCE((p.allowances->>'data')::int, 0) > 0
    UNION ALL
    SELECT p.id, p.user_id, p.product_id, p.ends_at, p.allowances FROM public.billing_passes p
      JOIN public.data_seats s ON s.owner_id = p.user_id JOIN me ON me.email = lower(s.email)
     WHERE p.ends_at > now() AND p.starts_at <= now() AND COALESCE((p.allowances->>'data')::int, 0) > 0
       AND COALESCE((p.allowances->>'data_seats')::int, 1) > 1)
  SELECT id, user_id, product_id, ends_at, allowances FROM cand
   ORDER BY COALESCE((allowances->>'data_api')::int, 0) DESC, COALESCE((allowances->>'data_export')::int, 0) DESC, ends_at DESC LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.data_plan_pass(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.data_plan_pass(uuid) TO service_role;

-- ── Alerts: a new round in a sector or country, a fund you watch, a company ──
-- Sent once a day by the market-alerts function (one email listing the new rounds).
CREATE TABLE IF NOT EXISTS public.data_alerts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('sector', 'country', 'investor', 'company')),
  value        text NOT NULL CHECK (length(value) BETWEEN 1 AND 100),
  label        text NOT NULL CHECK (length(label) BETWEEN 1 AND 200),
  lead_only    boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_sent_at timestamptz,
  UNIQUE (user_id, kind, value)
);
ALTER TABLE public.data_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.data_alerts FROM anon, authenticated;
GRANT SELECT, DELETE ON public.data_alerts TO authenticated;
GRANT ALL ON public.data_alerts TO service_role;
DROP POLICY IF EXISTS "Own alerts" ON public.data_alerts;
CREATE POLICY "Own alerts" ON public.data_alerts FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Delete own alerts" ON public.data_alerts;
CREATE POLICY "Delete own alerts" ON public.data_alerts FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.data_exports (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  owner_id   uuid REFERENCES auth.users(id) ON DELETE SET NULL,   -- whose plan paid for it
  rows       int NOT NULL,
  filters    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS data_exports_owner_idx ON public.data_exports (owner_id, created_at);
ALTER TABLE public.data_exports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.data_exports FROM anon, authenticated;
GRANT SELECT ON public.data_exports TO authenticated;
GRANT ALL ON public.data_exports TO service_role;
DROP POLICY IF EXISTS "Own exports" ON public.data_exports;
CREATE POLICY "Own exports" ON public.data_exports FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.nairobi_month_start() RETURNS timestamptz LANGUAGE sql STABLE AS $$
  SELECT (date_trunc('month', now() AT TIME ZONE 'Africa/Nairobi')) AT TIME ZONE 'Africa/Nairobi';
$$;

-- What the signed-in person's plan allows, and what is used this month.
CREATE OR REPLACE FUNCTION public.data_plan()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); p record; used int;
BEGIN
  IF uid IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO p FROM public.data_plan_pass(uid);
  IF p.pass_id IS NULL THEN
    RETURN jsonb_build_object('plan', NULL, 'export_limit', 0, 'export_used', 0, 'alerts_limit', 2, 'seats', 0, 'api', false,
      'alerts_used', (SELECT count(*) FROM public.data_alerts WHERE user_id = uid));
  END IF;
  SELECT COALESCE(sum(rows), 0) INTO used FROM public.data_exports WHERE owner_id = p.owner_id AND created_at >= public.nairobi_month_start();
  RETURN jsonb_build_object(
    'plan', (SELECT name FROM public.billing_products WHERE id = p.product_id), 'product_id', p.product_id, 'ends_at', p.ends_at,
    'is_owner', p.owner_id = uid, 'export_limit', COALESCE((p.allowances->>'data_export')::int, 0), 'export_used', used,
    'alerts_limit', COALESCE((p.allowances->>'data_alerts')::int, 2), 'alerts_used', (SELECT count(*) FROM public.data_alerts WHERE user_id = uid),
    'seats', COALESCE((p.allowances->>'data_seats')::int, 1), 'api', COALESCE((p.allowances->>'data_api')::int, 0) > 0,
    'seat_emails', CASE WHEN p.owner_id = uid THEN (SELECT coalesce(jsonb_agg(email ORDER BY created_at), '[]'::jsonb) FROM public.data_seats WHERE owner_id = uid) END);
END $$;

CREATE OR REPLACE FUNCTION public.data_seat_set(_email text, _add boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); p record; e text := lower(trim(_email));
BEGIN
  SELECT * INTO p FROM public.data_plan_pass(uid);
  IF p.pass_id IS NULL OR p.owner_id <> uid THEN RAISE EXCEPTION 'Only the person who bought the plan can change its seats' USING ERRCODE = '42501'; END IF;
  IF NOT _add THEN DELETE FROM public.data_seats WHERE owner_id = uid AND email = e; RETURN; END IF;
  IF e = (SELECT lower(email) FROM auth.users WHERE id = uid) THEN RAISE EXCEPTION 'You already have a seat'; END IF;
  IF (SELECT count(*) FROM public.data_seats WHERE owner_id = uid) + 1 >= COALESCE((p.allowances->>'data_seats')::int, 1) THEN
    RAISE EXCEPTION 'All seats on this plan are taken';
  END IF;
  INSERT INTO public.data_seats (owner_id, email) VALUES (uid, e) ON CONFLICT DO NOTHING;
END $$;


-- Add an alert within the plan's number (2 without a plan). The label is looked up, not taken from the browser.
CREATE OR REPLACE FUNCTION public.data_alert_add(_kind text, _value text, _lead_only boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); p record; lim int; lbl text; v text := trim(_value); aid uuid;
BEGIN
  IF uid IS NULL OR NOT (public.can_view_graph() OR public.has_role(uid, 'admin')) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.data_plan_pass(uid);
  lim := CASE WHEN p.pass_id IS NULL THEN 2 ELSE COALESCE((p.allowances->>'data_alerts')::int, 2) END;
  IF (SELECT count(*) FROM public.data_alerts WHERE user_id = uid) >= lim THEN
    RAISE EXCEPTION 'You have % alerts, the most your plan allows', lim USING ERRCODE = 'P0001';
  END IF;
  lbl := CASE _kind
    WHEN 'investor' THEN (SELECT name FROM public.investors WHERE id::text = v OR slug = v LIMIT 1)
    WHEN 'company' THEN (SELECT name FROM public.companies WHERE id::text = v OR slug = v LIMIT 1)
    WHEN 'country' THEN (SELECT name FROM public.ref_countries WHERE iso2 = upper(v))
    WHEN 'sector' THEN CASE WHEN length(v) BETWEEN 2 AND 60 THEN v END END;
  IF lbl IS NULL THEN RAISE EXCEPTION 'Nothing found to follow'; END IF;
  IF _kind = 'investor' THEN v := (SELECT id::text FROM public.investors WHERE id::text = v OR slug = v LIMIT 1);
  ELSIF _kind = 'company' THEN v := (SELECT id::text FROM public.companies WHERE id::text = v OR slug = v LIMIT 1);
  ELSIF _kind = 'country' THEN v := upper(v); END IF;
  INSERT INTO public.data_alerts (user_id, kind, value, label, lead_only) VALUES (uid, _kind, v, lbl, coalesce(_lead_only, false))
  ON CONFLICT (user_id, kind, value) DO UPDATE SET lead_only = excluded.lead_only RETURNING id INTO aid;
  RETURN aid;
END $$;

-- For the daily sender: each person's alerts with the rounds published since the alert
-- last ran (at most the last 3 days), and the alerts marked sent.
CREATE OR REPLACE FUNCTION public.data_alerts_due()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE out jsonb;
BEGIN
  WITH a AS (SELECT * FROM public.data_alerts),
  hits AS (
    SELECT a.user_id, a.id AS alert_id, a.label, a.kind, d.id AS deal_id, c.name AS company, c.slug AS company_slug,
           public.deal_stage_norm(d.stage) AS stage, d.amount_usd, d.date_announced, d.source_url,
           (SELECT string_agg(i.name, ', ') FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE di.deal_id = d.id AND di.role = 'lead') AS leads
      FROM a JOIN public.deals d ON d.status = 'published' AND d.created_at > greatest(coalesce(a.last_sent_at, a.created_at), now() - interval '3 days')
      JOIN public.companies c ON c.id = d.company_id
     WHERE (a.kind = 'sector' AND EXISTS (SELECT 1 FROM unnest(coalesce(c.sectors, '{}')) x WHERE lower(x) = lower(a.value)))
        OR (a.kind = 'country' AND (c.hq_country = a.value OR a.value = ANY (coalesce(c.countries, '{}'))))
        OR (a.kind = 'company' AND c.id::text = a.value)
        OR (a.kind = 'investor' AND EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = d.id AND di.investor_id::text = a.value
              AND (NOT a.lead_only OR di.role = 'lead'))))
  SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'items', items)), '[]'::jsonb) INTO out
    FROM (SELECT user_id, jsonb_agg(jsonb_build_object('alert', label, 'kind', kind, 'company', company, 'company_slug', company_slug, 'stage', stage,
            'amount_usd', amount_usd, 'date', date_announced, 'leads', leads, 'source_url', source_url) ORDER BY date_announced DESC NULLS LAST) AS items
            FROM (SELECT DISTINCT ON (user_id, deal_id) * FROM hits ORDER BY user_id, deal_id, alert_id) h GROUP BY user_id) u;
  UPDATE public.data_alerts SET last_sent_at = now();
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.data_alerts_due() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.data_alerts_due() TO service_role;

-- ── Exports ──────────────────────────────────────────────────────────────────
-- Published rounds matching the filters, newest first, up to what is left this month.
-- Every row carries its sources. Counted against the plan owner's monthly rows.
CREATE OR REPLACE FUNCTION public.data_export_deals(_since date DEFAULT NULL, _until date DEFAULT NULL, _country text DEFAULT NULL,
  _sector text DEFAULT NULL, _stage text DEFAULT NULL, _investor uuid DEFAULT NULL, _lead_only boolean DEFAULT false, _max int DEFAULT 500)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); p record; used int; lim int; take int; out jsonb; n int;
BEGIN
  SELECT * INTO p FROM public.data_plan_pass(uid);
  IF p.pass_id IS NULL OR COALESCE((p.allowances->>'data_export')::int, 0) = 0 THEN
    RAISE EXCEPTION 'CSV export comes with a Market plan' USING ERRCODE = '42501';
  END IF;
  lim := (p.allowances->>'data_export')::int;
  SELECT COALESCE(sum(rows), 0) INTO used FROM public.data_exports WHERE owner_id = p.owner_id AND created_at >= public.nairobi_month_start();
  take := least(greatest(lim - used, 0), greatest(COALESCE(_max, 500), 1), 5000);
  IF take = 0 THEN RAISE EXCEPTION 'This month''s % export rows are used; more on the 1st', lim USING ERRCODE = 'P0001'; END IF;
  WITH d AS (
    SELECT d.* FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published'
       AND (_since IS NULL OR d.date_announced >= _since) AND (_until IS NULL OR d.date_announced <= _until)
       AND (_country IS NULL OR c.hq_country = upper(_country) OR upper(_country) = ANY (coalesce(c.countries, '{}')))
       AND (_sector IS NULL OR EXISTS (SELECT 1 FROM unnest(coalesce(c.sectors, '{}')) x WHERE lower(x) = lower(_sector)))
       AND (_stage IS NULL OR public.deal_stage_norm(d.stage) = public.deal_stage_norm(_stage))
       AND (_investor IS NULL OR EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = d.id AND di.investor_id = _investor
             AND (NOT _lead_only OR di.role = 'lead')))
       AND (NOT _lead_only OR _investor IS NOT NULL OR EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = d.id AND di.role = 'lead'))
     ORDER BY d.date_announced DESC NULLS LAST LIMIT take)
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'date', d.date_announced, 'company', c.name, 'country', c.hq_country, 'sectors', array_to_string(coalesce(c.sectors, '{}'), '; '),
      'stage', public.deal_stage_norm(d.stage), 'instrument', d.instrument, 'amount_usd', d.amount_usd,
      'amount_original', d.amount_original, 'currency', d.currency,
      'leads', (SELECT string_agg(i.name, '; ' ORDER BY i.name) FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE di.deal_id = d.id AND di.role = 'lead'),
      'investors', (SELECT string_agg(i.name, '; ' ORDER BY i.name) FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE di.deal_id = d.id AND di.role <> 'lead'),
      'sources', coalesce((SELECT string_agg(s.url, ' ' ORDER BY s.url) FROM public.deal_sources s WHERE s.deal_id = d.id), d.source_url)
    ) ORDER BY d.date_announced DESC NULLS LAST), '[]'::jsonb), count(*) INTO out, n
    FROM d JOIN public.companies c ON c.id = d.company_id;
  INSERT INTO public.data_exports (user_id, owner_id, rows, filters)
  VALUES (uid, p.owner_id, n, jsonb_strip_nulls(jsonb_build_object('since', _since, 'until', _until, 'country', _country, 'sector', _sector,
    'stage', _stage, 'investor', _investor, 'lead_only', _lead_only)));
  RETURN jsonb_build_object('rows', out, 'count', n, 'left', lim - used - n);
END $$;

-- ── Invoices ─────────────────────────────────────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS public.billing_invoice_seq;
ALTER TABLE public.billing_payments ADD COLUMN IF NOT EXISTS invoice_no text UNIQUE;
CREATE OR REPLACE FUNCTION public.billing_payments_invoice_no() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'success' AND NEW.invoice_no IS NULL THEN
    NEW.invoice_no := 'VP-' || to_char(coalesce(NEW.paid_at, now()) AT TIME ZONE 'Africa/Nairobi', 'YYYY') || '-' || lpad(nextval('public.billing_invoice_seq')::text, 6, '0');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS billing_payments_invoice_no ON public.billing_payments;
CREATE TRIGGER billing_payments_invoice_no BEFORE INSERT OR UPDATE OF status ON public.billing_payments
  FOR EACH ROW EXECUTE FUNCTION public.billing_payments_invoice_no();
-- Numbers for payments already made, in the order they were paid.
UPDATE public.billing_payments SET invoice_no = 'VP-' || to_char(coalesce(paid_at, created_at) AT TIME ZONE 'Africa/Nairobi', 'YYYY') || '-' || lpad(nextval('public.billing_invoice_seq')::text, 6, '0')
 WHERE id IN (SELECT id FROM public.billing_payments WHERE status = 'success' AND invoice_no IS NULL ORDER BY coalesce(paid_at, created_at));

CREATE TABLE IF NOT EXISTS public.billing_invoice_details (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  org_name   text CHECK (org_name IS NULL OR length(org_name) <= 200),
  address    text CHECK (address IS NULL OR length(address) <= 500),
  tax_pin    text CHECK (tax_pin IS NULL OR length(tax_pin) <= 40),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.billing_invoice_details ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_invoice_details FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.billing_invoice_details TO authenticated;
GRANT ALL ON public.billing_invoice_details TO service_role;
DROP POLICY IF EXISTS "Own invoice details" ON public.billing_invoice_details;
CREATE POLICY "Own invoice details" ON public.billing_invoice_details FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- One invoice: the payment (own, or any for admins), what was bought, the buyer's details
-- and the issuer lines.
CREATE OR REPLACE FUNCTION public.billing_invoice(_payment uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.billing_payments;
BEGIN
  SELECT * INTO p FROM public.billing_payments WHERE id = _payment;
  IF p.id IS NULL OR NOT (p.user_id = auth.uid() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Not found' USING ERRCODE = '42501'; END IF;
  IF p.status <> 'success' THEN RAISE EXCEPTION 'Only paid payments have an invoice'; END IF;
  RETURN jsonb_build_object(
    'invoice_no', p.invoice_no, 'paid_at', coalesce(p.paid_at, p.created_at), 'amount_kes', p.amount_kes, 'method', coalesce(p.channel, p.method),
    'reference', p.reference, 'item', coalesce((SELECT name FROM public.billing_products WHERE id = p.product_id), CASE p.kind WHEN 'advisor' THEN 'Advisor job' ELSE 'Package' END),
    'period', (SELECT jsonb_build_object('from', starts_at, 'to', ends_at) FROM public.billing_passes WHERE payment_id = p.id),
    'buyer', (SELECT jsonb_build_object('org_name', org_name, 'address', address, 'tax_pin', tax_pin) FROM public.billing_invoice_details WHERE user_id = p.user_id),
    'buyer_email', (SELECT email FROM auth.users WHERE id = p.user_id),
    'issuer', (SELECT value FROM public.app_settings WHERE key = 'invoice_issuer'));
END $$;

-- invoice_issuer: {"name": "...", "lines": ["address", "PIN ..."]}, set by admins.
CREATE OR REPLACE FUNCTION public.admin_set_setting(_key text, _value jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF _key = 'admin_mfa_required' THEN
    IF jsonb_typeof(_value) <> 'boolean' THEN RAISE EXCEPTION 'On or off' USING ERRCODE = '22023'; END IF;
    IF _value = 'true'::jsonb AND public.current_aal() <> 'aal2' THEN
      RAISE EXCEPTION 'Set up two-step sign-in and sign in with your code first, so you are not locked out' USING ERRCODE = '42501';
    END IF;
  ELSIF _key = 'kes_per_usd' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text::numeric NOT BETWEEN 50 AND 500 THEN
      RAISE EXCEPTION 'Exchange rate must be between 50 and 500 KES per USD' USING ERRCODE = '22023';
    END IF;
  ELSIF _key = 'gee_free_uses' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text !~ '^\d+$' OR (_value)::text::int NOT BETWEEN 0 AND 100 THEN
      RAISE EXCEPTION 'Free Gee uses must be a whole number from 0 to 100' USING ERRCODE = '22023';
    END IF;
  ELSIF _key = 'invoice_issuer' THEN
    IF jsonb_typeof(_value) <> 'object' OR jsonb_typeof(_value->'name') <> 'string' OR length(_value->>'name') NOT BETWEEN 2 AND 200
       OR (_value ? 'lines' AND (jsonb_typeof(_value->'lines') <> 'array' OR jsonb_array_length(_value->'lines') > 6)) THEN
      RAISE EXCEPTION 'Issuer needs a name and up to 6 lines' USING ERRCODE = '22023';
    END IF;
  ELSE
    RAISE EXCEPTION 'Unknown setting %', _key USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.app_settings (key, value, updated_at, updated_by) VALUES (_key, _value, now(), auth.uid())
  ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now(), updated_by = auth.uid();
  RETURN _value;
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_set_setting(text, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_setting(text, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.data_plan(), public.data_seat_set(text, boolean), public.data_alert_add(text, text, boolean),
  public.data_export_deals(date, date, text, text, text, uuid, boolean, int), public.billing_invoice(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.data_plan(), public.data_seat_set(text, boolean), public.data_alert_add(text, text, boolean),
  public.data_export_deals(date, date, text, text, text, uuid, boolean, int), public.billing_invoice(uuid) TO authenticated;

-- ── Alert emails: their own switch (on: people set alerts up themselves) and a daily run ──
ALTER TABLE public.email_prefs ADD COLUMN IF NOT EXISTS market_alerts boolean NOT NULL DEFAULT true;
GRANT UPDATE (market_alerts) ON public.email_prefs TO authenticated;
GRANT INSERT (market_alerts) ON public.email_prefs TO authenticated;

-- Daily at 05:23 UTC (08:23 in Nairobi).
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret')
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'project_url') THEN
    RAISE NOTICE 'market-alerts schedule skipped: pg_cron/pg_net/vault secrets not available';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'market-alerts-daily') THEN PERFORM cron.unschedule('market-alerts-daily'); END IF;
  PERFORM cron.schedule('market-alerts-daily', '23 5 * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/market-alerts',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{}'::jsonb, timeout_milliseconds := 120000);
  $job$);
END
$outer$;

-- ── Admin › Price list: change a package's price, or put it on sale / take it off ──
CREATE OR REPLACE FUNCTION public.admin_set_product(_id text, _price_kes integer, _public boolean, _active boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF _id = 'welcome' AND _public THEN RAISE EXCEPTION 'The welcome gift is not for sale'; END IF;
  IF _price_kes IS NULL OR _price_kes < 1 OR _price_kes > 5000000 THEN RAISE EXCEPTION 'Price must be between KES 1 and 5,000,000'; END IF;
  UPDATE public.billing_products SET price_kes = _price_kes, public = _public, active = _active, updated_at = now() WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'No package %', _id; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.admin_products()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'price_kes', price_kes, 'hours', hours, 'allowances', allowances,
    'public', public, 'active', active) ORDER BY sort), '[]'::jsonb) FROM public.billing_products WHERE id <> 'welcome');
END $$;
REVOKE ALL ON FUNCTION public.admin_set_product(text, integer, boolean, boolean), public.admin_products() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_product(text, integer, boolean, boolean), public.admin_products() TO authenticated;
-- Price changes are logged with every other admin change.
DROP TRIGGER IF EXISTS audit_change ON public.billing_products;
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON public.billing_products FOR EACH ROW EXECUTE FUNCTION public.audit_change();
