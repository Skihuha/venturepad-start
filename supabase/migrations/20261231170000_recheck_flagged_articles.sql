-- ── Re-check articles held by the old prompt-injection rules ────────────────
-- The rules in _shared/untrusted.ts caught ordinary news wording ("will act as a lead
-- investor", "sources say the funding…", "AI hacking, say experts") and Deal Radar
-- held those articles for good. The rules now catch only orders addressed to an AI;
-- clearing the holds lets the next runs read the articles again (a real attack is
-- held again).
DELETE FROM public.deal_radar_seen WHERE outcome = 'flagged';
