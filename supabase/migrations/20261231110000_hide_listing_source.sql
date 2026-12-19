-- ── People only see the original source, never the list we read it from ──────
-- Funding calls, deals and portfolio links read from SME Support Centre's lists
-- named that site in what founders and investors see. They now cite the
-- funder's own page or the article's own site. The list stays only where
-- admins manage feeds (news_sources, sme_funding_news, opportunities.source_url
-- and data_source, which the feeds use to know a call again).

-- Funding calls: the deadline note and the admin note.
update public.opportunities
   set deadline_note = regexp_replace(deadline_note, '^SME Support Centre lists the deadline as ', 'Deadline as stated: ')
 where deadline_note like 'SME Support Centre lists the deadline as %';

update public.opportunities
   set verification_note = replace(replace(replace(replace(verification_note,
         'from SME Support Centre''s funding list', 'from the curated funding list'),
         'From SME Support Centre ', 'From the curated funding list '),
         'still listed by SME Support Centre', 'still on the curated funding list'),
         'no longer listed by SME Support Centre', 'no longer on the curated funding list')
 where verification_note ilike '%SME Support Centre%';

-- Deals and portfolio links: the article's own site is the source.
update public.deals
   set source_name = regexp_replace(source_url, '^https?://(www\.)?([^/:?#]+).*$', '\2')
 where source_name ilike '%sme-supportcentre%' and source_url ~ '^https?://';

update public.investor_portfolio
   set source_name = regexp_replace(source_url, '^https?://(www\.)?([^/:?#]+).*$', '\2')
 where source_name ilike '%sme-supportcentre%' and source_url ~ '^https?://';

update public.investor_portfolio
   set evidence = replace(evidence, 'Listed in the SME Support Centre funding news list, which cites ', 'Reported at ')
 where evidence ilike '%SME Support Centre%';

-- Deal Radar's own log.
update public.deal_radar_seen
   set source = regexp_replace(url, '^https?://(www\.)?([^/:?#]+).*$', '\2')
 where source ilike '%sme-supportcentre%' and url ~ '^https?://';

update public.deal_radar_seen
   set detail = replace(detail, 'read from the SME Support Centre entry', 'read from the funding-news list entry')
 where detail ilike '%SME Support Centre%';
