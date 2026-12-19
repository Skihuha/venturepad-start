-- ── Funding-news sources: SME Support Centre's deal list and every site behind it ─
-- sme-supportcentre.com/funding-news/ lists African funding rounds (2021 on), each
-- with a link to the article that reported it. This migration:
--   sme_funding_news   every row of that list (re-read by deal-radar "sme" runs)
--   news_sources       every site that has published funding news we track: the
--                      SME list's 284 article sites (sorted by kind) and Deal Radar's
--                      own feeds. News sites with a working RSS feed are read daily.
--   deal_radar_ingest  takes a date precision, so a deal known only by its year
--                      (from the SME entry when the article is gone) is stored as such
--   admin RPCs         Admin › News sources: the list, and switching a feed on/off
--   schedules          the SME list every 3 hours, feed checks daily
-- Writes come from the deal-radar Edge Function (service role) and admins' RPCs.

CREATE TABLE IF NOT EXISTS public.news_sources (
  domain          text PRIMARY KEY CHECK (domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  kind            text NOT NULL DEFAULT 'unsorted'
                  CHECK (kind IN ('news','press_wire','company','funder','data','social','aggregator','shortener','other','unsorted')),
  africa          boolean NOT NULL DEFAULT true,     -- false: a global outlet, so a headline must mention Africa
  feed_url        text CHECK (feed_url IS NULL OR feed_url ~ '^https://'),
  feed_status     text NOT NULL DEFAULT 'unchecked' CHECK (feed_status IN ('unchecked','ok','none','failed','skipped')),
  feed_checked_at timestamptz,
  active          boolean NOT NULL DEFAULT false,    -- deal-radar reads this feed every day
  found_via       text[] NOT NULL DEFAULT '{}',      -- 'sme-supportcentre', 'deal-radar', 'admin'
  sme_articles    int NOT NULL DEFAULT 0,
  first_year      int,
  last_year       int,
  example_url     text,
  last_read_at    timestamptz,
  last_error      text,
  funding_items   int,                               -- funding headlines in the feed at the last read
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sme_funding_news (
  sme_id      bigint PRIMARY KEY,
  year        int,
  funder      text,
  company     text,
  stage       text,
  amount      text,
  url         text NOT NULL,
  domain      text,
  first_seen  timestamptz NOT NULL DEFAULT now(),
  last_seen   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sme_funding_news_url ON public.sme_funding_news (url);
CREATE INDEX IF NOT EXISTS sme_funding_news_domain ON public.sme_funding_news (domain);

ALTER TABLE public.news_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sme_funding_news ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.news_sources, public.sme_funding_news FROM anon, authenticated;
GRANT ALL ON public.news_sources, public.sme_funding_news TO service_role;

CREATE OR REPLACE FUNCTION public.news_sources_touch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS news_sources_touch ON public.news_sources;
CREATE TRIGGER news_sources_touch BEFORE UPDATE ON public.news_sources FOR EACH ROW EXECUTE FUNCTION public.news_sources_touch();
DROP TRIGGER IF EXISTS audit_change ON public.news_sources;
CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON public.news_sources FOR EACH ROW EXECUTE FUNCTION public.audit_change();

-- ── The sites, as found on 2026-12-17 (925 SME rows, 284 sites) plus Deal Radar's feeds ─
INSERT INTO public.news_sources (domain, kind, africa, feed_url, feed_status, active, found_via, sme_articles, first_year, last_year, example_url) VALUES
('1africafocus.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://www.1africafocus.com/biometrics-tech-firm-raises-15m-capital-to-tackle-identity-theft-in-africa-leadership-news/'),
('216capital.vc', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://216capital.vc/posts/216-capital-investit-400-000eur-dans-la-fintech-my-easy-transfer'),
('3farmate.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://www.3farmate.com/blog/3farmate-robotics-secures-undisclosed-investment-from-silicon-valley-investor-to-bring-autonomous-farm-robots-to-ghanaian-food-growers'),
('aboki.africa', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://aboki.africa/blog/aboki-africa-announces-pre-seed-funding'),
('addisinsight.net', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://addisinsight.net/startup-of-the-year-kubik-raises-3-34m-seed-to-scale-sustainable-building-tech-in-first-market/'),
('af.net', 'other', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://af.net/realtime/ai-startup-janguru-secures-25m-in-series-a-funding-to-develop-affordable-machine-translation-tools-for-african-markets/'),
('afcacia.io', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://afcacia.io/ampersand-fuels-african-expansion-with-2-million-boost-in-series-a-funding-for-electric-motorcycles/'),
('africa-newsroom.com', 'press_wire', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.africa-newsroom.com/press/lafricamobile-raises-euro43m-46m-to-become-the-leader-in-cloud-communication-in-frenchspeaking-africa?lang=en'),
('africa.businessinsider.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 6, 2021, 2026, 'https://africa.businessinsider.com/local/markets/powerlabs-secures-pre-seed-funding-led-by-breega-to-scale-intelligent-energy/1wfwl4l'),
('africa.dailynewsegypt.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://africa.dailynewsegypt.com/chowdeck-21mn-series-b/'),
('africabusiness.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://africabusiness.com/2023/02/13/sendmarc-secures-7m-funding-to-help-make-the-internet-a-safer-place/'),
('africabusinesscommunities.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 11, 2021, 2026, 'https://africabusinesscommunities.com/startups/shiprazor-raises-2.65m-to-build-an-intelligent-logistics-layer-for-african-e-commerce/'),
('africaceovoices.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2024, 2024, 'https://www.africaceovoices.com/fintech-affinity-ghana-secures-funding-from-renew-capital/'),
('africaglobalfunds.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2022, 2026, 'https://www.africaglobalfunds.com/news/private-equity/deals/aafc-group-invests-95-million-in-ease/'),
('africagrowthfund.org', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://africagrowthfund.org/mastercard-foundation-africa-growth-fund-breaking-barriers-expands-its-portfolio-three-new-deals'),
('africaincmag.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://africaincmag.com/gaming-startup-gamesbandy-secures-us40000-grant-from-taqadam/'),
('african-startups.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2026, 2026, 'https://african-startups.com/news/funding/chipmango-raises-1-9-million-to-turn-african-engineering-talent-into-global-chip-design-capability/'),
('african.business', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://african.business/2022/08/apo-newsfeed/grey-raises-2m-to-simplify-cross-border-payments-across-africa/'),
('africanews.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://www.africanews.com/2021/07/09/ada-animation-secures-pre-seed-funding-from-vc-firm-platform-capital-s-technology-vehicle-unicorn-group//'),
('africaprivateequitynews.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 17, 2024, 2026, 'https://www.africaprivateequitynews.com/p/enza-capital-reaches-first-close'),
('afrikanheroes.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 23, 2021, 2024, 'https://afrikanheroes.com/2024/02/06/tanzanian-innovative-healthcare-startup-medikea-secures-funding-to-tackle-climate-induced-health-crises/'),
('afritechnews.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://afritechnews.com/cartona-raises-4-5-million-pre-series-a-funding/'),
('afrotech.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://afrotech.com/seedstars-africa-ventures-eib-global'),
('agilecapital.co.za', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://agilecapital.co.za/agile-capital-and-rmb-corvest-complete-buyout-of-adcorp-support-services/'),
('agrifocusafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://agrifocusafrica.com/2026/06/26/tunisias-robocare-secures-funding-to-expand-ai-powered-precision-agriculture-across-africa-and-the-middle-east/'),
('akahinews.org', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://www.akahinews.org/nigerias-clafiya-secures-610k-pre-seed-funding-to-accelerate-its-growth/'),
('alitheiaidf.com', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.alitheiaidf.com/blog/alitheia-idf-announce-2-8-million-investment-in-alma-clinics'),
('allafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://allafrica.com/stories/202506020586.html'),
('amaka.studio', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://amaka.studio/u/@adaoraoramah/amaka-raised-2-million-in-seed-fundingheres-my-fundraising-journey-in-numbers-_PokUBTB2vn1v8J1-ckrc'),
('apis.pe', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://apis.pe/uncategorized/egyptian-fintech-mnt-halan-attracts-circa-us120-million-from-global-investors/'),
('app.dealroom.co', 'data', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://app.dealroom.co/news/note/ora-technologies-raises-2m-series-a-extension-from-moroccan-investors'),
('appsafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 5, 2021, 2026, 'https://www.appsafrica.com/terra-industries-raises-18m-closing-its-seed-round-at-52-million/'),
('aptantech.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://aptantech.com/2024/02/24/hohm-energy-the-renewable-energy-fintech-raises-8-million-to-expand-adoption-of-rooftop-solar-technology-in-south-africa/'),
('arabnews.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2022, 2022, 'https://www.arabnews.com/node/2211016/business-economy'),
('au-startups.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 4, 2026, 2026, 'https://au-startups.com/news/trella-22m-pre-series-c'),
('basi-go.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://www.basi-go.com/news/basigo-secures-66m-in-new-funding-from-automotive-investors'),
('bebeez.eu', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://bebeez.eu/2025/11/06/ventures-platform-secures-64m-first-close-for-fund-ii-to-power-africas-next-tech-wave/'),
('benjamindada.com', 'news', true, 'https://benjamindada.com/feed/', 'ok', true, ARRAY['sme-supportcentre', 'deal-radar']::text[], 8, 2022, 2024, 'https://www.benjamindada.com/fintech-giant-visa-backs-kenyas-workpay-in-5-million-raise/'),
('bexel.io', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://www.bexel.io/bexel-team-raises-six-figure-funding-round-for-expansion/'),
('biometricupdate.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://www.biometricupdate.com/202509/contactable-secures-13-5m-to-scale-up-digital-id-offering-across-africa'),
('bit.ly', 'shortener', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'http://bit.ly/3YBjfCg'),
('bitcoinke.io', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2024, 2024, 'https://bitcoinke.io/2024/08/lucky-one-raises-funding/'),
('bizpreneurme.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://www.bizpreneurme.com/cairo-based-b2b%D9%90%D9%90-application-teegara-secures-an-undisclosed-bridge-round-led-by-alexandria-angels-network/'),
('blinkapp.net', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://www.blinkapp.net/blinkapp-a-mobility-risk-assessment-startup-raises-six-figure-pre-seed-round/'),
('blockbuild.africa', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://blockbuild.africa/egyptian-blockchain-startup-pravica-funding/'),
('blog.autochek.africa', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://blog.autochek.africa/tlcom-and-4dx-drive-13-1m-seed-round-to-scale-autocheks-platform-across-africa/'),
('blog.marketforce360.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://blog.marketforce360.com/marketforce-raises-40m-series-a-to-scale-up-the-super-app-for-africas-informal-merchants/'),
('blog.rulebase.co', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://blog.rulebase.co/announcing-our-2-1m-funding-round/'),
('blog.valr.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://blog.valr.com/blog/valrcom-raises-50-million-in-africas-largest-ever-crypto-raise'),
('brandspurng.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://brandspurng.com/2021/10/07/bitmama-closes-pre-seed-funding-of-350000-to-expand-into-other-african-countries/'),
('burnstoves.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.burnstoves.com/newsroom/burn-secures-over-usd-12-million-investment-to-expand-clean-cooking-across-africa/'),
('busha.co', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://www.busha.co/blog/announcing-our-4-2m-seed-round'),
('businessdailyafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2024, 2025, 'https://www.businessdailyafrica.com/bd/sponsored/lemfi-secured-53m-in-series-b-funding-led-by-highland-europe-4889510'),
('businesselitesafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://businesselitesafrica.com/2022/11/24/tanzanias-retail-tech-startup-ramani-announces-32m-series-a/'),
('businesslive.co.za', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://www.businesslive.co.za/fm/money-and-investing/2021-04-23-native-revix-raises-r585m-in-offshore-capital-funding/'),
('businesswire.com', 'press_wire', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 2, 2025, 2026, 'https://www.businesswire.com/news/home/20261001479192/en/Walapay-Raises-%244.6M-Seed-Round-to-Put-Global-Payments-on-Local-Terms'),
('capitalfm.co.ke', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2022, 2024, 'https://www.capitalfm.co.ke/business/2024/03/basigo-gets-sh397-05mn-to-boost-e-bus-production-in-kenya-rwanda/'),
('carbonherald.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://carbonherald.com/octavia-carbon-locks-in-5m-in-seed-funding-to-scale-dac-technology-in-kenya/'),
('cdpinstitute.org', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2022, 2023, 'https://www.cdpinstitute.org/news/nigerias-frontedge-secures-us10m-funding-to-scale-operations/'),
('ceobusinessafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 14, 2021, 2022, 'https://ceobusinessafrica.com/insurtech-startup-mtek-secures-us3m-investment-from-finclusion-group/'),
('cfaogroup.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://www.cfaogroup.com/en/tibu-health-closes-a-pre-series-a-led-by-health54-to-accelerate-its-growth/'),
('chanzuckerberg.com', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://chanzuckerberg.com/newsroom/apollo-agriculture-raises-40-million-to-expand-platform-to-help-small-scale-farmers-improve-their-yields/'),
('cioafrica.co', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 10, 2022, 2026, 'https://cioafrica.co/flutterwave-secures-circle-funding-for-stablecoin-expansion/'),
('ciolook.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://ciolook.com/congolese-logostic-company-noki-noki-raises-3-million-investment-in-seed-funding/'),
('citizen.digital', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2024, 2024, 'https://www.citizen.digital/tech/basigo-secures-ksh54b-funding-to-scale-electric-bus-supply-in-east-africa-n351774'),
('contentkrush.com', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://contentkrush.com/blog/ivorian-fintech-cinetpay-secures-2-4m-seed-investment-from-flutterwave-4dx-ventures/'),
('curacel.co', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://curacel.co/view-point/curacel-secures-450000-pre-seed-funding-to-drive-insurance-inclusion-in-africa'),
('dabafinance.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 42, 2023, 2026, 'https://dabafinance.com/en/news/mylerz-egypt-gets-new-funding'),
('dailynewsegypt.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 4, 2022, 2022, 'https://dailynewsegypt.com/2022/10/08/glamera-secures-1-3m-in-seed-round-to-further-empower-lifestyle-service-providers-in-mena-region/'),
('dealroom.co', 'data', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 2, 2026, 2026, 'https://dealroom.co/news/173302-fourthmainland-backs-storipod-the-200-000-user-platform-for-african-stor/'),
('digitalpennyvest.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://digitalpennyvest.com/funding-round/pineapple/'),
('disrupt-africa.com', 'news', true, 'https://disrupt-africa.com/feed/', 'ok', true, ARRAY['sme-supportcentre', 'deal-radar']::text[], 23, 2021, 2021, 'https://disrupt-africa.com/2021/12/02/kenyan-e-pharmacy-startup-mydawa-banks-1-2m-grant-funding-from-gates-foundation/'),
('dlight.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.dlight.com/wp-content/uploads/240509-d.light-PSFU_EnDev-press-release.pdf'),
('ecofinagency.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://www.ecofinagency.com/news-industry/1610-49594-nigerian-startup-rana-energy-raises-3m-to-expand-ai-powered-solar-network-in-africa'),
('edbuild.africa', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://edbuild.africa/3-egyptian-edtech-startups-funding-edventures/'),
('edgemiddleeast.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.edgemiddleeast.com/industry/egypts-hrtech-startup-bluworks-raises-1-m-funding'),
('edtechreview.in', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2021, 2022, 'https://edtechreview.in/news/6016-egyptian-edtech-startup-obm-education-raises-second-round-of-investment-from-edventures-to-launch-its-new-application'),
('egyptinnovate.com', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://egyptinnovate.com/en/news/e2e-logistics-startup-milezmore-raises-5m-pre-seed-round-brimore'),
('emergingbrandafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://emergingbrandafrica.com/logidoo-secures-50000-grant-for-ai-powered-logistics-in-africa/'),
('empowerafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 10, 2023, 2026, 'https://empowerafrica.com/sawa-energy-secures-10-million-from-oikocredit-and-gcpf-to-expand-solar-power-solutions-in-east-africa/'),
('en.arageek.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2025, 2026, 'https://en.arageek.com/arc-ride-secures-33-3m-to-boost-battery-swapping-for-african-e-mobility'),
('en.incarabia.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2024, 2026, 'https://en.incarabia.com/moroccobased-zsystems-raises-us165-million-seed-round-to-expand-b2b-retail-marketplace-843168.html'),
('energy-box.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.energy-box.com/post/sanari-capital-invests-r-87-5-million-in-energenic-holdings-to-expand-its-energy-solutions-across-af'),
('energy.economictimes.indiatimes.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://energy.economictimes.indiatimes.com/news/renewable/open-access-energy-bags-750k-investment-to-boost-south-africas-renewable-drive/112481363'),
('enews.com.ng', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2022, 2022, 'https://enews.com.ng/2022/08/egyptian-mobile-commerce-startup-sharwa-raises-2m-seed-round/'),
('enrich.africa', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 5, 2022, 2023, 'https://enrich.africa/news/ghanaian-mazzuma-secures-funding-for-ai-powered-smart-contract-generator-rollout-MqqNgA'),
('entarabi.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2024, 2024, 'https://entarabi.com/en/2024/09/settle-secures-2-million-in-seed-funding/'),
('enterprise.news', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://enterprise.news/ksa/en/news/story/81194c0d-f45b-4562-a518-4cf0ed5731b4/value-makers-studio-invests-in-egypt-based-waffarha'),
('entrepreneur.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.entrepreneur.com/en-ae/growth-strategies/we-got-funded-egypt-based-synapse-analytics-us2/477917'),
('estateintel.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://estateintel.com/from-the-web/senegalese-retail-tech-startup-proxalys-raises150k-pre-seed-funding-disrupt-africa'),
('explode.africa', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 5, 2021, 2022, 'https://explode.africa/egyptian-fintech-startup-paymint-secures-7-figure-seed-round/'),
('farmerline.co', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://farmerline.co/farmerline-secures-6-4-million-pre-series-a-investment-6-5-million-debt-to-help-african-farmers-and-agribusinesses-make-more/'),
('farmersreviewafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://farmersreviewafrica.com/afex-raises-26-5m-to-address-food-security-in-nigeria-kenya-and-uganda/'),
('ffnews.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2026, 2026, 'https://ffnews.com/newsarticle/lucky-secures-23m-series-b-funding-to-scale-credit-access-across-north-africa/'),
('finance.yahoo.com', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://finance.yahoo.com/news/y-combinator-neobank-djamo-raises-090000444.html'),
('financialfortunemedia.com', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.financialfortunemedia.com/intron-health-raises-1-6m-in-pre-seed-funding-to-build-ai-for-global-health/#:~:text=Launched%20in%202020%20to%20digitise,to%20electronic%20medical%20record%20adoption.'),
('financialit.net', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2023, 2023, 'https://financialit.net/news/fundraising-news/egyptian-fintech-flash-raises-6-million-seed-round'),
('finsmes.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 5, 2021, 2026, 'https://www.finsmes.com/2026/07/fincart-raises-2-8m-in-seed-funding.html'),
('fintech.global', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2023, 2025, 'https://fintech.global/2025/09/11/south-africas-float-raises-2-6m-to-fuel-expansion/'),
('fintechfutures.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2023, 2026, 'https://www.fintechfutures.com/venture-capital-funding/african-payments-platform-moment-closes-22m-series-a'),
('fintechmagazine.africa', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://fintechmagazine.africa/2025/03/19/kenyan-logistics-startup-leta-secures-5m-to-revolutionize-african-supply-chains/'),
('fintechnews.ae', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://fintechnews.ae/24008/fintechegypt/egypts-khazna-secures-us16m-to-expand-into-saudi/'),
('fintechnews.africa', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://fintechnews.africa/45573/fintech-morocco/ora-technologies-series-a-funding/'),
('fintechweekly.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://www.fintechweekly.com/magazine/articles/flend-3m-funding-egypt-sme-digital-lending'),
('flipboard.com', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 2, 2022, 2022, 'https://flipboard.com/topic/tunisia/egyptian-ad-tech-startup-arabyeds-raises-30m-pre-series-b-to-fund-growth---disr/f-133ed882ed%2Fdisrupt-africa.com'),
('flutterwave.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://flutterwave.com/us/blog/ripple-participates-in-flutterwaves-series-e-with-strategic-investment-to-accelerate-african-stablecoin-payments'),
('fmo.nl', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.fmo.nl/project-detail/63854'),
('foodbusinessafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://www.foodbusinessafrica.com/nigerian-b2b-digital-marketplace-vendease-secures-us30m-funding-to-expand-operations/'),
('fooshya.com', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://fooshya.com/2022/04/27/french-malagasy-start-up-sayna-raises-600k-gadget/'),
('forbesmiddleeast.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2022, 2024, 'https://www.forbesmiddleeast.com/innovation/startups/egypts-educatly-secures-%2425m-in-new-funding-to-enhance-services-and-expand-operations'),
('forkast.news', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://forkast.news/unicef-venture-fund-blockchain-govblocks-india/'),
('fox40.com', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://fox40.com/business/press-releases/ein-presswire/744097457/happy-pay-sa-fintech-raises-1-8m-to-reduce-the-cost-of-consumer-credit-to-zero/'),
('fsdafrica.org', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://fsdafrica.org/press-release/fsdai-nyala-facility-extends-usd-1-million-to-wic-capital-to-boost-gender-lens-investing-and-increase-financing-to-small-and-growing-businesses/'),
('furtherafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 4, 2021, 2023, 'https://furtherafrica.com/2023/11/29/nigerian-food-e-commerce-pricepally-secures-us1-3m-in-seed-funding/'),
('fwdstart.me', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://www.fwdstart.me/p/moroccan-proptech-yakeey-raises-15m-in-country-s-largest-series-a-round-to-date'),
('getreliancehealth.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://getreliancehealth.com/blog/reliance-health-raises-40m-in-series-b-led-by-general-atlantic/'),
('getstartup.news', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://getstartup.news/sa-fintech-startup-franc-raises-522k-seed-extension-round-announces-b2b-offering-843948.html'),
('ghanamma.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://www.ghanamma.com/2022/09/27/farmerline-announces-2nd-phase-of-pre-series-a-second-programme-with-additional-1-5m-funding/'),
('go.hyperdev.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://go.hyperdev.com/blog/sa-start-up-hyperdev-wants-to-turn-your-ai-built-app-into-a-real-company'),
('goodwell.nl', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://goodwell.nl/news/goodwell-enters-the-ugandan-market-with-investment-in-the-agent-banking-of-company-uganda-ltd-abc/'),
('ground.news', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://ground.news/article/spe-capital-partners-invests-35-million-in-moroccan-consumer-goods-company-dislog-group-innovation-village-technology-product-reviews-bu'),
('guardian.ng', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://guardian.ng/apo-press-releases/haul247-secures-3m-seed-funding-to-drive-innovation-in-africas-logistics-industry/'),
('halaltimes.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.halaltimes.com/egyptian-startup-el-kheta-secures-400000-in-funding/'),
('hapakenya.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://hapakenya.com/2024/09/10/field-secures-usd-11m-funding-to-launch-maternal-mortality-crisis-tech-service-in-africa/'),
('healthcareafrica.info', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2021, 2023, 'https://www.healthcareafrica.info/nigerian-e-health-startup-famasi-secures-pre-seed-round-of-investment/'),
('healthcaremea.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://www.healthcaremea.com/2026/07/26/egypts-reme-d-raises-us1-45m-to-expand-molecular-diagnostics-across-africa/'),
('hitechglitz.com', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://hitechglitz.com/nigerian-company-kwik-raises-2m-to-add-financial-services-to-its-last-mile-delivery-offerings-techcrunch/'),
('ifc.org', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://www.ifc.org/en/pressroom/2025/ifc-partners-with-pee-cee-holding-ltd-to-boost-sierra-leone-s-agricultural-product'),
('igrownews.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2024, 2024, 'https://igrownews.com/agdevco-latest-news/'),
('impactalpha.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://impactalpha.com/d-light-closes-7-4-million-solar-securitization-deal-in-nigeria/'),
('incofin.com', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://incofin.com/incofin-invests-in-spouts-international-to-expand-clean-water-access-in-africa/'),
('incubees.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 34, 2021, 2026, 'https://incubees.com/moroccan-regtech-charikaty-secured-150k-on-national-investment-show/'),
('innovation-village.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 11, 2022, 2026, 'https://innovation-village.com/bumpa-and-flowcart-secure-funding-from-jobtech-alliance-to-boost-microenterprise-operations/'),
('insights.voxcroft.com', 'data', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://www.insights.voxcroft.com/post/press-release-voxcroft-analytics-raises-2-million-in-investment-funding-with-knife-capital'),
('instadeep.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://www.instadeep.com/2022/01/instadeep-raises-100m-to-scale-decision-making-ai-products-that-solve-real-world-problems/'),
('invest-gate.me', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://invest-gate.me/news/fintech-dopay-raises-13-5-million-in-series-a-extension-round-to-empower-the-next-billion-workers/'),
('investinag.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://investinag.com/2026/01/19/sahel-capital-agribusiness-fund-ii-has-first-close-at-29m-makes-first-investment/'),
('itnewsafrica.com', 'news', true, 'https://www.itnewsafrica.com/feed/', 'ok', true, ARRAY['sme-supportcentre', 'deal-radar']::text[], 1, 2025, 2025, 'https://www.itnewsafrica.com/2025/12/south-african-crypto-startup-raises-2m-to-scale-stablecoin-adoption-in-africa/'),
('itweb.africa', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://itweb.africa/content/8OKdWqDXDroqbznQ'),
('itweb.co.za', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 4, 2022, 2024, 'https://www.itweb.co.za/article/edtech-hyperiondev-gets-r95m-to-drive-tech-skills/KA3WwqdzEy37rydZ'),
('jobtechalliance.com', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://jobtechalliance.com/twiva-african-creator-economy-platform/'),
('just-food.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.just-food.com/news/raya-foods-secures-helios-investment/'),
('kenyanwallstreet.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 16, 2021, 2026, 'https://kenyanwallstreet.com/cloud9-raises-us-0-5mn-to-expand-cross-border-payments'),
('khartsyzsk.com', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://khartsyzsk.com/food-business-africa-topup-mama-receives-us1-7m-seed-funding-to-drive-digitization-of-food-supply-chain-for-restaurants/'),
('kiweapp.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://kiweapp.com/story'),
('kwara.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://kwara.com/blog/kwara-raises-a-4m-seed-round-to-build-the-first-ever'),
('lablabee.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.lablabee.com/post/lablabee-closes-3-4m-seed-funding-to-accelerate-5g-cloud-and-ai-adoption-for-telcos-si-and-industrials'),
('latestnews.ng', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://latestnews.ng/kenyan-bnpl-startup-lipalater-secures-12m-funding-for-expansion/'),
('launchbaseafrica.com', 'news', true, 'https://www.launchbaseafrica.com/feed/', 'ok', true, ARRAY['sme-supportcentre', 'deal-radar']::text[], 13, 2024, 2026, 'https://launchbaseafrica.com/2026/11/10/south-african-fintech-lumepay-raises-6m-pre-seed-to-build-africas-institutional-cross-border-payments-rails/'),
('leadsontrees.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.leadsontrees.com/news/kwiks-secures-827,000-in-funding-to-revolutionize-recruitment-with-ai-technology'),
('leasesurance.co', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://www.leasesurance.co/leasesurance-a-pioneering-insuretech-platform-secures-seed-funding-to-drive-growth-and-innovation/'),
('linkedin.com', 'social', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 3, 2024, 2025, 'https://www.linkedin.com/pulse/agriculture-transaction-brief-ghanaian-agri-tech-firm-complete-ijw3f'),
('logisticsbusinessafrica.co.za', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2024, 2025, 'https://www.logisticsbusinessafrica.co.za/omniretail-secures-us-20-m-series-a-funding-for-e-commerce-in-nigeria/'),
('logupdateafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.logupdateafrica.com/logistics/senegalese-e-commerce-logistics-startup-maad-raises-32-mn-1352113'),
('lucidityinsights.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 5, 2023, 2025, 'https://lucidityinsights.com/news/maxwellspark-raises-15m-series-b'),
('magnitt.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 6, 2021, 2022, 'https://magnitt.com/news/pivo-2m-seed-53777'),
('meatechwatch.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://meatechwatch.com/2024/06/26/connect-money-secures-8-million-seed-funding-to-fuel-expansion-in-egypt-and-morocco/'),
('media.getfundedafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2023, 2024, 'https://media.getfundedafrica.com/2024/06/24/sas-biotech-start-up-immobazyme-receives-1-3m-funding-to-boost-production-capacity/'),
('medium.com', 'social', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://medium.com/wicrypt/wicrypt-wins-the-global-prize-and-150-000-at-leap-tech-conference-in-saudi-arabia-431c45048d9a?source=collection_home---6------0-----------------------'),
('member.fintech.global', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://member.fintech.global/2022/06/14/nigerian-buy-now-pay-later-service-credpal-raises-backing-from-casf/'),
('mena.news', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://mena.news/lamma-app-raised-funding/'),
('menabytes.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 14, 2021, 2025, 'https://www.menabytes.com/octane-5-2-million/'),
('mercomcapital.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://mercomcapital.com/nesa-power-secures-9-million-debt-funding-from-maia-capital-partners/'),
('morebranches.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://www.morebranches.com/bitmama-a-nigerian-blockchain-payments-startup-closes-2m-pre-seed/'),
('moroccoworldnews.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://www.moroccoworldnews.com/2023/05/355678/moroccan-startup-prestafreedom-raises-1-1-million-in-funding'),
('msmeafricaonline.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2024, 2025, 'https://msmeafricaonline.com/rebel-seed-capital-backs-shoptreo-to-digitize-abas-artisanal-leather-market-and-drive-inclusive-commerce/'),
('myjoyonline.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://www.myjoyonline.com/affinity-africa-closes-8m-in-seed-round-to-provide-affordable-banking-to-individuals-and-msmes/'),
('nairametrics.com', 'news', false, 'https://nairametrics.com/feed/', 'ok', true, ARRAY['sme-supportcentre', 'deal-radar']::text[], 1, 2024, 2024, 'https://nairametrics.com/2024/05/07/identity-startup-seamfix-raises-4-5-million-to-expand-digital-id-services/'),
('nairobigarage.com', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://nairobigarage.com/purple-elephant-ventures-close-1m-pre-seed-round/'),
('nalateam.notion.site', 'social', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://nalateam.notion.site/NALA-raises-10M-4b97466f1b1349fd8b4115bb1cc477bb'),
('naturenews.africa', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://naturenews.africa/sunculture-secures-12-million-investment-to-expand-solar-irrigation-offerings-in-africa/'),
('nestcoin.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://nestcoin.com/press/3'),
('news.crunchbase.com', 'news', false, 'https://news.crunchbase.com/feed/', 'ok', true, ARRAY['deal-radar']::text[], 0, NULL, NULL, NULL),
('newstral.com', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://newstral.com/en/article/en/1243971586/ghanaian-agri-tech-startup-complete-farmer-raises-10-4m-pre-series-a-round-to-drive-expansion-plans'),
('nextbillion.net', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2023, 2026, 'https://nextbillion.net/news/bfree-raises-3-1-million-to-tackle-africas-growing-digital-loan-crisis/'),
('oko.finance', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://www.oko.finance/post/oko-raises-1-2-million-to-bring-innovative-insurance-to-smallholder-farmers-across-africa'),
('omnisient.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://omnisient.com/south-african-fintech-omnisient-secures-7-5-million-investment-from-arise/'),
('opibus.se', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://www.opibus.se/post/opibus-secures-sub-saharan-africas-largest-ever-fund-raise-in-electric-mobility-7-5-million-usd'),
('panfinance.net', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2022, 2023, 'https://panfinance.net/mnt-halan-acquires-340m-in-equity-debt-funding/'),
('paris50degres.fr', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.paris50degres.fr/news6183/nigerian-company-renda-raises-1-9-million-pre-seed-for-development/'),
('pidg.org', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://pidg.org/agritech-platform-east-africa-foods-raises-usd-40-million-to-scale-africas-physical-and-digital-food-supply-chain-infrastructure/'),
('premiumtimesng.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://www.premiumtimesng.com/business/478481-nigeria-anti-counterfeiting-firm-chekkit-closes-500000-pre-seed-funding-round.html'),
('prnewswire.com', 'press_wire', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.prnewswire.com/news-releases/bio-logical-raises-1-3m-to-scale-carbon-removal-and-build-the-climate-resilience-of-kenyan-smallholder-farmers-302197727.html'),
('proparco.fr', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://www.proparco.fr/en/news/littlefish-raises-95m-series-round-led-partech-power-merchant-infrastructure-banks-across'),
('pymnts.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://www.pymnts.com/startups/2021/fintech-asilimia-closes-2m-pre-seed-funding-to-grow-beyond-kenya/'),
('rabbitmart.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://www.rabbitmart.com/blog/rabbit-raises-11m-in-the-middle-east-africas-largest-pre-seed-round-to-transform-retail/'),
('redimensioncapital.com', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://redimensioncapital.com/2025/08/13/redimension-capital-announces-final-close-of-sas-only-property-technology-and-sustainability-focused-fund/'),
('refiant.ai', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://refiant.ai/article/ai-startup-refiant-raises-5m-to-slash-energy-footprint-of-artificial-intelligence'),
('regtechafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://regtechafrica.com/nigeria-thriveagric-raises-56-4m-debt-funding-and-accelerates-pan-africa-expansion-plans/'),
('renewcapital.com', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.renewcapital.com/newsroom/kenyan-startup-farm-to-feed-fighting-food-loss'),
('renewelec.org', 'other', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://renewelec.org/okra-solar-secures-7-million-bii-debt-facility-to-expand-mesh-grid-connections-across-rural-nigeria/'),
('reviopay.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://www.reviopay.com/post/announcing-revios-5-2-million-seed-round'),
('ripplesnigeria.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2021, 2022, 'https://www.ripplesnigeria.com/nigerias-simpu-raises-1m-pre-seed-round-2-other-things-and-a-trivia-a/'),
('rockethealth.africa', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://rockethealth.africa/rocket-health-raises-a-5m-series-a-round-to-accelerate-expansion-in-east-africa/'),
('root.co.za', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://root.co.za/blog/root-closes-seed-funding-round-to-expand-low-code-insurance-platform-abroad'),
('rootplatform.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://rootplatform.com/blog/press-release-root-accelerates-expansion-plans-after-invenfin-investment'),
('runningafrica.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://www.runningafrica.com/nigerian-startup-simplifyd-raises-500k-to-boost-free-internet-access/'),
('seamlesshr.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://seamlesshr.com/blog/its-official-weve-raised-usd-10m-in-funding/'),
('seedstars.com', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://www.seedstars.com/content-hub/newsroom/five-african-startups-receive-grant-and-entrepreneurial-support-sais/'),
('shambapride.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://shambapride.com/2021/10/29/shamba-pride-closes-usd-1-1-million-funding-round-led-by-seedstars-africa-ventures-and-gray-matters-capitals-colabs/'),
('shega.co', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2024, 2024, 'https://shega.co/post/kubik-gets-fresh-1-9-million-funding/'),
('siliconafrica.org', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://siliconafrica.org/dkilo-raises-3-2-million-dollars/'),
('solarfinanced.africa', 'other', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://solarfinanced.africa/updates/sedgeley-solar-group-raises-60m-usd-to-expand-ci-solar-and-battery-platform'),
('spironet.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://www.spironet.com/news/african-ev-platform-spiro-raises-215m-in-equity-to-scale-electric-mobility-and-energy-infrastructure-across-africa'),
('standardmedia.co.ke', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://www.standardmedia.co.ke/business/business/article/2001486776/basigo-secures-sh765-million-to-deliver-100-electric-buses-in-kenya'),
('startuplagos.net', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.startuplagos.net/post-detail/ai-powered-delivery-startup-roboost-secures-3-million-for-mena-expansion-and-e-commerce-push'),
('startupresearcher.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 9, 2025, 2026, 'https://www.startupresearcher.com/news/breadfast-secures-50-million-for-african-expansion'),
('startuprise.org', 'other', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 2, 2024, 2024, 'https://startuprise.org/noornation-secured-undisclosed-amount-in-funding/#google_vignette'),
('stears.co', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.stears.co/article/agriculture-deal-briefing-sahel-provides-610k-follow-on-loan-to-oyster-agribusiness/'),
('stellar.org', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://stellar.org/press-releases/stellar-development-foundation-enterprise-fund-invests-in-nigeria-based-cowrie?locale=en'),
('strathmore.edu', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://strathmore.edu/news/women-in-tech-incubator-awards-5-businesses-with-usd-10000-funding/'),
('sun-connect-news.org', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://www.sun-connect-news.org/news/details/press-release-baobab-raises-4-million-euros-to-strengthen-its-action-in-cote-divoire-and-senegal/'),
('sunking.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://sunking.com/solar-news/156m-sun-king-securitisation-to-deliver-solar-for-over-a-million-kenyans/'),
('synapse-analytics.io', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://synapse-analytics.io/blog/synapse-analytics-raised-13m-to-drive-ai-powered-decisioning-for-financial-institutions'),
('tallorderpos.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://www.tallorderpos.com/funding/'),
('tech-ish.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2021, 2021, 'https://tech-ish.com/2021/11/03/breadfast-grocery-delivery-funding/'),
('tech-space.africa', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://tech-space.africa/south-africas-orderin-raises-4-7m-in-pre-series-b-funding-round/'),
('techafricanews.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2025, 2025, 'https://techafricanews.com/2025/08/11/nigerian-startup-chowdeck-raises-9m-now-serving-1-5-million-customers-across-11-cities/'),
('techarena.co.ke', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 4, 2025, 2026, 'https://www.techarena.co.ke/2026/03/30/goswap-seed-funding-battery-swapping-morocco-ev/'),
('techbignews.com', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://www.techbignews.com/web-story/article/south-african-startup-qwili-gets-12m-to-scale-its-app-and-low-cost-nfc-enabled-smartphone'),
('techbooky.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2022, 2026, 'https://www.techbooky.com/south-africa-cue-raises-5m-ai-customer-service-agents/'),
('techbooth.africa', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://techbooth.africa/apollo-agriculture-funding/'),
('techbuild.africa', 'news', true, 'https://techbuild.africa/feed/', 'ok', true, ARRAY['sme-supportcentre', 'deal-radar']::text[], 15, 2021, 2026, 'https://techbuild.africa/egypts-aqar-exit-183k-exit-property-contracts/'),
('techcabal.com', 'news', true, 'https://techcabal.com/tag/funding/feed/', 'ok', true, ARRAY['sme-supportcentre', 'deal-radar']::text[], 16, 2021, 2026, 'https://techcabal.com/2026/07/17/codar-raises-1-5-million-to-expand-ai-education-across-africa/'),
('techcityng.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2022, 2022, 'https://www.techcityng.com/norebase-secures-1-million-pre-seed-raise/'),
('techcrunch.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 70, 2021, 2026, 'https://techcrunch.com/2026/10/07/healthleap-raises-38m-for-its-ai-that-flags-hospital-patients-who-may-need-a-closer-look/'),
('techeconomy.ng', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2022, 2023, 'https://techeconomy.ng/senegalese-lengo-ai-secures-pre-seed-funding-to-expand-fmcg-intelligence-solution/'),
('techfinancials.co.za', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2022, 2025, 'https://techfinancials.co.za/2025/12/03/zazu-raises-1m-pre-seed-round-to-reinvent-sme-banking-across-africa/'),
('techfundingnews.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2022, 2023, 'https://techfundingnews.com/nigeria-based-remedial-health-snaps-12m-to-provide-financial-services-for-neighbourhood-pharmacies/'),
('techgistafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 11, 2021, 2023, 'https://www.techgistafrica.com/funding/revivo-a-b2b-startup-for-electronic-parts-in-kenya-has-raised-635k-in-a-pre-seed-round-of-funding/'),
('techinafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 22, 2021, 2026, 'https://www.techinafrica.com/talent-nation-secures-pre-seed-funding-to-train-one-million-african-ai-engineers/'),
('techjournal.co.ke', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://techjournal.co.ke/2024/11/27/hydrobox-secures-9-million-in-funding-to-expand-clean-energy-access-in-kenya/?amp=1'),
('techlabari.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2025, 2026, 'https://techlabari.com/village-capital-completes-850000-ghana-bet-with-new-round-for-three-startups/'),
('techloy.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 7, 2022, 2023, 'https://www.techloy.com/amenli-raises-1m-equity-funding-to-expand-its-products/'),
('techmoonshot.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 6, 2024, 2025, 'https://techmoonshot.com/2025/05/29/nigerian-construction-tech-startup-cutstruct-raises-1-5m-to-scale-operations/'),
('techmoran.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 33, 2021, 2026, 'https://techmoran.com/2026/11/16/ethiopias-dodai-raises-series-a-funding-to-16-million-as-japanese-investors-bet-on-electric-motorcycles/?ref=africa-dev.io'),
('technext.ng', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 6, 2021, 2022, 'https://technext.ng/2022/08/02/youverify-extends-seed-fund-to-2-5-million/'),
('technext24.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 8, 2023, 2026, 'https://technext24.com/2026/02/04/lula-raises-21m-to-help-sme-access-cash/'),
('techparley.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2025, 2026, 'https://techparley.com/angolas-anda-secures-1-2m-to-scale-drive-to-own-mobility-model-and-transform-urban-transport/'),
('techpoint.africa', 'news', true, 'https://techpoint.africa/feed/', 'ok', true, ARRAY['sme-supportcentre', 'deal-radar']::text[], 24, 2021, 2025, 'https://techpoint.africa/brandpress/hizo-secures-100k-seed-funding-to-transform-intra-africa-remittance/'),
('techpression.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2025, 2026, 'https://techpression.com/eyone-medical-raises-1-7-million-to-accelerate-digital-health-expansion/'),
('techspace.africa', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://techspace.africa/ghanaian-fintech-liquify-secures-1-5m-seed-round-to-tackle-africas-trade-finance-gap/'),
('techtrends.africa', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 6, 2021, 2022, 'https://techtrends.africa/2022/03/sa-fintech-startup-sticitt-secures-oversubscribed-round-of-seed-funding/'),
('techtrendske.co.ke', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 8, 2021, 2024, 'https://techtrendske.co.ke/2024/07/18/solar-startup-d-light-closes-176-million-funding-round/'),
('techwithafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://www.techwithafrica.com/sa-fintech-startup-floatpays-raises-4m-seed-funding-round-for-african-expansion/'),
('teckexperts.com', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://teckexperts.com/kenyan-finance-startup-credrails-raises-seed-funding-19791.html'),
('tekedia.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://www.tekedia.com/egyptian-saas-e-commerce-startup-awfar-raises-six-figure-funding-to-expand-operations/'),
('tespire.tech', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://tespire.tech/tespire-secures-funding-with-alternative-bank-to-advance-its-research-project-asibiti/'),
('the-star.co.ke', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.the-star.co.ke/business/kenya/2024-03-18-mtek-recieves-funding-as-it-plans-to-expand-in-e-africa/'),
('thebftonline.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://thebftonline.com/2024/10/02/winich-farms-secures-us3m-pre-series-a-funding-to-optimise-food-production-and-distribution-in-nigeria/'),
('thecapitalquest.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://thecapitalquest.com/2021/06/10/ethiopian-logistics-firm-eshi-express-gets-angel-funding/'),
('thecatalystfund.com', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.thecatalystfund.com/insights-blog/why-we-invested-in-zebra-cropbank-a-startup-unlocking-post-harvest-value-for-africas-smallholder-farmers'),
('thecondia.com', 'news', true, 'https://thecondia.com/feed/', 'ok', true, ARRAY['sme-supportcentre', 'deal-radar']::text[], 1, 2024, 2024, 'https://thecondia.com/lingawa-pivots-language-learning/'),
('thefounder.africa', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2023, 2024, 'https://thefounder.africa/egyptian-healthtech-isupply-secures-pre-series-a-funding-to-drive-expansion/'),
('theinnovationspark.com', 'other', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://theinnovationspark.com/2024/04/02/zeepay-secures-3-million-to-strengthen-its-financial-position-and-support-its-growth/'),
('thekenyatimes.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://thekenyatimes.com/business/spiro-secures-50m-to-expand-electric-motorcycle-battery-swapping-network-across-africa/'),
('thenationalnews.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://www.thenationalnews.com/business/start-ups/2022/09/28/egyptian-proptech-start-up-partment-raises-15m/'),
('thenextafrica.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://thenextafrica.com/lupiya-raises-11-25-million-to-expand-inclusive-digital-banking-in-africa/'),
('theouut.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 2, 2021, 2021, 'https://theouut.com/egyptian-waste-management-startup-plstka-secures-seed-funding-round/'),
('thepaypers.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 4, 2023, 2024, 'https://thepaypers.com/payments-general/waza-raises-usd-8-million-in-seed-capital--1269710#'),
('thesaasnews.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2025, 2025, 'https://www.thesaasnews.com/news/hypeo-ai-secures-investment-from-renew-capital'),
('thesharpdaily.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://thesharpdaily.com/shamba-pride-funding/'),
('thestartupscene.me', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://thestartupscene.me/INVESTMENTS/Egypt-s-Algebra-Ventures-Secures-15M-from-EBRD-for-New-Fund'),
('tinyurl.com', 'shortener', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://tinyurl.com/4a32kwu6'),
('tizeti.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2023, 2023, 'https://www.tizeti.com/nidf-supports-tizeti-in-nationwide-expansion-of-broadband-network/'),
('todayafrica.co', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://todayafrica.co/plentify-raises-funding-to-fuel-its-growth/'),
('traviscountynewsonline.com', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://traviscountynewsonline.com/egyptian-healthy-e-commerce-startup-3attar-secures-seed-investment-disrupt-africa/'),
('trendtype.com', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://www.trendtype.com/news/maxab-raises-15m-acquires-waystocap-and-enters-morocco/'),
('twiga.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://twiga.com/?p=3574'),
('untapped-global.com', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://untapped-global.com/insights/why-we-invested-in-elimutab-democratizing-access-to-education-in-kenya'),
('usanewsbox.com', 'aggregator', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://usanewsbox.com/kenyan-retail-tech-startup-bamba-raises-3-2m-seed-spherical/'),
('vefund.io', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2024, 2024, 'https://www.vefund.io/news/en/sprints-has-raised-3-million-in-a-new-funding-round-led-by-disruptech-fund/'),
('vendease.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://vendease.com/media-center/seed-announcement'),
('ventureburn.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 17, 2021, 2025, 'https://ventureburn.com/2025/01/purple-elephant-ventures-secures-4-5m-seed-round-setting-record-in-kenyas-tourism-tech-scene/'),
('villgroafrica.org', 'funder', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2021, 2021, 'https://villgroafrica.org/villgro-africa-disburses-170k-to-innovators/'),
('wamda.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 25, 2021, 2026, 'https://www.wamda.com/2026/10/morocco-aba-life-secures-40-million-investment-admaius-capital-partners'),
('wamly.io', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://wamly.io/wamly-targets-international-expansion-with-knife-capital-investment/'),
('waslabrowser.com', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://waslabrowser.com/news/egypts-e-commerce-platform-wasla-nabs-9-million-from-retail-finance-provider-contact'),
('wattnow.io', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 1, 2022, 2022, 'https://www.wattnow.io/2022/03/08/wattnow-raises-usd-1-3m-in-pre-series-a-round/'),
('waya.media', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 12, 2021, 2025, 'https://waya.media/simplex-secures-usd-13m-investment-to-build-cnc-factory-in-saudi-arabia/'),
('wazoplus.com', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 3, 2023, 2024, 'https://www.wazoplus.com/article/egypts-potcast-productions-secures-pre-seed-funding-to-expand-podcasting-ventures--46e66e87'),
('wearetech.africa', 'news', true, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 1, 2026, 2026, 'https://www.wearetech.africa/en/fils-uk/brief/brief-simple/mission-mobile-secures-30-9-million-to-expand-smartphone-access-in-south-africa'),
('weetracker.com', 'news', true, 'https://weetracker.com/feed/', 'ok', true, ARRAY['sme-supportcentre', 'deal-radar']::text[], 14, 2021, 2026, 'https://weetracker.com/2026/09/23/hisway-labs-octoco-investment-rail-monitoring-expansion/'),
('yellowcard.io', 'company', true, NULL, 'skipped', false, ARRAY['sme-supportcentre']::text[], 2, 2022, 2026, 'https://yellowcard.io/blog/yellow-card-secures-40-million-in-strategic-funding-to-further-global-expansion'),
('zawya.com', 'news', false, NULL, 'unchecked', false, ARRAY['sme-supportcentre']::text[], 5, 2022, 2025, 'https://www.zawya.com/en/economy/north-africa/egypt-based-finetch-elgameya-raises-7-figure-usd-funding-round-bffhdzyq')

ON CONFLICT (domain) DO NOTHING;

-- ── After each read of the SME list: every site its links point to, with counts ─
-- New sites arrive "unsorted" (an admin sorts them; their feed is still looked for).
CREATE OR REPLACE FUNCTION public.news_sources_from_sme()
RETURNS int LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH c AS (
    SELECT domain, count(*)::int AS n, min(year) AS y0, max(year) AS y1, min(url) AS ex
      FROM public.sme_funding_news WHERE domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$' GROUP BY domain
  ), up AS (
    INSERT INTO public.news_sources AS s (domain, kind, feed_status, found_via, sme_articles, first_year, last_year, example_url)
    SELECT domain, 'unsorted', 'unchecked', ARRAY['sme-supportcentre'], n, y0, y1, ex FROM c
    ON CONFLICT (domain) DO UPDATE SET
      sme_articles = excluded.sme_articles, first_year = excluded.first_year, last_year = excluded.last_year,
      example_url = coalesce(s.example_url, excluded.example_url),
      found_via = CASE WHEN 'sme-supportcentre' = ANY (s.found_via) THEN s.found_via ELSE s.found_via || 'sme-supportcentre'::text END
    WHERE (s.sme_articles, s.first_year, s.last_year) IS DISTINCT FROM (excluded.sme_articles, excluded.first_year, excluded.last_year)
       OR NOT ('sme-supportcentre' = ANY (s.found_via))
    RETURNING 1
  )
  SELECT count(*)::int FROM up;
$$;
REVOKE ALL ON FUNCTION public.news_sources_from_sme() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.news_sources_from_sme() TO service_role;

-- ── deal_radar_ingest: an optional date precision ('day' unless the payload says) ─
CREATE OR REPLACE FUNCTION public.deal_radar_ingest(_url text, _source text, _p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  _co uuid; _deal uuid; _inv uuid; x jsonb; pp jsonb;
  _date date := CASE WHEN (_p->>'date') ~ '^\d{4}-\d{2}-\d{2}$' THEN (_p->>'date')::date ELSE current_date END;
  _prec text := CASE WHEN _p->>'date_precision' IN ('month', 'quarter', 'year') THEN _p->>'date_precision' ELSE 'day' END;
  _from date; _to date;
  _cname text := nullif(trim(_p->'company'->>'name'), '');
  _country text := nullif(upper(_p->'company'->>'country'), '');
  _sector text := nullif(trim(_p->'company'->>'sector'), '');
  _ids uuid[] := '{}'; _norms text[] := '{}'; _people int := 0; _fnorm text; _match uuid; i int;
BEGIN
  -- Same deal: within 45 days, or anywhere in the year when either report gives only the year.
  IF _prec = 'year' THEN _from := date_trunc('year', _date)::date; _to := (date_trunc('year', _date) + interval '1 year - 1 day')::date;
  ELSE _from := _date - 45; _to := _date + 45; END IF;
  -- The deal.
  IF _p->>'kind' = 'deal' AND _cname IS NOT NULL AND jsonb_array_length(coalesce(_p->'investors', '[]'::jsonb)) > 0 THEN
    _co := public.graph_upsert_node('company', _cname, nullif(_p->'company'->>'website', ''), NULL, NULL, 'deal_radar');
    IF _co IS NOT NULL THEN
      UPDATE public.companies SET
        hq_country = coalesce(hq_country, _country),
        sectors = CASE WHEN cardinality(coalesce(sectors, '{}')) = 0 AND _sector IS NOT NULL THEN ARRAY[_sector] ELSE sectors END
       WHERE id = _co;
      SELECT id INTO _deal FROM public.deals WHERE source_url = _url LIMIT 1;
      IF _deal IS NULL THEN
        SELECT id INTO _deal FROM public.deals WHERE company_id = _co
           AND (date_announced BETWEEN _from AND _to
                OR (date_precision = 'year' AND extract(year FROM date_announced) = extract(year FROM _date)))
         ORDER BY abs(date_announced - _date) LIMIT 1;
      END IF;
      IF _deal IS NULL THEN
        INSERT INTO public.deals (company_id, round_label, stage, amount_usd, date_announced, date_precision, source_url, source_name,
                                  status, data_source, dedupe_key, investor_names, currency)
        VALUES (_co, nullif(_p->>'round', ''), lower(nullif(_p->>'round', '')), nullif(_p->>'amount_usd', '')::numeric, _date, _prec,
                _url, _source, 'published', 'deal_radar',
                'radar:' || public.company_key(_cname) || ':' || to_char(_date, CASE WHEN _prec = 'year' THEN 'YYYY' ELSE 'YYYY-MM' END) || ':' || coalesce(lower(_p->>'round'), ''),
                (SELECT coalesce(jsonb_agg(v->>'name'), '[]'::jsonb) FROM jsonb_array_elements(_p->'investors') v), 'USD')
        ON CONFLICT (dedupe_key) DO UPDATE SET updated_at = now()
        RETURNING id INTO _deal;
      ELSE
        UPDATE public.deals SET
          amount_usd = coalesce(amount_usd, nullif(_p->>'amount_usd', '')::numeric),
          round_label = coalesce(round_label, nullif(_p->>'round', '')),
          -- A year-only deal gets the exact date when a later report gives one.
          date_announced = CASE WHEN date_precision = 'year' AND _prec = 'day' THEN _date ELSE date_announced END,
          date_precision = CASE WHEN date_precision = 'year' AND _prec = 'day' THEN 'day' ELSE date_precision END,
          corroborating_url = CASE WHEN source_url <> _url THEN coalesce(corroborating_url, _url) ELSE corroborating_url END,
          updated_at = now()
         WHERE id = _deal;
      END IF;

      FOR x IN SELECT * FROM jsonb_array_elements(_p->'investors') LOOP
        _inv := public.graph_upsert_node('investor', x->>'name', NULL, NULL, NULL, 'deal_radar');
        CONTINUE WHEN _inv IS NULL;
        _ids := _ids || _inv;
        _norms := _norms || public.graph_norm(x->>'name');
        INSERT INTO public.deal_investors (deal_id, investor_id, role)
          VALUES (_deal, _inv, CASE WHEN (x->>'lead')::boolean THEN 'lead' ELSE 'participant' END)
          ON CONFLICT (deal_id, investor_id) DO UPDATE SET
            role = CASE WHEN excluded.role = 'lead' THEN 'lead' WHEN deal_investors.role = 'unknown' THEN excluded.role ELSE deal_investors.role END;
        INSERT INTO public.investor_portfolio (investor_id, company_id, source_url, source_name, evidence, first_seen, last_seen)
          VALUES (_inv, _co, _url, _source, 'press', now(), now())
          ON CONFLICT (investor_id, company_id) DO UPDATE SET last_seen = now();
      END LOOP;
    END IF;
  END IF;

  -- People quoted or named at one of the deal's investors (or at the fund in fund news).
  FOR pp IN SELECT * FROM jsonb_array_elements(coalesce(_p->'people', '[]'::jsonb)) LOOP
    _fnorm := public.graph_norm(pp->>'firm');
    _match := NULL;
    FOR i IN 1 .. coalesce(array_length(_ids, 1), 0) LOOP
      IF _norms[i] = _fnorm OR _norms[i] LIKE _fnorm || ' %' OR _fnorm LIKE _norms[i] || ' %' THEN _match := _ids[i]; EXIT; END IF;
    END LOOP;
    IF _match IS NULL AND _p->'new_fund' IS NOT NULL AND public.graph_norm(_p->'new_fund'->>'firm') = _fnorm THEN
      _match := public.graph_upsert_node('investor', _p->'new_fund'->>'firm', NULL, NULL, NULL, 'deal_radar');
    END IF;
    CONTINUE WHEN _match IS NULL;
    IF public.investor_team_add(_match, pp->>'name', pp->>'title', NULL, NULL,
         jsonb_strip_nulls(jsonb_build_object('kind', 'deal_quote', 'url', _url, 'quote', left(pp->>'quote', 400), 'date', _date, 'company', _cname)),
         CASE WHEN _sector IS NULL THEN '{}'::text[] ELSE ARRAY[_sector] END,
         CASE WHEN _country IS NULL THEN '{}'::text[] ELSE ARRAY[_country] END) IS NOT NULL THEN
      _people := _people + 1;
    END IF;
  END LOOP;

  -- A new fund: money to deploy now.
  IF _p->'new_fund' IS NOT NULL AND nullif(trim(_p->'new_fund'->>'firm'), '') IS NOT NULL THEN
    _inv := public.graph_upsert_node('investor', _p->'new_fund'->>'firm', NULL, NULL, NULL, 'deal_radar');
    IF _inv IS NOT NULL THEN
      INSERT INTO public.fund_news (investor_id, title, amount_usd, url, announced_on)
        VALUES (_inv, coalesce(nullif(_p->'new_fund'->>'name', ''), 'New fund'), nullif(_p->'new_fund'->>'amount_usd', '')::numeric, _url, _date)
        ON CONFLICT (investor_id, url) DO NOTHING;
    END IF;
  END IF;

  RETURN jsonb_build_object('deal_id', _deal, 'investors', coalesce(array_length(_ids, 1), 0), 'people', _people);
END $$;
REVOKE ALL ON FUNCTION public.deal_radar_ingest(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deal_radar_ingest(text, text, jsonb) TO service_role;

-- ── Admin › News sources ─────────────────────────────────────────────────────
-- One page of the list with what Deal Radar got from each site's SME articles.
CREATE OR REPLACE FUNCTION public.admin_news_sources(_kind text DEFAULT NULL, _search text DEFAULT NULL, _offset int DEFAULT 0, _limit int DEFAULT 20)
RETURNS TABLE (domain text, kind text, africa boolean, feed_url text, feed_status text, feed_checked_at timestamptz, active boolean,
               found_via text[], sme_articles int, first_year int, last_year int, example_url text, last_read_at timestamptz,
               last_error text, funding_items int, read int, deals int, unreadable int, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    WITH s AS (
      SELECT n.* FROM public.news_sources n
       WHERE (_kind IS NULL OR _kind = '' OR n.kind = _kind OR (_kind = 'active' AND n.active))
         AND (_search IS NULL OR _search = '' OR n.domain ILIKE '%' || _search || '%')
    ), r AS (
      SELECT f.domain AS d, count(*) FILTER (WHERE r.url IS NOT NULL)::int AS read,
             count(*) FILTER (WHERE r.outcome = 'deal')::int AS deals,
             count(*) FILTER (WHERE r.outcome = 'unreadable')::int AS unreadable
        FROM public.sme_funding_news f LEFT JOIN public.deal_radar_seen r ON r.url = f.url
       GROUP BY f.domain
    )
    SELECT s.domain, s.kind, s.africa, s.feed_url, s.feed_status, s.feed_checked_at, s.active, s.found_via, s.sme_articles,
           s.first_year, s.last_year, s.example_url, s.last_read_at, s.last_error, s.funding_items,
           coalesce(r.read, 0), coalesce(r.deals, 0), coalesce(r.unreadable, 0), count(*) OVER ()
      FROM s LEFT JOIN r ON r.d = s.domain
     ORDER BY s.active DESC, s.sme_articles DESC, s.domain
     OFFSET greatest(_offset, 0) LIMIT least(greatest(_limit, 1), 50);
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_news_sources(text, text, int, int) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_news_sources(text, text, int, int) TO authenticated;

-- Totals for the top of the page.
CREATE OR REPLACE FUNCTION public.admin_news_summary()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'sources', (SELECT count(*) FROM public.news_sources),
    'news', (SELECT count(*) FROM public.news_sources WHERE kind = 'news'),
    'active', (SELECT count(*) FROM public.news_sources WHERE active),
    'unchecked', (SELECT count(*) FROM public.news_sources WHERE kind = 'news' AND feed_status = 'unchecked'),
    'sme_rows', (SELECT count(*) FROM public.sme_funding_news),
    'sme_read', (SELECT count(*) FROM public.sme_funding_news f JOIN public.deal_radar_seen r ON r.url = f.url
                  WHERE r.outcome <> 'unreadable' OR r.tries >= 3),
    'sme_deals', (SELECT count(*) FROM public.sme_funding_news f JOIN public.deal_radar_seen r ON r.url = f.url WHERE r.outcome = 'deal'),
    'sme_last_seen', (SELECT max(last_seen) FROM public.sme_funding_news));
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_news_summary() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_news_summary() TO authenticated;

-- Switch a site's feed on or off, or change its kind. Turning on needs a feed address.
CREATE OR REPLACE FUNCTION public.admin_set_news_source(_domain text, _kind text DEFAULT NULL, _active boolean DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _row public.news_sources;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO _row FROM public.news_sources WHERE domain = _domain;
  IF NOT FOUND THEN RAISE EXCEPTION 'No such source' USING ERRCODE = '22023'; END IF;
  IF _active IS TRUE AND _row.feed_url IS NULL THEN
    RAISE EXCEPTION 'This site has no working feed yet, so there is nothing to read daily' USING ERRCODE = '22023';
  END IF;
  UPDATE public.news_sources SET
    kind = coalesce(_kind, kind),
    -- A site moved to "news" gets its feed looked for at the next check.
    feed_status = CASE WHEN _kind = 'news' AND kind <> 'news' AND feed_url IS NULL THEN 'unchecked'
                       WHEN _kind IS NOT NULL AND _kind <> 'news' AND feed_url IS NULL THEN 'skipped' ELSE feed_status END,
    active = CASE WHEN _kind IS NOT NULL AND _kind <> 'news' THEN false ELSE coalesce(_active, active) END,
    found_via = CASE WHEN 'admin' = ANY (found_via) THEN found_via ELSE found_via || 'admin'::text END
   WHERE domain = _domain;
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_set_news_source(text, text, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_news_source(text, text, boolean) TO authenticated;

-- ── Schedules: the SME list every 3 hours, feed checks daily ─────────────────
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL THEN
    RAISE NOTICE 'news-source schedules skipped: pg_cron/pg_net/vault not available';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-radar-sme') THEN PERFORM cron.unschedule('deal-radar-sme'); END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-radar-feeds') THEN PERFORM cron.unschedule('deal-radar-feeds'); END IF;
  -- New rows on the SME list, and its older articles 20 at a time until all are read.
  PERFORM cron.schedule('deal-radar-sme', '29 */3 * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/deal-radar',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{"action":"sme","limit":20}'::jsonb,
      timeout_milliseconds := 150000);
  $job$);
  -- News sites without a known feed: look for one (failed checks are retried weekly).
  PERFORM cron.schedule('deal-radar-feeds', '11 4 * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/deal-radar',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{"action":"feeds","limit":30}'::jsonb,
      timeout_milliseconds := 150000);
  $job$);
END
$outer$;
