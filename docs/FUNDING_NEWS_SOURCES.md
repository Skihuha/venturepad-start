# Funding-news sources

*Marked 2026-12-19 from [SME Support Centre's funding news list](https://sme-supportcentre.com/funding-news/).*

The SME Support Centre list holds 925 African funding rounds (2021 to 2026). Each row gives the
funder, the company, its stage, the amount, the year and a link to the article that reported it.
Those links point to 284 sites. When this list was made, only 5 of the 925 articles were in our
`deals` table, which held 408 deals in all.

## How it runs

| What | Where | When |
|---|---|---|
| Every row of the SME list, kept and refreshed | `sme_funding_news`, deal-radar `{"action":"sme"}` | Every 3 hours (`deal-radar-sme`), 20 unread articles a run, newest first |
| Every site below, with its kind, counts and feed | `news_sources` | Counts refreshed after each SME read (`news_sources_from_sme`) |
| Each article read for the deal, every investor, who led and people quoted | deal-radar `readAll` → `deal_radar_ingest` | Same run. An article that's gone (the site says no, or the third try fails) is read from the SME entry instead; the deal then keeps only its year (`date_precision = 'year'`), and a later report with a full date fills it in |
| Feeds looked for on news sites (`/feed/`, `/rss`, …) | deal-radar `{"action":"feeds"}` | Daily (`deal-radar-feeds`), 30 sites a run; no feed found: looked at again in 30 days, no answer: in 7 |
| News sites with a working feed read for new funding headlines | deal-radar `{"action":"run"}` | Daily (`deal-radar-daily`). A feed is switched on when the site carried 2+ SME deals or one since last year |
| The list, totals, sorting a site and switching its feed on or off | Admin › News sources (`AdminNewsSources.tsx`) | Any time; admin changes are logged |

Only news outlets get feed checks. Company, investor, wire and database pages are kept as
sources of the articles already on the list. New sites that appear on the SME list arrive
"not sorted yet": their feed is still looked for, but an admin decides whether they are news.

The kinds below were sorted by hand from the domains. Feed status isn't shown because the
first feed checks run on the server after deploy; Admin › News sources shows the live state.

## News outlets (171)

| Site | On the SME list | Years | Notes |
|---|---:|---|---|
| techcrunch.com | 70 | 2021–2026 | global: Africa headlines only |
| dabafinance.com | 42 | 2023–2026 |  |
| incubees.com | 34 | 2021–2026 |  |
| techmoran.com | 33 | 2021–2026 |  |
| wamda.com | 25 | 2021–2026 | global: Africa headlines only |
| techpoint.africa | 24 | 2021–2025 | Deal Radar feed before this list |
| afrikanheroes.com | 23 | 2021–2024 |  |
| disrupt-africa.com | 23 | 2021 | Deal Radar feed before this list |
| techinafrica.com | 22 | 2021–2026 |  |
| africaprivateequitynews.com | 17 | 2024–2026 |  |
| ventureburn.com | 17 | 2021–2025 |  |
| kenyanwallstreet.com | 16 | 2021–2026 |  |
| techcabal.com | 16 | 2021–2026 | Deal Radar feed before this list |
| techbuild.africa | 15 | 2021–2026 | Deal Radar feed before this list |
| ceobusinessafrica.com | 14 | 2021–2022 |  |
| menabytes.com | 14 | 2021–2025 | global: Africa headlines only |
| weetracker.com | 14 | 2021–2026 | Deal Radar feed before this list |
| launchbaseafrica.com | 13 | 2024–2026 | Deal Radar feed before this list |
| waya.media | 12 | 2021–2025 |  |
| africabusinesscommunities.com | 11 | 2021–2026 |  |
| innovation-village.com | 11 | 2022–2026 |  |
| techgistafrica.com | 11 | 2021–2023 |  |
| cioafrica.co | 10 | 2022–2026 |  |
| empowerafrica.com | 10 | 2023–2026 |  |
| startupresearcher.com | 9 | 2025–2026 |  |
| benjamindada.com | 8 | 2022–2024 | Deal Radar feed before this list |
| technext24.com | 8 | 2023–2026 |  |
| techtrendske.co.ke | 8 | 2021–2024 |  |
| techloy.com | 7 | 2022–2023 |  |
| africa.businessinsider.com | 6 | 2021–2026 |  |
| magnitt.com | 6 | 2021–2022 | global: Africa headlines only |
| techmoonshot.com | 6 | 2024–2025 |  |
| technext.ng | 6 | 2021–2022 |  |
| techtrends.africa | 6 | 2021–2022 |  |
| appsafrica.com | 5 | 2021–2026 |  |
| enrich.africa | 5 | 2022–2023 |  |
| explode.africa | 5 | 2021–2022 |  |
| finsmes.com | 5 | 2021–2026 | global: Africa headlines only |
| lucidityinsights.com | 5 | 2023–2025 |  |
| zawya.com | 5 | 2022–2025 | global: Africa headlines only |
| au-startups.com | 4 | 2026 |  |
| dailynewsegypt.com | 4 | 2022 |  |
| furtherafrica.com | 4 | 2021–2023 |  |
| itweb.co.za | 4 | 2022–2024 |  |
| techarena.co.ke | 4 | 2025–2026 |  |
| thepaypers.com | 4 | 2023–2024 | global: Africa headlines only |
| africaglobalfunds.com | 3 | 2022–2026 |  |
| african-startups.com | 3 | 2026 |  |
| arabnews.com | 3 | 2022 | global: Africa headlines only |
| bitcoinke.io | 3 | 2024 |  |
| businessdailyafrica.com | 3 | 2024–2025 |  |
| cdpinstitute.org | 3 | 2022–2023 | global: Africa headlines only |
| en.incarabia.com | 3 | 2024–2026 | global: Africa headlines only |
| fintech.global | 3 | 2023–2025 | global: Africa headlines only |
| fintechfutures.com | 3 | 2023–2026 | global: Africa headlines only |
| healthcareafrica.info | 3 | 2021–2023 |  |
| nextbillion.net | 3 | 2023–2026 | global: Africa headlines only |
| ripplesnigeria.com | 3 | 2021–2022 |  |
| tech-ish.com | 3 | 2021 |  |
| techafricanews.com | 3 | 2025 |  |
| techcityng.com | 3 | 2022 |  |
| techpression.com | 3 | 2025–2026 |  |
| thefounder.africa | 3 | 2023–2024 |  |
| wazoplus.com | 3 | 2023–2024 |  |
| africaceovoices.com | 2 | 2024 |  |
| capitalfm.co.ke | 2 | 2022–2024 |  |
| citizen.digital | 2 | 2024 |  |
| edtechreview.in | 2 | 2021–2022 | global: Africa headlines only |
| en.arageek.com | 2 | 2025–2026 | global: Africa headlines only |
| enews.com.ng | 2 | 2022 |  |
| entarabi.com | 2 | 2024 | global: Africa headlines only |
| ffnews.com | 2 | 2026 | global: Africa headlines only |
| financialit.net | 2 | 2023 | global: Africa headlines only |
| forbesmiddleeast.com | 2 | 2022–2024 | global: Africa headlines only |
| igrownews.com | 2 | 2024 |  |
| logisticsbusinessafrica.co.za | 2 | 2024–2025 |  |
| media.getfundedafrica.com | 2 | 2023–2024 |  |
| msmeafricaonline.com | 2 | 2024–2025 |  |
| panfinance.net | 2 | 2022–2023 | global: Africa headlines only |
| shega.co | 2 | 2024 |  |
| techbooky.com | 2 | 2022–2026 |  |
| techeconomy.ng | 2 | 2022–2023 |  |
| techfinancials.co.za | 2 | 2022–2025 |  |
| techfundingnews.com | 2 | 2022–2023 | global: Africa headlines only |
| techlabari.com | 2 | 2025–2026 |  |
| techparley.com | 2 | 2025–2026 |  |
| theouut.com | 2 | 2021 | global: Africa headlines only |
| 1africafocus.com | 1 | 2022 |  |
| addisinsight.net | 1 | 2023 |  |
| africa.dailynewsegypt.com | 1 | 2026 |  |
| africabusiness.com | 1 | 2023 |  |
| africaincmag.com | 1 | 2021 |  |
| african.business | 1 | 2022 |  |
| africanews.com | 1 | 2021 |  |
| afritechnews.com | 1 | 2021 |  |
| afrotech.com | 1 | 2024 |  |
| agrifocusafrica.com | 1 | 2026 |  |
| akahinews.org | 1 | 2023 |  |
| allafrica.com | 1 | 2025 |  |
| bebeez.eu | 1 | 2025 | global: Africa headlines only |
| biometricupdate.com | 1 | 2025 | global: Africa headlines only |
| bizpreneurme.com | 1 | 2022 | global: Africa headlines only |
| blockbuild.africa | 1 | 2021 |  |
| brandspurng.com | 1 | 2021 |  |
| businesselitesafrica.com | 1 | 2022 |  |
| businesslive.co.za | 1 | 2021 |  |
| carbonherald.com | 1 | 2024 | global: Africa headlines only |
| ciolook.com | 1 | 2024 | global: Africa headlines only |
| ecofinagency.com | 1 | 2025 |  |
| edbuild.africa | 1 | 2021 |  |
| edgemiddleeast.com | 1 | 2024 | global: Africa headlines only |
| emergingbrandafrica.com | 1 | 2024 |  |
| energy.economictimes.indiatimes.com | 1 | 2024 | global: Africa headlines only |
| enterprise.news | 1 | 2024 |  |
| entrepreneur.com | 1 | 2024 | global: Africa headlines only |
| farmersreviewafrica.com | 1 | 2023 |  |
| fintechmagazine.africa | 1 | 2025 |  |
| fintechnews.ae | 1 | 2025 | global: Africa headlines only |
| fintechnews.africa | 1 | 2025 |  |
| fintechweekly.com | 1 | 2025 | global: Africa headlines only |
| foodbusinessafrica.com | 1 | 2022 |  |
| forkast.news | 1 | 2021 | global: Africa headlines only |
| fwdstart.me | 1 | 2026 | global: Africa headlines only |
| ghanamma.com | 1 | 2022 |  |
| guardian.ng | 1 | 2023 |  |
| halaltimes.com | 1 | 2024 | global: Africa headlines only |
| hapakenya.com | 1 | 2024 |  |
| healthcaremea.com | 1 | 2026 | global: Africa headlines only |
| impactalpha.com | 1 | 2024 | global: Africa headlines only |
| invest-gate.me | 1 | 2024 | global: Africa headlines only |
| investinag.com | 1 | 2026 |  |
| itnewsafrica.com | 1 | 2025 | Deal Radar feed before this list |
| itweb.africa | 1 | 2023 |  |
| just-food.com | 1 | 2024 | global: Africa headlines only |
| latestnews.ng | 1 | 2021 |  |
| logupdateafrica.com | 1 | 2024 |  |
| meatechwatch.com | 1 | 2024 | global: Africa headlines only |
| mena.news | 1 | 2021 | global: Africa headlines only |
| mercomcapital.com | 1 | 2026 | global: Africa headlines only |
| moroccoworldnews.com | 1 | 2023 |  |
| myjoyonline.com | 1 | 2025 |  |
| nairametrics.com | 1 | 2024 | Deal Radar feed before this list; global: Africa headlines only |
| naturenews.africa | 1 | 2024 |  |
| paris50degres.fr | 1 | 2024 | global: Africa headlines only |
| premiumtimesng.com | 1 | 2021 |  |
| pymnts.com | 1 | 2021 | global: Africa headlines only |
| regtechafrica.com | 1 | 2022 |  |
| siliconafrica.org | 1 | 2024 |  |
| standardmedia.co.ke | 1 | 2023 |  |
| startuplagos.net | 1 | 2024 |  |
| stears.co | 1 | 2024 |  |
| sun-connect-news.org | 1 | 2021 |  |
| tech-space.africa | 1 | 2022 |  |
| techbooth.africa | 1 | 2024 |  |
| techjournal.co.ke | 1 | 2024 |  |
| techspace.africa | 1 | 2025 |  |
| techwithafrica.com | 1 | 2022 |  |
| tekedia.com | 1 | 2023 |  |
| the-star.co.ke | 1 | 2024 |  |
| thebftonline.com | 1 | 2024 |  |
| thecapitalquest.com | 1 | 2021 |  |
| thecondia.com | 1 | 2024 | Deal Radar feed before this list |
| thekenyatimes.com | 1 | 2026 |  |
| thenationalnews.com | 1 | 2022 | global: Africa headlines only |
| thenextafrica.com | 1 | 2026 |  |
| thesaasnews.com | 1 | 2025 | global: Africa headlines only |
| thesharpdaily.com | 1 | 2024 |  |
| thestartupscene.me | 1 | 2022 | global: Africa headlines only |
| todayafrica.co | 1 | 2024 |  |
| wearetech.africa | 1 | 2026 |  |
| news.crunchbase.com | 0 |  | Deal Radar feed before this list; global: Africa headlines only |

## Investors, DFIs and programmes (23)

| Site | On the SME list | Years | Notes |
|---|---:|---|---|
| 216capital.vc | 1 | 2023 |  |
| africagrowthfund.org | 1 | 2023 |  |
| agilecapital.co.za | 1 | 2021 |  |
| alitheiaidf.com | 1 | 2024 |  |
| chanzuckerberg.com | 1 | 2022 |  |
| egyptinnovate.com | 1 | 2022 |  |
| fmo.nl | 1 | 2024 |  |
| fsdafrica.org | 1 | 2023 |  |
| goodwell.nl | 1 | 2024 |  |
| ifc.org | 1 | 2025 |  |
| incofin.com | 1 | 2024 |  |
| jobtechalliance.com | 1 | 2026 |  |
| nairobigarage.com | 1 | 2022 |  |
| pidg.org | 1 | 2026 |  |
| proparco.fr | 1 | 2026 |  |
| redimensioncapital.com | 1 | 2025 |  |
| renewcapital.com | 1 | 2024 |  |
| seedstars.com | 1 | 2021 |  |
| strathmore.edu | 1 | 2021 |  |
| thecatalystfund.com | 1 | 2024 |  |
| untapped-global.com | 1 | 2024 |  |
| vefund.io | 1 | 2024 |  |
| villgroafrica.org | 1 | 2021 |  |

## Company sites (the startup's own announcement) (58)

| Site | On the SME list | Years | Notes |
|---|---:|---|---|
| yellowcard.io | 2 | 2022–2026 |  |
| 3farmate.com | 1 | 2023 |  |
| aboki.africa | 1 | 2021 |  |
| afcacia.io | 1 | 2024 |  |
| amaka.studio | 1 | 2024 |  |
| apis.pe | 1 | 2021 |  |
| aptantech.com | 1 | 2024 |  |
| basi-go.com | 1 | 2022 |  |
| bexel.io | 1 | 2021 |  |
| blinkapp.net | 1 | 2021 |  |
| blog.autochek.africa | 1 | 2021 |  |
| blog.marketforce360.com | 1 | 2022 |  |
| blog.rulebase.co | 1 | 2025 |  |
| blog.valr.com | 1 | 2022 |  |
| burnstoves.com | 1 | 2024 |  |
| busha.co | 1 | 2021 |  |
| cfaogroup.com | 1 | 2023 |  |
| curacel.co | 1 | 2021 |  |
| digitalpennyvest.com | 1 | 2023 |  |
| dlight.com | 1 | 2024 |  |
| energy-box.com | 1 | 2024 |  |
| estateintel.com | 1 | 2022 |  |
| farmerline.co | 1 | 2022 |  |
| flutterwave.com | 1 | 2026 |  |
| getreliancehealth.com | 1 | 2022 |  |
| go.hyperdev.com | 1 | 2026 |  |
| instadeep.com | 1 | 2022 |  |
| kiweapp.com | 1 | 2021 |  |
| kwara.com | 1 | 2021 |  |
| lablabee.com | 1 | 2024 |  |
| leadsontrees.com | 1 | 2024 |  |
| leasesurance.co | 1 | 2023 |  |
| morebranches.com | 1 | 2022 |  |
| nestcoin.com | 1 | 2022 |  |
| oko.finance | 1 | 2021 |  |
| omnisient.com | 1 | 2024 |  |
| opibus.se | 1 | 2021 |  |
| rabbitmart.com | 1 | 2021 |  |
| refiant.ai | 1 | 2026 |  |
| reviopay.com | 1 | 2023 |  |
| rockethealth.africa | 1 | 2022 |  |
| root.co.za | 1 | 2021 |  |
| rootplatform.com | 1 | 2023 |  |
| runningafrica.com | 1 | 2022 |  |
| seamlesshr.com | 1 | 2022 |  |
| shambapride.com | 1 | 2021 |  |
| spironet.com | 1 | 2026 |  |
| stellar.org | 1 | 2021 |  |
| sunking.com | 1 | 2025 |  |
| synapse-analytics.io | 1 | 2026 |  |
| tallorderpos.com | 1 | 2022 |  |
| tespire.tech | 1 | 2025 |  |
| tizeti.com | 1 | 2023 |  |
| twiga.com | 1 | 2021 |  |
| vendease.com | 1 | 2021 |  |
| wamly.io | 1 | 2022 |  |
| waslabrowser.com | 1 | 2022 |  |
| wattnow.io | 1 | 2022 |  |

## Press release wires (3)

| Site | On the SME list | Years | Notes |
|---|---:|---|---|
| businesswire.com | 2 | 2025–2026 |  |
| africa-newsroom.com | 1 | 2024 |  |
| prnewswire.com | 1 | 2024 |  |

## Deal databases (3)

| Site | On the SME list | Years | Notes |
|---|---:|---|---|
| dealroom.co | 2 | 2026 |  |
| app.dealroom.co | 1 | 2026 |  |
| insights.voxcroft.com | 1 | 2021 |  |

## Social posts (3)

| Site | On the SME list | Years | Notes |
|---|---:|---|---|
| linkedin.com | 3 | 2024–2025 |  |
| medium.com | 1 | 2023 |  |
| nalateam.notion.site | 1 | 2022 |  |

## Republishers and aggregators (17)

| Site | On the SME list | Years | Notes |
|---|---:|---|---|
| flipboard.com | 2 | 2022 |  |
| contentkrush.com | 1 | 2021 |  |
| finance.yahoo.com | 1 | 2025 |  |
| financialfortunemedia.com | 1 | 2024 |  |
| fooshya.com | 1 | 2022 |  |
| fox40.com | 1 | 2024 |  |
| getstartup.news | 1 | 2022 |  |
| ground.news | 1 | 2024 |  |
| hitechglitz.com | 1 | 2022 |  |
| khartsyzsk.com | 1 | 2022 |  |
| member.fintech.global | 1 | 2022 |  |
| newstral.com | 1 | 2023 |  |
| techbignews.com | 1 | 2022 |  |
| teckexperts.com | 1 | 2022 |  |
| traviscountynewsonline.com | 1 | 2022 |  |
| trendtype.com | 1 | 2021 |  |
| usanewsbox.com | 1 | 2022 |  |

## Short links (2)

| Site | On the SME list | Years | Notes |
|---|---:|---|---|
| bit.ly | 1 | 2023 |  |
| tinyurl.com | 1 | 2026 |  |

## Other (5)

| Site | On the SME list | Years | Notes |
|---|---:|---|---|
| startuprise.org | 2 | 2024 |  |
| af.net | 1 | 2026 |  |
| renewelec.org | 1 | 2026 |  |
| solarfinanced.africa | 1 | 2025 |  |
| theinnovationspark.com | 1 | 2024 |  |
