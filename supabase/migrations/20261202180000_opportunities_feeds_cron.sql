-- Daily: pull current startup opportunities from public opportunity-site RSS feeds
-- (opportunities-feeds Edge Function), before the 04:17 verifier runs.
SELECT cron.schedule('opportunities-feeds-daily', '53 3 * * *', $job$
      SELECT net.http_post(
        url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/opportunities-feeds',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-region', 'eu-west-1',
          'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 150000
      );
$job$);
