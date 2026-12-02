-- Keep the Python API (Render free plan) awake. Free services sleep after
-- 15 idle minutes and the next request then waits 30–60 s (the simulator's
-- persona list, Deck Doctor uploads and dashboard sections timed out).
-- A /health ping every 10 minutes keeps it warm; Render's 750 free hours a
-- month cover one always-on service. Approved by the product owner 2026-12-02.
-- To stop it:  SELECT cron.unschedule('render-keepalive');
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'render-keepalive') THEN
    PERFORM cron.unschedule('render-keepalive');
  END IF;
  PERFORM cron.schedule('render-keepalive', '*/10 * * * *',
    $job$ SELECT net.http_get(url := 'https://ventureprep-v.onrender.com/health', timeout_milliseconds := 60000); $job$);
END $$;
