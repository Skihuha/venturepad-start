-- Nightly: one scripted AI founder plays a full meeting through the Investor
-- Simulator engine (sim-eval Edge Function); results land in sim_eval_runs.
-- The founder profile rotates by day, covering strong / vague / overconfident /
-- first-timer / rambling founders over the week.
SELECT cron.schedule('sim-eval-nightly', '41 1 * * *', $job$
      SELECT net.http_post(
        url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/sim-eval',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
        ),
        body := jsonb_build_object('profile', (ARRAY['strong','vague','overconfident','first_timer','rambler'])[1 + extract(doy FROM now())::int % 5]),
        timeout_milliseconds := 150000
      );
$job$);
