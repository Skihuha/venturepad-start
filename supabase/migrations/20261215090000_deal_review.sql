-- Review of the 52 deals waiting in the admin queue (2026-12-07).
-- Each was checked against published news reports. Verified deals are
-- published with their facts corrected to match the source; duplicates,
-- items that are not startup raises, and items no source confirms are
-- rejected with a reason (an admin can reopen any of them).

-- ── Publish, with corrected facts ───────────────────────────────────────
WITH fix(id, round_label, stage, instrument, amount_usd, amount_display, date_announced, date_precision, source_url, source_name, investors, evidence) AS (VALUES
  ('2459f547-e6ab-4fbe-bf7c-746dc29b2270'::uuid, 'Seed', 'Seed', 'Undisclosed', 1000000::numeric, '$1M', '2022-03-29'::date, 'day',
   'https://nairametrics.com/2022/03/29/kenya-based-churpy-set-to-expand-to-nigeria-other-countries-as-it-raises-1-million/', 'Nairametrics', '["Unicorn Growth Capital"]'::jsonb,
   '$1M seed led by Unicorn Growth Capital.'),
  ('015421a7-e77b-4959-a208-4cef17a6fd06', 'Pre-Seed', 'Pre-Seed', 'Undisclosed', 3000000, '$3M', '2022-03-31', 'day',
   'https://techcrunch.com/2022/03/31/social-commerce-platform-tushop-set-for-kenya-growth-after-raising-3-million-pre-seed-funding/', 'TechCrunch', '["4DX Ventures"]',
   '$3M pre-seed led by 4DX Ventures.'),
  ('a2b520ab-1d1f-4af4-9acc-8726b84a8636', 'Pre-Seed', 'Pre-Seed', 'Undisclosed', 2000000, '$2M', '2023-05-17', 'day',
   'https://techcrunch.com/2023/05/17/pale-blue-dot-backs-amini-an-african-climate-tech-startup-solving-environmental-data-scarcity/', 'TechCrunch', '["Pale Blue Dot"]',
   '$2M pre-seed led by Pale Blue Dot.'),
  ('9450a11f-8025-4a84-a682-ecccaf145ade', 'Seed', 'Seed', 'Undisclosed', 1800000, '$1.8M', '2021-05-04', 'day',
   'https://techcrunch.com/2021/05/04/kenyas-lami-raises-1-8m-to-scale-api-insurance-platform-across-africa/', 'TechCrunch', '["Accion Venture Lab"]',
   '$1.8M seed led by Accion Venture Lab (was listed as pre-seed).'),
  ('c2a52d9f-40f5-4bf2-b64c-ed9ecc8a2863', 'Pre-Seed', 'Pre-Seed', 'Undisclosed', 1300000, '$1.3M', '2023-02-13', 'day',
   'https://techcrunch.com/2023/02/13/buupass-raises-1-3m-to-scale-mobility-sector-digitization-in-africa/', 'TechCrunch', '[]',
   '$1.3M pre-seed.'),
  ('c4208652-ffcd-4a02-a7e1-6f0d8a239107', 'Seed', 'Seed', 'Undisclosed', 1000000, '$1M', '2022-04-29', 'day',
   'https://disrupt-africa.com/2022/04/29/senegalese-b2b-marketplace-kwely-raises-1m-seed-round/', 'Disrupt Africa', '[]',
   '$1M seed; Kwely is Senegalese (was listed as Kenyan pre-seed).'),
  ('098b087f-7ff4-4627-9b21-a8597bd8de4c', 'Pre-Seed', 'Pre-Seed', 'Undisclosed', 500000, '$500K', '2021-12-01', 'day',
   'https://techcabal.com/2021/12/01/octamile-secures-500k-pre-seed/', 'TechCabal', '["EchoVC"]',
   '$500K pre-seed led by EchoVC; Octamile is Nigerian (was listed as Kenyan).'),
  ('f3ea71de-ca08-4228-8009-0e136d232201', 'Pre-Series A', 'Pre-Series A', 'Undisclosed', 2700000, '$2.7M', '2023-02-21', 'day',
   'https://techcrunch.com/2023/02/21/yc-backed-hr-payroll-provider-workpay-raises-2-7m-to-scale-in-africa/', 'TechCrunch', '[]',
   '$2.7M pre-Series A.'),
  ('0a4aeb99-818d-47b1-9fd4-1198bd9bc85a', 'Pre-Series A', 'Pre-Series A', 'Undisclosed', 11000000, '$11M', '2022-08-30', 'day',
   'https://techcrunch.com/2022/08/30/kenyan-fintech-pezesha-raises-11m-backed-by-womens-world-banking-cardano-parent-iog/', 'TechCrunch', '["WWB Capital Partners II"]',
   '$11M pre-Series A ($6M equity + $5M debt) led by WWB Capital Partners II (was listed as seed).'),
  ('8e294310-9a94-4fc6-bd12-22aa9986c141', 'Pre-Seed', 'Pre-Seed', 'Undisclosed', 2100000, '$2.1M', '2022-12-01', 'day',
   'https://techcrunch.com/2022/12/01/smartphone-re-commerce-startup-badili-raises-2-1m-pre-seed-funding/', 'TechCrunch', '["IPV"]',
   '$2.1M pre-seed led by IPV.'),
  ('aea186b9-25f6-4a74-9b30-98334a78e14e', 'Seed', 'Seed', 'Undisclosed', 3340000, '$3.34M', '2023-06-22', 'day',
   'https://techcrunch.com/2023/06/22/kubik/', 'TechCrunch', '[]',
   '$3.34M seed; Kubik is based in Ethiopia and Kenya.'),
  ('abbaba00-69b0-4de7-b8c4-7010ef8b0185', 'Series B', 'Series B', 'Priced Equity', 40000000, '$40M', '2022-03-21', 'day',
   'https://techcrunch.com/2022/03/21/kenya-based-agritech-apollo-raises-40-million-in-softbank-led-round-joined-by-chan-zuckerberg-initiative-cdc/', 'TechCrunch', '["SoftBank Vision Fund 2"]',
   '$40M Series B led by SoftBank Vision Fund 2.'),
  ('b21a93e4-1ad4-44c6-945f-4a9eaa868e5e', 'Series A', 'Series A', 'Priced Equity', 14000000, '$14M', '2020-12-01', 'month',
   'https://disrupt-africa.com/2020/12/kenyan-energy-startup-sunculture-raises-14m-series-a-round/', 'Disrupt Africa', '["Energy Access Ventures"]',
   '$14M Series A led by Energy Access Ventures.'),
  ('e5673672-a554-4b69-bf23-b4d1bf92c6ff', 'Pre-Series A', 'Pre-Series A', 'Undisclosed', 4100000, '$4.1M', '2023-07-26', 'day',
   'https://techcrunch.com/2023/07/26/kenyas-farmworks-raises-4m-pre-series-a-funding/', 'TechCrunch', '[]',
   '$4.1M pre-Series A (was listed as a $150K Mercy Corps grant, which no source confirms).'),
  ('83af9543-429d-4cd2-b81d-50e53a2f58ed', 'Seed', 'Seed', 'Undisclosed', 1500000, '$1.5M', '2025-09-19', 'day',
   'https://www.dabafinance.com/en/news/mazaohub-ai-agritech-funding', 'Daba Finance', '["Catalyst Fund","Nordic Impact Fund","Mercy Corps Ventures"]',
   '$1.5M equity led by Catalyst Fund, plus $500K non-dilutive from the Livelihood Impact Fund. MazaoHub is Tanzanian (was listed as a $100K grant).'),
  ('9742a7b0-8835-4e68-9555-298c7391af19', 'Pre-Seed', 'Pre-Seed', 'Undisclosed', 1000000, '$1M', '2026-09-18', 'day',
   'https://techcabal.com/2026/09/18/terra-industries-leads-1m-round-in-aeon/', 'TechCabal', '["Terra Industries","Resilience17"]',
   '$1M pre-seed led by Terra Industries.'),
  ('2a9b864d-c923-415d-ac60-e4170fc1531f', 'Seed', 'Seed', 'Undisclosed', 1900000, '$1.9M', '2026-09-01', 'day',
   'https://techcabal.com/2026/09/01/chipmango-raises-1-9-million/', 'TechCabal', '["Atlantica Ventures"]',
   '$1.9M seed led by Atlantica Ventures.'),
  ('ce256eb4-c45e-4d48-8246-961dae061802', 'Pre-Seed', 'Pre-Seed', 'Undisclosed', 1500000, '$1.5M', '2026-09-17', 'day',
   'https://techcabal.com/2026/09/17/biochar-industrial-group-raises-1-5-million/', 'TechCabal', '["Breega","The Catalyst Fund"]',
   '$1.5M pre-seed led by Breega, with non-dilutive money from the Mulago Foundation (was listed as seed).'),
  ('9adbff99-1bb3-41aa-bc48-18a277fc6b5b', 'Debt', 'Debt', 'Venture Debt', 11200000, '€10M (~$11.2M)', '2026-10-14', 'day',
   'https://launchbaseafrica.com/2026/10/15/bisedge-finnfund-deal/', 'Launch Base Africa', '["Finnfund"]',
   '€10M long-term loan from Finnfund for electric forklift fleets in Nigeria, Tanzania and Kenya.'),
  ('baaac6b7-cfc3-4c32-9222-c7afb552b39d', 'Seed', 'Seed', 'Undisclosed', 3800000, '$3.8M', '2026-10-15', 'day',
   'https://techbuild.africa/minicor-3-8-connect-agents-software-api/', 'TechBuild Africa', '["IA Ventures","Y Combinator"]',
   '$3.8M seed led by IA Ventures.'),
  ('a010646f-daa3-4a0e-b3d3-fcc512e9893c', 'Undisclosed', 'Undisclosed', 'Undisclosed', 2000000, '$2M', '2026-10-01', 'day',
   'https://weetracker.com/2026/10/05/orb-energy-2m-kawisafi-east-africa-solar/', 'WeeTracker', '["KawiSafi Ventures"]',
   '$2M from KawiSafi Ventures for Orb Energy''s East Africa solar business.'),
  ('176533e4-808e-483b-9ef4-8d7cb7d3fa9e', 'Pre-Seed', 'Pre-Seed', 'Undisclosed', NULL, 'Undisclosed', '2026-11-16', 'day',
   'https://weetracker.com/2026/11/16/protegey-secures-pre-seed-funding-lvlup-ventures/', 'WeeTracker', '["LvlUp Ventures"]',
   'Pre-seed of undisclosed size led by LvlUp Ventures.'),
  ('12527dd8-3069-4f9a-b643-24d6978eacc5', 'Seed', 'Seed', 'SAFE', 1000000, '$1M', '2026-11-03', 'day',
   'https://thecondia.com/rise-of-fearless-raises-1m-epic-edges/', 'The Condia', '["Epic Edges Capital"]',
   '$1M SAFE from Epic Edges Capital.')
)
UPDATE public.deals d SET
  status = 'published', rejection_reason = NULL, needs_review = false, reviewed_at = now(),
  round_label = f.round_label, stage = f.stage, instrument = f.instrument,
  amount_usd = f.amount_usd, amount_display = f.amount_display,
  date_announced = f.date_announced, date_precision = f.date_precision,
  source_url = f.source_url, source_name = f.source_name,
  investor_names = CASE WHEN jsonb_array_length(f.investors) > 0 THEN f.investors ELSE d.investor_names END,
  evidence = f.evidence
FROM fix f WHERE d.id = f.id AND d.status = 'pending_review';

-- Keep the second ChipMango report as corroboration on the published row.
UPDATE public.deals SET corroborating_url = 'https://weetracker.com/2026/09/01/chipmango-raises-1-9m-african-chip-design/'
WHERE id = '2a9b864d-c923-415d-ac60-e4170fc1531f' AND corroborating_url IS NULL;

-- Aeon: the published $2M row came from a monthly roundup; every primary
-- report gives $1M (published above), so the roundup row is withdrawn.
UPDATE public.deals d SET status = 'rejected', reviewed_at = now(),
  rejection_reason = 'Roundup figure ($2M) conflicts with primary reports of a $1M pre-seed led by Terra Industries, published separately.'
FROM public.companies c
WHERE c.id = d.company_id AND c.name = 'Aeon' AND d.status = 'published' AND d.amount_usd = 2000000;

-- ── Company facts the review corrected ──────────────────────────────────
UPDATE public.companies SET name = 'Octamile', hq_country = 'NG', countries = ARRAY['NG']
WHERE id = '987b726e-eba2-4a1a-bf49-8eba9cb83fe1';
UPDATE public.companies SET hq_country = 'SN', countries = ARRAY['SN'] WHERE slug = 'kwely';
UPDATE public.companies SET name = 'MazaoHub', hq_country = 'TZ', countries = ARRAY['TZ'] WHERE slug = 'mazao-hub';
-- Kubik: move the deal onto the existing "Kubik" company and drop the stray copy.
UPDATE public.companies SET hq_country = 'ET', countries = ARRAY['ET','KE']
WHERE id = '207c7029-ce61-40e3-bfd0-1d460facec30';
UPDATE public.deals SET company_id = '207c7029-ce61-40e3-bfd0-1d460facec30'
WHERE company_id = 'fc460deb-1e70-43b9-808e-0235cb3c6b1c';
DELETE FROM public.companies c WHERE c.id = 'fc460deb-1e70-43b9-808e-0235cb3c6b1c'
  AND NOT EXISTS (SELECT 1 FROM public.deals WHERE company_id = c.id);

-- ── Reject ──────────────────────────────────────────────────────────────
WITH r(id, reason) AS (VALUES
  -- already published as their own rows
  ('8914c5ee-361c-4fe0-b2a5-7016846de53d'::uuid, 'Duplicate of a published Afya Rekod deal.'),
  ('42800cb0-773d-411a-a06e-0a1a584d7020', 'Duplicate of a published Amitruck deal.'),
  ('e96e0d32-e9fb-4089-a8d8-66ec1c56620d', 'Duplicate of a published Copia Global deal.'),
  ('c67df438-828e-46a0-ac0e-55b00a99ee0c', 'Duplicate of a published Turaco deal.'),
  ('b8a9b4da-a2aa-400a-9de1-69539b7db74e', 'Duplicate of a published Wasoko deal.'),
  ('3e5bc21e-74cf-4729-9606-1360fa4a9428', 'Duplicate of a published Zuri Health deal.'),
  ('20470a3e-00a1-4cea-80b4-71313e863a23', 'Duplicate of the published Satlyt $8M seed.'),
  ('3e02d2a0-0f5f-41d6-94d8-1d245002f24d', 'Duplicate report of the ChipMango $1.9M seed (kept as corroboration).'),
  -- not a startup funding round
  ('64345b12-7c7b-4f68-a6a1-4d9752b45ca7', 'Not a raise: report is about an IPO valuation target.'),
  ('f76f7a4e-3ef7-4ce9-bcc5-5c8a709a3a56', 'Not a raise: secondary share sale.'),
  ('0c085f27-d560-4c9b-b6d6-2a0c8a094d56', 'Not a startup raise: $6M from Flourish is for Madica''s own investment programme.'),
  ('94cb6ea4-1f44-4e28-acba-e55792e20195', 'Not a raise: US government health-delivery funding, not equity in Zipline.'),
  ('d867a076-c80f-498f-88c0-50268583e9ac', 'Not closed: report says IFC is considering a $4M investment.'),
  ('12a3e49c-d89f-45a6-829e-0b85b236391b', 'Out of scope: Bluecore Energy is a US company (Long Beach, California).'),
  ('0b4b95a1-566f-4654-b940-62e4d7733773', 'Not a closed round: 2023 $1M crowdfunding campaign target; amount raised not reported.'),
  -- no source confirms it
  ('053c636e-706d-465a-be70-f41a7bfe455e', 'Could not verify: no report of AquaReef Kenya receiving this grant.'),
  ('ea76aa9e-ba82-461f-89ec-1fecb01971d2', 'Could not verify: no public report of this round.'),
  ('f8c8d5ef-bf45-42be-a835-51fbbd05e46b', 'Could not verify: no public report of this round.'),
  ('1d08b861-b07e-45ec-9a09-7bef15026770', 'Could not verify: no public report of this grant.'),
  ('407d714d-8757-49c0-bb75-f8866050b312', 'Could not verify: SolarFreeze has many small awards, none matching this entry.'),
  ('15805231-e2b6-4fab-bbca-7d74a9fa2b0d', 'Could not verify: no report of a Shell Foundation grant to Zindi.'),
  ('3c49484b-d2c3-43cc-ab32-55d926805654', 'Could not verify: 2022 bridge round amount and terms not reported.'),
  ('88abb225-6e5c-4c26-953c-990c39659760', 'Could not verify: Koa''s pre-seed was from angels and undisclosed.'),
  ('528e2147-bd8e-4149-8020-81743257c170', 'Could not verify: no source link; Koa''s pre-seed was from angels.'),
  ('cde4a73e-5dae-4717-8631-cd1d397cfc9b', 'Could not verify: placeholder source, no public report.'),
  ('8fe5c2d9-def7-4351-8c57-219a3c6a94c1', 'No source link stored (placeholder). Re-add with a link to the press report if needed.'),
  ('7ec2d1f5-b7cb-40bc-aefb-4c43811ae599', 'Could not verify: placeholder source, no public report.'),
  ('c90ada6f-0dc4-466f-bce2-808c3dab1891', 'Could not verify: placeholder source, no public report.'),
  ('f1080740-d8c2-47ef-ae13-59c083f390d2', 'Could not verify: placeholder source, no public report.')
)
UPDATE public.deals d SET status = 'rejected', rejection_reason = r.reason, reviewed_at = now(), needs_review = false
FROM r WHERE d.id = r.id AND d.status = 'pending_review';
