-- ── Usage and cost per agent (A-E5) ─────────────────────────────────────────
-- Every model call made through supabase/functions/_shared/ai.ts is logged here by
-- the Edge Function that made it (service role only). admin_agent_usage puts the
-- calls, tokens, time and estimated cost per agent next to the uses people were
-- charged for (gee_usage, ai_usage, ai_free_usage), so pricing rests on real cost.

CREATE TABLE IF NOT EXISTS public.ai_calls (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  agent        text NOT NULL CHECK (length(agent) BETWEEN 1 AND 60),
  user_id      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  model        text NOT NULL CHECK (length(model) BETWEEN 1 AND 120),
  ok           boolean NOT NULL,
  http_status  integer,
  tokens_in    integer CHECK (tokens_in IS NULL OR tokens_in >= 0),
  tokens_out   integer CHECK (tokens_out IS NULL OR tokens_out >= 0),
  ms           integer NOT NULL DEFAULT 0 CHECK (ms >= 0),
  cost_usd     numeric(12, 6) CHECK (cost_usd IS NULL OR cost_usd >= 0),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_calls_time_idx ON public.ai_calls (created_at DESC);
CREATE INDEX IF NOT EXISTS ai_calls_agent_time_idx ON public.ai_calls (agent, created_at DESC);
ALTER TABLE public.ai_calls ENABLE ROW LEVEL SECURITY;  -- no policies: service role writes, admins read through the RPC
REVOKE ALL ON public.ai_calls FROM anon, authenticated;
GRANT ALL ON public.ai_calls TO service_role;

-- One view of everything that records AI usage. source says which table a row
-- came from: model_call rows carry tokens, time and cost; the others are the
-- uses people were charged for (a Gee answer, an Investor Match search, a free try).
CREATE OR REPLACE VIEW public.agent_usage WITH (security_invoker = true) AS
  SELECT 'model_call'::text AS source, c.agent, c.user_id, c.model,
         coalesce(c.tokens_in, 0) + coalesce(c.tokens_out, 0) AS tokens,
         c.ms, c.cost_usd, NOT c.ok AS failed, false AS refunded, c.created_at
    FROM public.ai_calls c
  UNION ALL
  SELECT 'gee_usage', 'gee:' || g.operation, g.user_id, g.model,
         coalesce(g.tokens_in_est, 0) + coalesce(g.tokens_out_est, 0), g.latency_ms, NULL::numeric,
         g.status = 'failed', g.status = 'refunded', g.created_at
    FROM public.gee_usage g
  UNION ALL
  SELECT 'ai_usage', a.kind, a.user_id, NULL, NULL, NULL, NULL::numeric, false, false, a.created_at
    FROM public.ai_usage a
  UNION ALL
  SELECT 'ai_free_usage', f.kind, f.user_id, NULL, NULL, NULL, NULL::numeric, false, false, f.created_at
    FROM public.ai_free_usage f;
REVOKE ALL ON public.agent_usage FROM anon, authenticated;
GRANT SELECT ON public.agent_usage TO service_role;

-- Per agent over the period: model calls, failures, tokens, average time, estimated
-- cost (null when no price is set for any of its models), and charged uses.
CREATE OR REPLACE FUNCTION public.admin_agent_usage(_days integer DEFAULT 30)
RETURNS TABLE (agent text, calls bigint, failed bigint, tokens bigint, avg_ms integer,
               cost_usd numeric, priced_calls bigint, uses bigint, refunded bigint, people bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(_days, 30), 365)));
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'admins only'; END IF;
  RETURN QUERY
  WITH calls AS (
    SELECT c.agent, count(*) AS calls, count(*) FILTER (WHERE NOT c.ok) AS failed,
           sum(coalesce(c.tokens_in, 0) + coalesce(c.tokens_out, 0))::bigint AS tokens,
           avg(c.ms) FILTER (WHERE c.ms > 0)::integer AS avg_ms,
           sum(c.cost_usd) AS cost_usd, count(c.cost_usd) AS priced_calls,
           count(DISTINCT c.user_id) AS people
      FROM public.ai_calls c WHERE c.created_at >= since GROUP BY c.agent
  ), uses AS (
    SELECT CASE WHEN u.source = 'gee_usage' THEN 'gee' ELSE u.agent END AS agent,
           count(*) FILTER (WHERE NOT u.failed) AS uses, count(*) FILTER (WHERE u.refunded) AS refunded,
           count(DISTINCT u.user_id) AS people
      FROM public.agent_usage u
     WHERE u.source <> 'model_call' AND u.created_at >= since GROUP BY 1
  )
  SELECT coalesce(c.agent, u.agent), coalesce(c.calls, 0), coalesce(c.failed, 0), coalesce(c.tokens, 0),
         c.avg_ms, c.cost_usd, coalesce(c.priced_calls, 0), coalesce(u.uses, 0), coalesce(u.refunded, 0),
         greatest(coalesce(c.people, 0), coalesce(u.people, 0))
    FROM calls c FULL JOIN uses u ON u.agent = c.agent
   ORDER BY coalesce(c.calls, 0) DESC, coalesce(u.uses, 0) DESC;
END $$;
REVOKE ALL ON FUNCTION public.admin_agent_usage(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_agent_usage(integer) TO authenticated;

-- Calls per day for the chart (last _days days, all agents or one).
CREATE OR REPLACE FUNCTION public.admin_agent_usage_daily(_days integer DEFAULT 30, _agent text DEFAULT NULL)
RETURNS TABLE (day date, calls bigint, tokens bigint, cost_usd numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(_days, 30), 365)));
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'admins only'; END IF;
  RETURN QUERY
  SELECT (c.created_at AT TIME ZONE 'Africa/Nairobi')::date AS day, count(*),
         sum(coalesce(c.tokens_in, 0) + coalesce(c.tokens_out, 0))::bigint, sum(c.cost_usd)
    FROM public.ai_calls c
   WHERE c.created_at >= since AND (_agent IS NULL OR c.agent = _agent)
   GROUP BY 1 ORDER BY 1;
END $$;
REVOKE ALL ON FUNCTION public.admin_agent_usage_daily(integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_agent_usage_daily(integer, text) TO authenticated;

-- Keep a year of call logs.
CREATE OR REPLACE FUNCTION public.prune_ai_calls() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  DELETE FROM public.ai_calls WHERE created_at < now() - interval '12 months';
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.prune_ai_calls() FROM public, anon, authenticated;

DO $$
BEGIN
  PERFORM cron.unschedule('ai-calls-prune') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ai-calls-prune');
  PERFORM cron.schedule('ai-calls-prune', '41 0 * * *', 'SELECT public.prune_ai_calls()');
END $$;
