import asyncio
import json
import logging

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import func
from typing import Optional

from app.database import get_db, AsyncSessionLocal
from app.auth import optional_user, get_current_user
from app.models.listings import InvestorListing
from app.models.users import FounderProfile
from app.models.crm import FounderICP
from app.services.llm_service import llm_service
from app.services.market_intel_matching import compute_overlap_score

logger = logging.getLogger(__name__)

router = APIRouter()

# ── Comprehensive static fallback investor database ───────────────────────────
# Used when DB is empty. Admin can seed the DB from admin panel.
STATIC_INVESTORS = [
  # ── VCs ──────────────────────────────────────────────────────────────────
  {"id":"s1","name":"Partech Africa","organization":"Partech Partners","category":"vcs","description":"Pan-African venture fund investing in fast-growing tech companies. Backed by Partech's global network with a dedicated Africa team in Dakar and Nairobi.","amount_display":"$500K – $10M","stage_focus":["Seed","Series A","Series B"],"sector_focus_json":["Fintech","Healthtech","Logistics","SaaS"],"geography_focus":["Pan-Africa"],"founder_type_focus":["for_profit"],"contact_name":"Tidjane Dème","contact_title":"General Partner","contact_email":"africa@partechpartners.com","linkedin_url":"https://www.linkedin.com/in/tidjane-deme/","website":"https://partechpartners.com/africa/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Wave","sector":"Fintech"},{"name":"TradeDepot","sector":"B2B Commerce"},{"name":"Yoco","sector":"Payments"}]},
  {"id":"s2","name":"TLcom Capital","organization":"TLcom Capital","category":"vcs","description":"Africa-focused VC firm backing bold entrepreneurs building technology-led businesses solving real problems across the continent.","amount_display":"$500K – $15M","stage_focus":["Seed","Series A"],"sector_focus_json":["Fintech","Logistics","SaaS","E-commerce"],"geography_focus":["Nigeria","Kenya","Pan-Africa"],"founder_type_focus":["for_profit"],"contact_name":"Omobola Johnson","contact_title":"Senior Partner","contact_email":"info@tlcomcapital.com","linkedin_url":"https://www.linkedin.com/in/omobola-johnson/","website":"https://tlcomcapital.com/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Andela","sector":"Talent"},{"name":"Twiga Foods","sector":"Agritech"},{"name":"ILARA Health","sector":"Healthtech"}]},
  {"id":"s3","name":"Future Africa","organization":"Future Africa","category":"vcs","description":"Ecosystem builder and investor backing African founders from day one. Runs a co-investment syndicate and provides founder community, tools, and global networks.","amount_display":"$50K – $500K","stage_focus":["Pre-Seed","Seed"],"sector_focus_json":["Fintech","Healthtech","Climate","SaaS"],"geography_focus":["Pan-Africa"],"founder_type_focus":["for_profit"],"contact_name":"Iyinoluwa Aboyeji","contact_title":"General Partner","contact_email":"invest@future.africa","linkedin_url":"https://www.linkedin.com/in/aboyeji/","website":"https://future.africa/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Cowrywise","sector":"Fintech"},{"name":"54gene","sector":"Genomics"},{"name":"Mono","sector":"Open Banking"}]},
  {"id":"s4","name":"Novastar Ventures","organization":"Novastar Ventures","category":"vcs","description":"Pan-African investor building businesses that improve livelihoods at scale. Focus on sectors that underserve low- and middle-income consumers.","amount_display":"$1M – $7M","stage_focus":["Seed","Series A"],"sector_focus_json":["Agritech","Healthtech","Edtech","Financial Services"],"geography_focus":["East Africa","West Africa"],"founder_type_focus":["for_profit"],"contact_name":"Steve Beck","contact_title":"Managing Partner","contact_email":"info@novastarventures.com","linkedin_url":"https://www.linkedin.com/company/novastar-ventures/","website":"https://novastarventures.com/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Apollo Agriculture","sector":"Agritech"},{"name":"Pula","sector":"Insurtech"},{"name":"Autochek","sector":"Mobility"}]},
  {"id":"s5","name":"Norrsken22","organization":"Norrsken Foundation","category":"vcs","description":"Africa-focused fund investing at Series A in tech companies that generate profit AND solve major global challenges. $200M fund backed by Spotify's Daniel Ek.","amount_display":"$2M – $20M","stage_focus":["Series A","Series B"],"sector_focus_json":["Fintech","Climate","Healthtech","SaaS"],"geography_focus":["Pan-Africa"],"founder_type_focus":["for_profit"],"contact_name":"Natalie Kolbe","contact_title":"Partner","contact_email":"africa@norrsken.org","linkedin_url":"https://www.linkedin.com/company/norrsken22/","website":"https://norrsken22.com/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Numida","sector":"SME Finance"},{"name":"Turaco","sector":"Insurtech"},{"name":"Sevi","sector":"BNPL"}]},
  {"id":"s6","name":"Ingressive Capital","organization":"Ingressive Capital","category":"vcs","description":"Nigeria-focused micro VC backing early-stage founders building technology companies. Emphasis on founders with deep domain expertise.","amount_display":"$50K – $300K","stage_focus":["Pre-Seed","Seed"],"sector_focus_json":["Fintech","SaaS","E-commerce","Logistics"],"geography_focus":["Nigeria","West Africa"],"founder_type_focus":["for_profit"],"contact_name":"Maya Horgan Famodu","contact_title":"Founding Partner","contact_email":"pitch@ingressive.com","linkedin_url":"https://www.linkedin.com/in/mayahoganfamodu/","website":"https://ingressive.com/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Shuttlers","sector":"Mobility"},{"name":"Aza Finance","sector":"Fintech"},{"name":"Vendease","sector":"B2B"}]},
  {"id":"s7","name":"Flourish Ventures","organization":"Flourish Ventures","category":"vcs","description":"Global fintech impact fund investing in breakthrough financial technologies that advance economic health for underserved people worldwide.","amount_display":"$1M – $10M","stage_focus":["Seed","Series A"],"sector_focus_json":["Fintech","Insurtech","Savings & Credit"],"geography_focus":["Global","Sub-Saharan Africa"],"founder_type_focus":["for_profit"],"contact_name":"Arjuna Costa","contact_title":"Partner","contact_email":"info@flourishventures.com","linkedin_url":"https://www.linkedin.com/in/arjunacosta/","website":"https://flourishventures.com/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"OPay","sector":"Payments"},{"name":"Jumo","sector":"Credit"},{"name":"Tala","sector":"Lending"}]},
  {"id":"s8","name":"Knife Capital","organization":"Knife Capital","category":"vcs","description":"South Africa's leading growth-stage VC backing scalable technology companies with product-market fit across Southern and East Africa.","amount_display":"$1M – $8M","stage_focus":["Series A","Series B"],"sector_focus_json":["Fintech","SaaS","Healthcare","Logistics"],"geography_focus":["South Africa","East Africa"],"founder_type_focus":["for_profit"],"contact_name":"Keet van Zyl","contact_title":"Partner","contact_email":"info@knifecap.com","linkedin_url":"https://www.linkedin.com/in/keetvanzyl/","website":"https://knifecap.com/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Aerobotics","sector":"Agritech AI"},{"name":"Lumkani","sector":"Insurtech"},{"name":"DataProphet","sector":"Industrial AI"}]},
  {"id":"s9","name":"Kepple Africa Ventures","organization":"Kepple Africa","category":"vcs","description":"Japanese-backed VC investing in African tech startups at pre-seed and seed stage. Active in 20+ African countries with a focus on fintech and B2B SaaS.","amount_display":"$50K – $500K","stage_focus":["Pre-Seed","Seed"],"sector_focus_json":["Fintech","SaaS","E-commerce","Logistics"],"geography_focus":["Pan-Africa"],"founder_type_focus":["for_profit"],"contact_name":"Ryosuke Yamamoto","contact_title":"Managing Partner","contact_email":"pitch@kepple-africa.com","linkedin_url":"https://www.linkedin.com/company/kepple-africa-ventures/","website":"https://kepple-africa.com/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Carry1st","sector":"Gaming"},{"name":"Payday","sector":"Fintech"},{"name":"Bumpa","sector":"Commerce"}]},
  # ── Hidden Gem VCs ──────────────────────────────────────────────────────
  {"id":"s10","name":"Greenhouse Capital","organization":"Greenhouse Capital","category":"vcs","description":"East Africa-focused seed fund run by operators. Writes $100K–$500K checks to B2B SaaS and infrastructure plays often overlooked by larger funds. Known for founder-friendly terms.","amount_display":"$100K – $500K","stage_focus":["Pre-Seed","Seed"],"sector_focus_json":["SaaS","Fintech","B2B Tech"],"geography_focus":["Kenya","Uganda","Tanzania","Rwanda"],"founder_type_focus":["for_profit"],"contact_name":"Ory Okolloh","contact_title":"Partner","contact_email":"invest@greenhouse.capital","linkedin_url":"https://www.linkedin.com/company/greenhouse-capital/","website":"https://greenhouse.capital/","ai_verified":True,"hidden_gem":True,"portfolio_companies":[{"name":"Africa's Talking","sector":"APIs"},{"name":"iProcure","sector":"Agri B2B"},{"name":"Sendy","sector":"Logistics"}]},
  {"id":"s11","name":"Microtraction","organization":"Microtraction","category":"vcs","description":"Nigeria's original micro-VC. Writes $15K–$65K checks to pre-traction founders in their very earliest days. No BS process - decision in 2 weeks. Founded by Yele Bademosi.","amount_display":"$15K – $65K","stage_focus":["Pre-Seed"],"sector_focus_json":["Fintech","SaaS","Healthtech","Edtech"],"geography_focus":["Nigeria","West Africa"],"founder_type_focus":["for_profit"],"contact_name":"Yele Bademosi","contact_title":"Founding Partner","contact_email":"hello@microtraction.com","linkedin_url":"https://www.linkedin.com/company/microtraction/","website":"https://microtraction.com/","ai_verified":True,"hidden_gem":True,"portfolio_companies":[{"name":"Paystack","sector":"Payments"},{"name":"Kudi","sector":"Fintech"},{"name":"PiggyVest","sector":"Savings"}]},
  {"id":"s12","name":"Rally Cap Ventures","organization":"Rally Cap","category":"vcs","description":"Emerging markets micro-VC backing pre-seed companies across Africa and Southeast Asia. $25K–$150K checks. Specialises in founders building for underserved populations.","amount_display":"$25K – $150K","stage_focus":["Pre-Seed","Seed"],"sector_focus_json":["Fintech","Healthtech","Climate","Edtech"],"geography_focus":["West Africa","East Africa","Southeast Asia"],"founder_type_focus":["for_profit"],"contact_name":"Nneka Eze","contact_title":"General Partner","contact_email":"pitch@rallycap.vc","linkedin_url":"https://www.linkedin.com/company/rally-cap-ventures/","website":"https://rallycap.vc/","ai_verified":True,"hidden_gem":True,"portfolio_companies":[{"name":"Kwara","sector":"Credit Unions"},{"name":"Norebase","sector":"Legal Tech"},{"name":"Bloc","sector":"Banking API"}]},
  {"id":"s13","name":"AAIC Investment","organization":"AAIC","category":"vcs","description":"Japan-Africa focused VC with specific mandates in healthcare and agribusiness. Writes $200K–$2M. Less competition than traditional Africa VCs - actively seeking deals in francophone Africa.","amount_display":"$200K – $2M","stage_focus":["Seed","Series A"],"sector_focus_json":["Healthtech","Agritech","Clean Energy"],"geography_focus":["West Africa","East Africa","Francophone Africa"],"founder_type_focus":["for_profit"],"contact_name":"Ryuichi Kokubu","contact_title":"Managing Director","contact_email":"africa@aaic.co.jp","linkedin_url":"https://www.linkedin.com/company/aaic/","website":"https://aaic.co.jp/","ai_verified":True,"hidden_gem":True,"portfolio_companies":[{"name":"Zipline","sector":"Drone Delivery"},{"name":"mPharma","sector":"Pharma"},{"name":"MedAfrica","sector":"Healthtech"}]},
  {"id":"s14","name":"Savannah Fund","organization":"Savannah Fund","category":"vcs","description":"East Africa seed fund backing B2B tech startups. $25K–$500K. Particularly strong network in Kenya and Ethiopia. Known for rolling admissions - apply any time.","amount_display":"$25K – $500K","stage_focus":["Pre-Seed","Seed"],"sector_focus_json":["SaaS","Fintech","Logistics","B2B"],"geography_focus":["Kenya","Ethiopia","East Africa"],"founder_type_focus":["for_profit"],"contact_name":"Mbwana Alliy","contact_title":"Managing Partner","contact_email":"pitch@savannah.vc","linkedin_url":"https://www.linkedin.com/company/savannah-fund/","website":"https://savannah.vc/","ai_verified":True,"hidden_gem":True,"portfolio_companies":[{"name":"Synacor","sector":"Tech"},{"name":"Screenable","sector":"HR Tech"},{"name":"iPay Africa","sector":"Payments"}]},
  {"id":"s15","name":"Consonance Investment Managers","organization":"Consonance","category":"vcs","description":"Lagos-based growth equity firm focused on Nigeria and West Africa. Invests in healthcare, financial services, and consumer technology businesses.","amount_display":"$2M – $15M","stage_focus":["Series A","Series B"],"sector_focus_json":["Healthtech","Fintech","Consumer"],"geography_focus":["Nigeria","West Africa"],"founder_type_focus":["for_profit"],"contact_name":"Mitchell Elegbe","contact_title":"Partner","contact_email":"info@consonanceinvestment.com","linkedin_url":"https://www.linkedin.com/company/consonance-investment-managers/","website":"https://consonanceinvestment.com/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Interswitch","sector":"Payments"},{"name":"LifeBank","sector":"Blood Supply"},{"name":"CcHub","sector":"Innovation"}]},
  # ── Accelerators ───────────────────────────────────────────────────────
  {"id":"s16","name":"Y Combinator","organization":"Y Combinator","category":"accelerators","description":"World's top startup accelerator. Provides $500K in funding, 3-month program, and access to the most powerful founder network on the planet. Actively seeks African founders.","amount_display":"$500K","stage_focus":["Pre-Seed","Seed"],"sector_focus_json":["All Sectors"],"geography_focus":["Global"],"founder_type_focus":["for_profit"],"contact_name":"YC Africa Team","contact_title":"Partner","contact_email":"admissions@ycombinator.com","linkedin_url":"https://www.linkedin.com/company/y-combinator/","website":"https://www.ycombinator.com/apply","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Stripe","sector":"Payments"},{"name":"Airbnb","sector":"Travel"},{"name":"Chipper Cash","sector":"Fintech"}]},
  {"id":"s17","name":"Antler Africa","organization":"Antler","category":"accelerators","description":"Global early-stage VC and company builder with hubs in Nairobi and Lagos. Brings together exceptional co-founders and invests from day zero.","amount_display":"$100K – $250K","stage_focus":["Pre-Seed"],"sector_focus_json":["All Sectors"],"geography_focus":["Kenya","Nigeria","Pan-Africa"],"founder_type_focus":["for_profit"],"contact_name":"Christo Davel","contact_title":"Partner, Africa","contact_email":"africa@antler.co","linkedin_url":"https://www.linkedin.com/company/antler/","website":"https://www.antler.co/location/nairobi","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Mzalendo","sector":"Civic Tech"},{"name":"Symbiosis","sector":"Climate"},{"name":"Housemaster","sector":"PropTech"}]},
  {"id":"s18","name":"Founders Factory Africa","organization":"Founders Factory","category":"accelerators","description":"Nairobi-based accelerator backed by global corporates. Provides $50K, intensive 6-month program, and corporate partnership access across Africa.","amount_display":"$50K + in-kind","stage_focus":["Seed"],"sector_focus_json":["Fintech","Agritech","Healthtech","Climate"],"geography_focus":["Kenya","East Africa","Pan-Africa"],"founder_type_focus":["for_profit"],"contact_name":"Victoria van Lennep","contact_title":"Managing Partner","contact_email":"apply@foundersfactoryafrica.com","linkedin_url":"https://www.linkedin.com/company/founders-factory-africa/","website":"https://foundersfactoryafrica.com/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Zofi Cash","sector":"Fintech"},{"name":"Nuvoni","sector":"Climate"},{"name":"Innvoteg","sector":"Agritech"}]},
  {"id":"s19","name":"Techstars Africa","organization":"Techstars","category":"accelerators","description":"World-class 3-month accelerator with Africa-specific programs. $120K investment, deep mentor network, and global alumni community of 3,500+ companies.","amount_display":"$120K","stage_focus":["Seed"],"sector_focus_json":["All Sectors"],"geography_focus":["Pan-Africa","Global"],"founder_type_focus":["for_profit"],"contact_name":"Africa Program Team","contact_title":"Managing Director","contact_email":"africa@techstars.com","linkedin_url":"https://www.linkedin.com/company/techstars/","website":"https://www.techstars.com/accelerators","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Zipline","sector":"Drones"},{"name":"Lendio","sector":"SME Finance"},{"name":"DigiFarm","sector":"Agritech"}]},
  {"id":"s20","name":"Google for Startups Africa","organization":"Google","category":"accelerators","description":"Non-dilutive 3-month accelerator for Series A-ready African startups. Provides $350K in Google Cloud credits, mentorship, and global exposure. No equity taken.","amount_display":"$350K credits (non-dilutive)","stage_focus":["Seed","Series A"],"sector_focus_json":["All Sectors"],"geography_focus":["Pan-Africa"],"founder_type_focus":["for_profit"],"contact_name":"Google Startup Team","contact_title":"Program Manager","contact_email":"gfs-africa@google.com","linkedin_url":"https://www.linkedin.com/showcase/googleforstartups/","website":"https://startup.google.com/accelerator/africa/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"54gene","sector":"Genomics"},{"name":"Helium Health","sector":"Healthtech"},{"name":"Kobo360","sector":"Logistics"}]},
  {"id":"s21","name":"Catalyst Fund","organization":"BFA Global","category":"accelerators","description":"Inclusive fintech accelerator supporting early-stage startups serving low-income customers in Africa and Asia. Provides funding and hands-on technical assistance.","amount_display":"$100K – $225K","stage_focus":["Seed"],"sector_focus_json":["Fintech","Insurtech","Agrifinance"],"geography_focus":["Sub-Saharan Africa","South Asia"],"founder_type_focus":["for_profit","nonprofit"],"contact_name":"Catalyst Fund Team","contact_title":"Program Director","contact_email":"apply@catalystfund.org","linkedin_url":"https://www.linkedin.com/company/catalyst-fund/","website":"https://catalystfund.org/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Pula Advisors","sector":"Insurtech"},{"name":"Leaf Global Fintech","sector":"Fintech"},{"name":"OZÉ","sector":"SME Tools"}]},
  # ── Hidden Gem Accelerators ─────────────────────────────────────────
  {"id":"s22","name":"MEST Africa","organization":"MEST","category":"accelerators","description":"Ghana-based pan-African tech startup incubator and seed fund. Provides 1-year training + $100K equity investment. Massive alumni network across francophone and anglophone Africa.","amount_display":"$100K equity","stage_focus":["Pre-Seed","Seed"],"sector_focus_json":["SaaS","Fintech","E-commerce","Healthtech"],"geography_focus":["West Africa","Pan-Africa"],"founder_type_focus":["for_profit"],"contact_name":"Roberta Annan","contact_title":"Regional Partner","contact_email":"apply@meltwater.org","linkedin_url":"https://www.linkedin.com/school/mest-africa/","website":"https://meltwater.org/en/mest","ai_verified":True,"hidden_gem":True,"portfolio_companies":[{"name":"Meqasa","sector":"PropTech"},{"name":"Asoriba","sector":"Church Tech"},{"name":"Jetstream Africa","sector":"Logistics"}]},
  {"id":"s23","name":"GSMA Ecosystem Accelerator","organization":"GSMA","category":"accelerators","description":"Mobile operator-backed program connecting African tech startups with telecom partnerships and $150K–$400K in non-dilutive funding. Ideal for B2B mobile/API plays.","amount_display":"$150K – $400K (non-dilutive)","stage_focus":["Seed","Series A"],"sector_focus_json":["Mobile Technology","Fintech","Healthtech","AgriTech"],"geography_focus":["Sub-Saharan Africa"],"founder_type_focus":["for_profit","nonprofit"],"contact_name":"GSMA Africa Team","contact_title":"Program Lead","contact_email":"ecosystemaccelerator@gsma.com","linkedin_url":"https://www.linkedin.com/company/gsma/","website":"https://www.gsma.com/mobilefordevelopment/ecosystem-accelerator/","ai_verified":True,"hidden_gem":True,"portfolio_companies":[{"name":"Farmerline","sector":"Agritech"},{"name":"Kountermoney","sector":"Fintech"},{"name":"Babyl","sector":"Healthtech"}]},
  {"id":"s24","name":"Startupbootcamp AfriTech","organization":"Startupbootcamp","category":"accelerators","description":"Cape Town-based accelerator with deep corporate connections across Africa. $15K + €15K in perks + 3 months mentorship. Strong in fintech, insurtech, and smart city tech.","amount_display":"$15K + €15K perks","stage_focus":["Pre-Seed","Seed"],"sector_focus_json":["Fintech","Insurtech","Smart Cities","IoT"],"geography_focus":["South Africa","Southern Africa","Pan-Africa"],"founder_type_focus":["for_profit"],"contact_name":"Zachariah George","contact_title":"Managing Director","contact_email":"africa@startupbootcamp.org","linkedin_url":"https://www.linkedin.com/company/startupbootcamp/","website":"https://www.startupbootcamp.org/accelerator/afritech/","ai_verified":True,"hidden_gem":True,"portfolio_companies":[{"name":"Flow","sector":"Payments"},{"name":"Tyme Bank","sector":"Banking"},{"name":"Lumkani","sector":"Insurtech"}]},
  # ── Angels ─────────────────────────────────────────────────────────
  {"id":"s25","name":"Lagos Angel Network","organization":"LAN","category":"angels","description":"Nigeria's premier angel syndicate with 100+ active investors. Focuses on early-stage Nigerian tech startups with strong founding teams and clear paths to scale.","amount_display":"$25K – $150K","stage_focus":["Pre-Seed","Seed"],"sector_focus_json":["Fintech","Logistics","E-commerce","SaaS"],"geography_focus":["Nigeria"],"founder_type_focus":["for_profit"],"contact_name":"LAN Secretariat","contact_title":"Investment Team","contact_email":"info@lagosangelnetwork.com","linkedin_url":"https://www.linkedin.com/company/lagos-angel-network/","website":"https://lagosangelnetwork.com/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Paystack","sector":"Payments"},{"name":"Andela","sector":"Talent"},{"name":"Hotels.ng","sector":"Travel"}]},
  {"id":"s26","name":"East Africa Angel Network","organization":"EAAN","category":"angels","description":"Regional angel network backing early-stage startups across Kenya, Uganda, Tanzania and Rwanda. Active deal flow in fintech, agritech, and health.","amount_display":"$25K – $200K","stage_focus":["Pre-Seed","Seed"],"sector_focus_json":["Fintech","Agritech","Healthtech","Logistics"],"geography_focus":["Kenya","Uganda","Tanzania","Rwanda"],"founder_type_focus":["for_profit"],"contact_name":"EAAN Secretariat","contact_title":"Network Lead","contact_email":"apply@eaangroup.com","linkedin_url":"https://www.linkedin.com/company/east-africa-angel-network/","website":"https://eaangroup.com/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Gro Intelligence","sector":"Data"},{"name":"Lipa Later","sector":"BNPL"},{"name":"Turaco","sector":"Insurtech"}]},
  {"id":"s27","name":"Endeavor Catalyst","organization":"Endeavor Global","category":"angels","description":"Co-investment fund that follows leading VCs into high-impact entrepreneur-led companies globally. Seek founders selected into Endeavor's elite network.","amount_display":"$500K – $5M","stage_focus":["Series A","Series B"],"sector_focus_json":["All Sectors"],"geography_focus":["Global","Pan-Africa"],"founder_type_focus":["for_profit"],"contact_name":"Endeavor Africa","contact_title":"Regional Director","contact_email":"africa@endeavor.org","linkedin_url":"https://www.linkedin.com/company/endeavor-global/","website":"https://endeavor.org/catalyst/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"Jumia","sector":"E-commerce"},{"name":"Flutterwave","sector":"Payments"},{"name":"Konga","sector":"E-commerce"}]},
  # ── Hidden Gem Angels ───────────────────────────────────────────────
  {"id":"s28","name":"Viktoria Business Angel Network","organization":"Viktoria","category":"angels","description":"East Africa's oldest angel network. 50+ HNW angels writing $10K–$100K checks. Very active in Kenya's ecosystem with warm intros. Strong in agritech and climate.","amount_display":"$10K – $100K","stage_focus":["Pre-Seed","Seed"],"sector_focus_json":["Agritech","Climate","Healthtech","Edtech"],"geography_focus":["Kenya","East Africa"],"founder_type_focus":["for_profit"],"contact_name":"Liz Gitonga","contact_title":"Network Coordinator","contact_email":"info@viktorianetwork.com","linkedin_url":"https://www.linkedin.com/company/viktoria-business-angel-network/","website":"https://www.viktoriabiz.com/","ai_verified":True,"hidden_gem":True,"portfolio_companies":[{"name":"Eneza Education","sector":"Edtech"},{"name":"FarmDrive","sector":"Agritech"},{"name":"Sanergy","sector":"Sanitation"}]},
  {"id":"s29","name":"Africa Business Angel Network","organization":"ABAN","category":"angels","description":"Pan-African umbrella for 50+ angel networks. Access to syndicated deals across the continent. Writes $20K–$500K collectively. Particularly strong in francophone markets.","amount_display":"$20K – $500K syndicated","stage_focus":["Pre-Seed","Seed"],"sector_focus_json":["All Sectors"],"geography_focus":["Pan-Africa","Francophone Africa"],"founder_type_focus":["for_profit"],"contact_name":"Tomi Davies","contact_title":"President","contact_email":"info@abangels.org","linkedin_url":"https://www.linkedin.com/company/africa-business-angels-network/","website":"https://abangels.org/","ai_verified":True,"hidden_gem":True,"portfolio_companies":[{"name":"mPharma","sector":"Pharma"},{"name":"WaziUp","sector":"IoT"},{"name":"Farmbetter","sector":"Agritech"}]},
  {"id":"s30","name":"Nairobi Business Angels","organization":"NBA","category":"angels","description":"Kenya's most active angel group with bimonthly pitch nights. $15K–$150K per deal. Strong corporate angel base from Safaricom, Standard Chartered, KPMG. Fast decision process.","amount_display":"$15K – $150K","stage_focus":["Pre-Seed","Seed"],"sector_focus_json":["Fintech","Mobile","Healthtech","SaaS"],"geography_focus":["Kenya","East Africa"],"founder_type_focus":["for_profit"],"contact_name":"Anthony Kariuki","contact_title":"Chair","contact_email":"angels@nbiz.co.ke","linkedin_url":"https://www.linkedin.com/company/nairobi-business-angels/","website":"https://nairobi.businessangels.org/","ai_verified":True,"hidden_gem":True,"portfolio_companies":[{"name":"Lynk","sector":"Gig Economy"},{"name":"Nao Medical","sector":"Healthtech"},{"name":"iPay Africa","sector":"Payments"}]},
  {"id":"s31","name":"Consonance Angel Syndicate","organization":"Consonance Angels","category":"angels","description":"Nigeria-only angel syndicate co-investing alongside Consonance Investment Managers. $50K–$500K. Strong network of Lagos finance and tech executives. Very deal-flow selective.","amount_display":"$50K – $500K","stage_focus":["Pre-Seed","Seed"],"sector_focus_json":["Fintech","SaaS","Consumer","B2B"],"geography_focus":["Nigeria"],"founder_type_focus":["for_profit"],"contact_name":"Consonance Angels Team","contact_title":"Syndicate Lead","contact_email":"angels@consonanceinvestment.com","linkedin_url":"https://www.linkedin.com/company/consonance-investment-managers/","website":"https://consonanceinvestment.com/angels","ai_verified":True,"hidden_gem":True,"portfolio_companies":[{"name":"PiggyVest","sector":"Savings"},{"name":"Mono","sector":"Open Finance"},{"name":"Brass","sector":"Business Banking"}]},
  # ── Grants & Impact ─────────────────────────────────────────────────
  {"id":"s32","name":"Tony Elumelu Foundation","organization":"TEF","category":"grants","description":"Africa's largest entrepreneurship programme. Provides $5,000 non-refundable seed capital + 12-week training + mentoring + networking to 1,000 African entrepreneurs annually.","amount_display":"$5,000 non-dilutive","stage_focus":["Idea","Pre-Seed"],"sector_focus_json":["All Sectors"],"geography_focus":["Pan-Africa"],"founder_type_focus":["for_profit","nonprofit"],"contact_name":"TEF Programme Team","contact_title":"Programme Manager","contact_email":"tef@tonyelumelufoundation.org","linkedin_url":"https://www.linkedin.com/company/tony-elumelu-foundation/","website":"https://www.tonyelumelufoundation.org/entrepreneurship","ai_verified":True,"hidden_gem":False,"portfolio_companies":[]},
  {"id":"s33","name":"Jack Ma Africa Netpreneur Prize","organization":"Jack Ma Foundation","category":"grants","description":"Annual competition awarding 10 African entrepreneurs up to $1M total in non-dilutive funding. Focuses on job creation, social impact, and innovation across Africa.","amount_display":"Up to $150K non-dilutive","stage_focus":["Seed","Series A"],"sector_focus_json":["All Sectors"],"geography_focus":["Pan-Africa"],"founder_type_focus":["for_profit","nonprofit"],"contact_name":"AMNP Secretariat","contact_title":"Programme Team","contact_email":"info@africabusinessheroes.org","linkedin_url":"https://www.linkedin.com/company/africas-business-heroes/","website":"https://www.africabusinessheroes.org/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[]},
  {"id":"s34","name":"Mastercard Foundation","organization":"Mastercard Foundation","category":"grants","description":"Invests in African enterprises that create dignified and fulfilling work for young people. Provides grants and catalytic capital to high-impact growth businesses across Africa.","amount_display":"$500K – $5M grants","stage_focus":["Seed","Series A"],"sector_focus_json":["Edtech","Agritech","Fintech","Social Enterprise"],"geography_focus":["Pan-Africa"],"founder_type_focus":["for_profit","nonprofit"],"contact_name":"MCF Africa Team","contact_title":"Programme Officer","contact_email":"info@mastercardfdn.org","linkedin_url":"https://www.linkedin.com/company/mastercard-foundation/","website":"https://mastercardfdn.org/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[]},
  {"id":"s35","name":"Echoing Green Fellowship","organization":"Echoing Green","category":"grants","description":"Two-year fellowship + $90K grant for bold, early-stage social entrepreneurs worldwide. For founders leading organisations tackling systemic inequality.","amount_display":"$90K non-dilutive","stage_focus":["Pre-Seed","Seed"],"sector_focus_json":["Social Impact","Education","Economic Justice","Climate"],"geography_focus":["Global"],"founder_type_focus":["nonprofit"],"contact_name":"Echoing Green Team","contact_title":"Fellowship Team","contact_email":"fellowship@echoinggreen.org","linkedin_url":"https://www.linkedin.com/company/echoing-green/","website":"https://echoinggreen.org/fellowship/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[]},
  {"id":"s36","name":"African Development Bank","organization":"AfDB","category":"grants","description":"Provides grants, concessional loans and equity investments to African enterprises creating jobs and promoting inclusive growth. Focus on infrastructure, agri, and energy.","amount_display":"Variable — $100K+","stage_focus":["Series A","Scale"],"sector_focus_json":["Infrastructure","Agritech","Energy","Financial Services"],"geography_focus":["Pan-Africa"],"founder_type_focus":["for_profit","nonprofit"],"contact_name":"AfDB Private Sector","contact_title":"Investment Officer","contact_email":"afdb@afdb.org","linkedin_url":"https://www.linkedin.com/company/african-development-bank/","website":"https://www.afdb.org/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[]},
  {"id":"s37","name":"Acumen East Africa","organization":"Acumen","category":"grants","description":"Patient capital investor supporting companies delivering affordable, quality services to low-income customers in healthcare, agriculture, energy, and education across East Africa.","amount_display":"$300K – $2M","stage_focus":["Seed","Series A"],"sector_focus_json":["Healthtech","Agritech","Clean Energy","Edtech"],"geography_focus":["East Africa","Sub-Saharan Africa"],"founder_type_focus":["for_profit","nonprofit"],"contact_name":"Acumen Africa Team","contact_title":"Investment Associate","contact_email":"africa@acumen.org","linkedin_url":"https://www.linkedin.com/company/acumen/","website":"https://acumen.org/","ai_verified":True,"hidden_gem":False,"portfolio_companies":[{"name":"d.light","sector":"Solar"},{"name":"Sanergy","sector":"Sanitation"},{"name":"M-KOPA","sector":"Energy"}]},
  # ── Hidden Gem Grants ───────────────────────────────────────────────
  {"id":"s38","name":"USAID Development Innovation Ventures","organization":"USAID DIV","category":"grants","description":"USAID's open innovation grant. Stage 1: $25K–$150K. Stage 2: up to $1.5M. Stage 3: up to $15M. Zero equity. For proven solutions with evidence of impact that can scale.","amount_display":"$25K – $1.5M (non-dilutive)","stage_focus":["Pre-Seed","Seed","Series A"],"sector_focus_json":["Healthtech","Agritech","Edtech","Water & Sanitation","Economic Growth"],"geography_focus":["Sub-Saharan Africa","Global Developing Markets"],"founder_type_focus":["for_profit","nonprofit"],"contact_name":"DIV Team","contact_title":"Program Officer","contact_email":"div@usaid.gov","linkedin_url":"https://www.linkedin.com/company/usaid/","website":"https://www.usaid.gov/div","ai_verified":True,"hidden_gem":True,"portfolio_companies":[]},
  {"id":"s39","name":"Shell Foundation","organization":"Shell Foundation","category":"grants","description":"Enterprise development grants for energy access and sustainable mobility in Africa and Asia. $100K–$500K. Rarely applied to — high acceptance rate for qualified applicants.","amount_display":"$100K – $500K","stage_focus":["Seed","Series A"],"sector_focus_json":["Clean Energy","Mobility","Energy Access","Climate"],"geography_focus":["Sub-Saharan Africa","South Asia"],"founder_type_focus":["for_profit","nonprofit"],"contact_name":"Shell Foundation Team","contact_title":"Programme Manager","contact_email":"info@shellfoundation.org","linkedin_url":"https://www.linkedin.com/company/shell-foundation/","website":"https://shellfoundation.org/","ai_verified":True,"hidden_gem":True,"portfolio_companies":[{"name":"M-KOPA","sector":"Energy"},{"name":"Bboxx","sector":"Solar"},{"name":"Envirofit","sector":"Clean Cook"}]},
  {"id":"s40","name":"Argidius Foundation","organization":"Argidius","category":"grants","description":"Swiss-based foundation funding SME support organisations in Africa. $200K–$2M. Very under-applied. Focus on SME ecosystem builders, BDS providers, fintech lenders to SMEs.","amount_display":"$200K – $2M","stage_focus":["Seed","Series A","Scale"],"sector_focus_json":["SME Finance","Financial Inclusion","BDS","Edtech"],"geography_focus":["East Africa","West Africa","South Africa"],"founder_type_focus":["for_profit","nonprofit"],"contact_name":"Grants Team","contact_title":"Grants Manager","contact_email":"grants@argidius.com","linkedin_url":"https://www.linkedin.com/company/argidius-foundation/","website":"https://argidius.com/","ai_verified":True,"hidden_gem":True,"portfolio_companies":[]},
  {"id":"s41","name":"Omidyar Network Africa","organization":"Omidyar Network","category":"grants","description":"Impact investment fund writing $100K–$3M grants and equity investments to organisations improving lives across Africa. Strong in fintech and property rights. Less competitive than typical funds.","amount_display":"$100K – $3M","stage_focus":["Pre-Seed","Seed","Series A"],"sector_focus_json":["Fintech","Property Rights","Media","Governance","Education"],"geography_focus":["Pan-Africa"],"founder_type_focus":["for_profit","nonprofit"],"contact_name":"Omidyar Africa Team","contact_title":"Investment Manager","contact_email":"africa@omidyar.com","linkedin_url":"https://www.linkedin.com/company/omidyar-network/","website":"https://omidyar.com/","ai_verified":True,"hidden_gem":True,"portfolio_companies":[{"name":"Ushahidi","sector":"Civic Tech"},{"name":"Cellulant","sector":"Payments"},{"name":"iHub","sector":"Tech Hub"}]},
  {"id":"s42","name":"CFSI Financial Solutions Lab","organization":"CFSI / JPMorgan Chase","category":"grants","description":"US-based fintech accelerator with $125K non-dilutive grants. Accepts African-founded fintechs serving US or global markets. Often overlooked by Africa-only founders.","amount_display":"$125K non-dilutive","stage_focus":["Seed","Series A"],"sector_focus_json":["Fintech","Financial Inclusion","Insurance","Credit"],"geography_focus":["Global","US Market"],"founder_type_focus":["for_profit"],"contact_name":"FSL Team","contact_title":"Program Director","contact_email":"fsl@cfsinnovation.org","linkedin_url":"https://www.linkedin.com/company/financial-health-network/","website":"https://finhealthnetwork.org/","ai_verified":True,"hidden_gem":True,"portfolio_companies":[]},
]

async def _seed_investors_bg() -> None:
    """Seed investor DB from static list in background (fire-and-forget)."""
    try:
        from sqlalchemy.future import select as _select
        from sqlalchemy import func as _func
        async with AsyncSessionLocal() as db:
            existing = (await db.execute(_select(_func.count(InvestorListing.id)))).scalar() or 0
            if existing > 0:
                return
            print(f"[INFO] Seeding {len(STATIC_INVESTORS)} investors to DB...")
            for inv in STATIC_INVESTORS:
                listing = InvestorListing(
                    name=inv["name"],
                    organization=inv.get("organization", inv["name"]),
                    description=inv.get("description"),
                    category=inv.get("category", "vcs"),
                    amount_display=inv.get("amount_display"),
                    stage_focus=inv.get("stage_focus", []),
                    sector_focus_json=inv.get("sector_focus_json", []),
                    geography_focus=inv.get("geography_focus", []),
                    founder_type_focus=inv.get("founder_type_focus", ["for_profit"]),
                    website=inv.get("website"),
                    contact_name=inv.get("contact_name"),
                    contact_title=inv.get("contact_title"),
                    contact_email=inv.get("contact_email"),
                    linkedin_url=inv.get("linkedin_url"),
                    portfolio_companies=inv.get("portfolio_companies", []),
                    hidden_gem=inv.get("hidden_gem", False),
                    ai_verified=inv.get("ai_verified", True),
                    status="open",
                )
                db.add(listing)
            await db.commit()
    except Exception as e:
        print(f"[WARN] Investor seed error: {e}")


@router.get("/all")
async def get_all_investors(
    category: Optional[str] = None,
    q: Optional[str] = None,
    page: int = 1,
    current_user: dict = Depends(optional_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Returns investors from the DB with pagination (100 per page).
    Falls back to STATIC_INVESTORS if DB is empty.
    """
    from app.services.cache_service import cache
    # Only cache unfiltered first-page requests
    cache_key = f"investors_all:{category or 'all'}:p{page}" if not q else None
    result_payload = None
    if cache_key:
        cached = await cache.get(cache_key)
        if cached:
            result_payload = cached

    if result_payload is None:
        query = select(InvestorListing).where(InvestorListing.status == "open")
        if category and category != "all":
            query = query.where(InvestorListing.category == category)
        query = query.order_by(InvestorListing.ai_verified.desc(), InvestorListing.created_at.desc())
        query = query.limit(100).offset((page - 1) * 100)

        try:
            result = await db.execute(query)
            db_listings = result.scalars().all()
        except Exception as e:
            print(f"[WARN] Investor DB query error: {e}")
            db_listings = []

        if db_listings:
            items = []
            for l in db_listings:
                if q and q.lower() not in (l.name or "").lower() and q.lower() not in (l.description or "").lower():
                    continue
                items.append(_listing_to_dict(l))
            result_payload = {"items": items, "source": "db", "total": len(items), "page": page}
            if cache_key:
                await cache.set(cache_key, result_payload, ttl=300)
        else:
            # DB is empty — trigger background seed so the next request hits real data
            asyncio.create_task(_seed_investors_bg())

            # Fallback to static
            items = STATIC_INVESTORS
            if category and category != "all":
                items = [i for i in items if i.get("category") == category]
            if q:
                ql = q.lower()
                items = [i for i in items if ql in i.get("name","").lower() or ql in i.get("description","").lower() or any(ql in s.lower() for s in i.get("sector_focus_json",[]))]
            result_payload = {"items": items, "source": "static", "total": len(items)}

    # ── Overlap % enrichment (Briter-style) ─────────────────────────────────
    # Computed post-cache so a per-founder score never gets baked into the shared cache entry.
    targeting = await _get_founder_targeting(db, current_user)
    enriched_items = [
        {**item, "overlap_pct": _overlap_pct_for_investor(item, targeting) if targeting else 0}
        for item in result_payload["items"]
    ]
    return {**result_payload, "items": enriched_items}


@router.get("/opportunities")
async def get_opportunities(
    category: Optional[str] = None,  # grants | accelerators | investor-calls | impact
    country: Optional[str] = None,
    sector: Optional[str] = None,
    rolling: Optional[str] = None,  # "true" | "false" | omitted for both
    current_user: Optional[dict] = Depends(optional_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Purpose-built for the Opportunities page -- unlike /all (100-row page cap,
    designed for browsing), this returns everything relevant with no cap, since
    "show me every open grant/accelerator/investor call" is the actual use case.
    Ranked so the closest deadline is always first; rolling-basis (no fixed
    deadline, applications accepted continuously) get their own group after that
    instead of being silently excluded or mixed in ambiguously.
    """
    from datetime import date as _date

    query = select(InvestorListing).where(InvestorListing.status == "open")
    result = await db.execute(query)
    items = [_listing_to_dict(l) for l in result.scalars().all()]

    today = _date.today().isoformat()

    if category == "grants":
        items = [i for i in items if i["category"] == "grants"]
    elif category == "accelerators":
        items = [i for i in items if i["category"] == "accelerators"]
    elif category == "investor-calls":
        # Stricter than the other categories -- "Open Investor Calls" specifically
        # means a live, confirmed-active call right now. A VC/angel with no deadline
        # data at all isn't necessarily running one (most funds just don't publish a
        # deadline), so unlike grants/accelerators/impact, "unknown" does NOT count
        # as open here -- only a real unexpired deadline or a confirmed rolling basis.
        items = [
            i for i in items
            if i["category"] in ("vcs", "angels") and (i["is_rolling"] or (i["deadline"] and i["deadline"] >= today))
        ]
    elif category == "impact":
        items = [i for i in items if i["is_impact"]]

    if category != "investor-calls":
        # Grants/accelerators/impact: a confirmed past deadline is stale and gets
        # excluded (unless rolling); a MISSING deadline is just unknown, not
        # confirmed-past, so it's kept -- this is what the original page never did
        # (it showed every row in a category regardless of deadline status at all).
        items = [i for i in items if i["is_rolling"] or not i["deadline"] or i["deadline"] >= today]

    if country:
        c = country.lower()
        items = [i for i in items if any(c in g.lower() for g in i["geography_focus"])]
    if sector:
        s = sector.lower()
        items = [i for i in items if any(s in sf.lower() for sf in i["sector_focus_json"])]
    if rolling == "true":
        items = [i for i in items if i["is_rolling"]]
    elif rolling == "false":
        items = [i for i in items if not i["is_rolling"]]

    def _sort_key(item: dict):
        deadline = item.get("deadline")
        if deadline:
            try:
                return (0, _date.fromisoformat(deadline), 0 if item["ai_verified"] else 1)
            except ValueError:
                pass
        if item["is_rolling"]:
            return (1, _date.max, 0 if item["ai_verified"] else 1)
        return (2, _date.max, 0 if item["ai_verified"] else 1)

    items.sort(key=_sort_key)
    return {"items": items, "total": len(items)}


def _listing_to_dict(l: InvestorListing) -> dict:
    return {
        "id": str(l.id),
        "name": l.name,
        "organization": l.organization or l.name,
        "category": l.category or l.investor_type or "vcs",
        "description": l.description or "",
        "amount_display": l.amount_display or (f"${l.min_check_size} – ${l.max_check_size}" if l.min_check_size else "Undisclosed"),
        "stage_focus": l.stage_focus or [],
        "sector_focus_json": l.sector_focus_json or [],
        "geography_focus": l.geography_focus or [],
        "founder_type_focus": l.founder_type_focus or ["for_profit"],
        "website": l.website or l.application_url or "",
        "application_url": l.application_url or "",
        "eligibility_criteria": l.eligibility_criteria or "",
        "contact_name": l.contact_name or "",
        "contact_title": l.contact_title or "",
        "contact_email": l.contact_email or "",
        "linkedin_url": l.linkedin_url or "",
        "portfolio_companies": l.portfolio_companies or [],
        "hidden_gem": l.hidden_gem or False,
        "ai_verified": l.ai_verified or False,
        "is_ai_generated": l.is_ai_generated or False,
        "is_rolling": l.is_rolling or False,
        "is_impact": l.is_impact or False,
        "status": l.status,
        "deadline": l.deadline.isoformat() if l.deadline else None,
    }


async def _get_founder_targeting(db: AsyncSession, current_user: Optional[dict]) -> Optional[dict]:
    """Resolve a founder's targeting profile for overlap scoring.

    Prefers FounderICP (explicit target sectors/stages/geo/business_model), falling
    back to FounderProfile fields when no ICP has been set. Returns None if the
    caller isn't authenticated or has no founder profile at all.

    This runs on every /investors/all and /market-intel/companies request, so it's
    cached and collapsed to a single round trip — each DB round trip in this
    environment costs ~1-2s (cross-region pooler + no prepared-statement caching,
    see app/database.py), and this used to cost 2 sequential queries on every call.
    """
    if not current_user or not current_user.get("id"):
        return None

    user_id = current_user["id"]

    from app.services.cache_service import cache
    cache_key = f"founder_targeting:{user_id}"
    cached = await cache.get(cache_key)
    if cached is not None:
        return cached or None  # cache.set below stores {} for "no founder profile"

    # Single round trip instead of two sequential ones: LEFT JOIN so a missing
    # ICP row (the common case — most founders never set one) doesn't need a
    # second query.
    row = (await db.execute(
        select(FounderProfile, FounderICP)
        .outerjoin(FounderICP, FounderICP.founder_id == FounderProfile.id)
        .where(FounderProfile.user_id == user_id)
    )).first()

    if not row or not row[0]:
        await cache.set(cache_key, {}, ttl=120)
        return None

    founder, icp = row

    founder_countries = ([founder.country] if founder.country else []) + list(founder.operating_countries or [])
    founder_countries = list(dict.fromkeys(founder_countries))  # de-dupe, keep order

    if icp and (icp.target_sectors or icp.target_stages or icp.target_geographies):
        targeting = {
            "sectors": icp.target_sectors or ([founder.sector] if founder.sector else []),
            "countries": icp.target_geographies or founder_countries,
            "stages": icp.target_stages or ([founder.stage] if founder.stage else []),
            "business_model": icp.business_model or founder.business_model,
        }
    else:
        targeting = {
            "sectors": [founder.sector] if founder.sector else [],
            "countries": founder_countries,
            "stages": [founder.stage] if founder.stage else [],
            "business_model": founder.business_model,
        }

    await cache.set(cache_key, targeting, ttl=120)
    return targeting


def _overlap_pct_for_investor(investor: dict, targeting: dict) -> int:
    return compute_overlap_score(
        entity_sectors=investor.get("sector_focus_json", []),
        entity_countries=investor.get("geography_focus", []),
        entity_stages=investor.get("stage_focus", []),
        entity_business_model=None,  # investors don't carry a business-model focus field
        target_sectors=targeting["sectors"],
        target_countries=targeting["countries"],
        target_stages=targeting["stages"],
        target_business_model=targeting["business_model"],
    )


@router.get("/search", response_model=dict)
async def search_investors(
    category: Optional[str] = None,
    q: Optional[str] = None,
    page: int = Query(1, ge=1),
    current_user: dict = Depends(optional_user),
    db: AsyncSession = Depends(get_db)
):
    """Legacy search endpoint - delegates to /all"""
    result = await get_all_investors(category=category, q=q, current_user=current_user, db=db)
    return {
        "items": result["items"],
        "total": result["total"],
        "page": page,
        "per_page": 50,
        "total_pages": 1,
    }


def _compute_match_score(investor: dict, founder: FounderProfile) -> int:
    """
    Compute a 0-100 match score between an investor and a founder profile.
    Weights: sector/DNA=40%, stage=30%, geography=20%, persona=10%.
    """
    score = 0
    dna = founder.founder_dna or {}

    # ── Sector & DNA match (40%) ─────────────────────────────────────────────
    founder_sector = (founder.sector or "").lower()
    founder_sub_vertical = (getattr(founder, "sub_vertical", None) or "").lower()
    dna_text = (dna.get("problem", "") + " " + dna.get("solution", "") + " " + dna.get("business_model", "")).lower()
    investor_sectors = [s.lower() for s in investor.get("sector_focus_json", [])]
    investor_desc = (investor.get("description", "")).lower()

    sector_bucket = 0
    if (founder_sector or dna_text) and investor_sectors:
        # Direct sector match
        if any(founder_sector in s or s in founder_sector or s == "all sectors" for s in investor_sectors):
            sector_bucket += 25
        else:
            founder_words = set(founder_sector.replace("-", " ").split())
            if any(founder_words & set(s.replace("-", " ").split()) for s in investor_sectors):
                sector_bucket += 15

        # DNA overlap match
        if dna_text:
            overlap_bonus = 0
            for s in investor_sectors:
                if s in dna_text and s != "all sectors":
                    overlap_bonus += 10
            # Check investor description for DNA keywords
            key_dna_words = [w for w in dna_text.split() if len(w) > 4]
            matches = sum(1 for w in key_dna_words if w in investor_desc)
            if matches > 2:
                overlap_bonus += 5
            sector_bucket += min(15, overlap_bonus)

    # Sub-vertical refinement — word-overlap rather than an exact substring match,
    # since values like "Lending / Credit" rarely appear verbatim in a free-text
    # thesis description ("we back lending and credit startups" should still count).
    if founder_sub_vertical:
        sub_vertical_words = {w for w in founder_sub_vertical.replace("/", " ").split() if len(w) > 3}
        if sub_vertical_words and any(w in investor_desc for w in sub_vertical_words):
            sector_bucket += 8

    score += min(40, sector_bucket)

    # ── Stage match (30%) ───────────────────────────────────────────────────
    founder_stage = (founder.stage or "").lower()
    investor_stages = [s.lower() for s in investor.get("stage_focus", [])]

    STAGE_ALIASES = {
        "idea": ["idea", "pre-seed", "pre seed"],
        "mvp": ["pre-seed", "pre seed", "seed"],
        "seed": ["seed", "pre-seed"],
        "series_a": ["series a", "series-a", "growth"],
        "series_b": ["series b", "series-b", "growth"],
    }
    founder_stage_variants = STAGE_ALIASES.get(founder_stage, [founder_stage])
    if founder_stage and investor_stages:
        if any(any(v in s for v in founder_stage_variants) or s in founder_stage_variants for s in investor_stages):
            score += 30
        else:
            score += 10  # partial

    # ── Geography match (20%) ───────────────────────────────────────────────
    # Checks every country the founder operates in, not just the single
    # "primary" one — a pan-African startup shouldn't lose points for an
    # investor focused on a country that's a secondary market for them.
    founder_countries = {founder.country.lower()} if founder.country else set()
    for c in (getattr(founder, "operating_countries", None) or []):
        if c:
            founder_countries.add(c.lower())
    investor_geos = [g.lower() for g in investor.get("geography_focus", [])]
    PAN_AFRICA_TOKENS = {"pan-africa", "pan africa", "sub-saharan africa", "africa"}
    if founder_countries and investor_geos:
        if any(fc in g or g in fc or g in PAN_AFRICA_TOKENS for fc in founder_countries for g in investor_geos):
            score += 20
        else:
            score += 5

    # ── Investor persona match (10%) ────────────────────────────────────────
    founder_persona = (getattr(founder, "investor_persona", None) or "").lower()
    PERSONA_TO_CATEGORY = {
        "vc": "vcs", "angel": "angels", "dfi": "grants", "grant": "grants", "impact": "grants",
    }
    investor_category = investor.get("category", "").lower()
    if founder_persona:
        expected_category = PERSONA_TO_CATEGORY.get(founder_persona, "")
        if expected_category == investor_category:
            score += 10
        elif founder_persona in investor_category or investor_category in founder_persona:
            score += 5

    # ── Business model refinement ───────────────────────────────────────────
    # Small bonus within the existing 100-point ceiling rather than new top-level
    # weight — an investor whose thesis explicitly mentions "B2B" or "marketplace"
    # etc. is a sharper match than sector/stage/geo alone capture.
    founder_business_model = (getattr(founder, "business_model", None) or "").lower()
    if founder_business_model and founder_business_model in investor_desc:
        score += 5

    return min(100, score)


@router.get("/matched")
async def get_matched_investors(
    category: Optional[str] = None,
    q: Optional[str] = None,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Returns investors with a match_score (0-100) computed from founder profile.
    Sorted by match_score descending.
    Weights: sector=40%, stage=30%, geography=20%, persona=10%.
    """
    # Get founder profile for matching
    user_id = current_user.get("id")
    founder_result = await db.execute(
        select(FounderProfile).where(FounderProfile.user_id == user_id)
    )
    founder = founder_result.scalars().first()

    # Fetch investor list (reuse existing logic)
    all_result = await get_all_investors(category=category, q=q, current_user=current_user, db=db)
    investors = all_result.get("items", [])

    if not founder:
        # Return investors with 0 match score if no profile
        for inv in investors:
            inv["match_score"] = 0
        return {"items": investors, "total": len(investors)}

    # Compute match scores
    for inv in investors:
        inv["match_score"] = _compute_match_score(inv, founder)

    # Sort by match_score descending
    investors.sort(key=lambda x: x["match_score"], reverse=True)

    return {"items": investors, "total": len(investors)}


@router.post("/{investor_id}/enrich")
async def enrich_investor(
    investor_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Research an investor/grant listing using AI to find:
    1. Primary Contact
    2. Scouts/Associates
    3. Portfolio Benchmarks (w/ raise details)
    4. The direct application URL and literal eligibility criteria (persisted to the record)
    """
    # 1. Get investor name/website
    stmt = select(InvestorListing).where(InvestorListing.id == investor_id)
    result = await db.execute(stmt)
    investor = result.scalars().first()

    if not investor:
        # Check static as fallback (or just use the name if provided in a hypothetical request)
        return {"success": False, "error": "Investor not found"}

    name = investor.name
    website = investor.website or "unknown"
    organization = investor.organization or name

    prompt = f"""You are a venture capital research assistant. Your task is to find outreach and application information for the investment firm/program: {name} (Organization: {organization}, website: {website}).

Based on your internal research data for this firm/program, extract the following:
1. THE PRIMARY CONTACT: Prefer whoever actually handles inbound deal sourcing day-to-day —
   an Associate, Analyst, or Principal — over a Managing Partner or Director. Senior partners
   rarely reply to cold outreach personally; junior deal-sourcing staff are actively looking
   for deal flow and are far more likely to respond. Only use a senior partner if no
   junior/mid-level contact is known.
2. SCOUTS & ASSOCIATES: List of up to 3 scouts or associates known to work with or for this fund.
3. PORTFOLIO BENCHMARKS: Find 3 companies they have funded. For each, give:
   - Company Name
   - Primary Founder/Contact
   - Approximate Raise Date (Month/Year)
   - Raise Amount (USD)
   - Brief Details of the round (e.g. "Seed round for expansion into Nigeria")
4. APPLICATION URL: The exact, direct application/apply-now page for this program (not just the homepage).
5. ELIGIBILITY CRITERIA: The literal eligibility requirements this program states (stage, geography, sector, incorporation requirements, etc.) — specific wording, not generic tags.
6. RICH DESCRIPTION: A specific, detailed 3-5 sentence description of what this program funds and how it works, if you know more than a generic blurb.

FORMAT YOUR RESPONSE AS JSON ONLY:
{{
  "primaryContact": {{ "name": "...", "email": "...", "linkedin": "...", "role": "..." }},
  "scouts": [ {{ "name": "...", "linkedin": "...", "email": "..." }} ],
  "portfolioBenchmarks": [
     {{ "company": "...", "contact": "...", "raiseDate": "...", "amount": "...", "details": "...", "linkedin": "..." }}
  ],
  "applicationUrl": "..." or null,
  "eligibilityCriteria": "..." or null,
  "richDescription": "..." or null
}}

CRITICAL: Do NOT hallucinate. If you do not have verified, confident knowledge about any of these fields — especially applicationUrl — return null rather than guessing. A wrong application URL is worse than none. Only return the JSON."""

    try:
        response = await llm_service.generate_with_fallback(
            messages=[{"role": "user", "content": prompt}],
            temperature=0.2
        )

        # Parse JSON
        clean_json = response.strip()
        if "```" in clean_json:
            clean_json = clean_json.split("```")[1].replace("json", "").strip()

        updates = json.loads(clean_json)

        # Persist the fields we're confident are safe to auto-apply (application URL,
        # eligibility text, richer description) — contact/portfolio data stays transient
        # since it's shown as "researched" info, not asserted fact about this record.
        persisted = False
        if updates.get("applicationUrl"):
            investor.application_url = updates["applicationUrl"]
            persisted = True
        if updates.get("eligibilityCriteria"):
            investor.eligibility_criteria = updates["eligibilityCriteria"]
            persisted = True
        if updates.get("richDescription"):
            investor.description = updates["richDescription"]
            persisted = True
        if persisted:
            await db.commit()

        return {"success": True, "updates": updates, "persisted": persisted}
    except Exception as e:
        logger.error(f"Enrichment error for {name}: {e}")
        return {"success": False, "error": str(e)}


class EnrichByNameRequest(BaseModel):
    name: str
    organization: str
    website: Optional[str] = None


@router.post("/enrich-by-name")
async def enrich_investor_by_name(
    body: EnrichByNameRequest,
    current_user: dict = Depends(get_current_user),
):
    """
    AI enrichment for CRM investors that don't have a DB record.
    Accepts investor name/org directly and returns enriched profile data.
    """
    name = body.name
    organization = body.organization or name
    website = body.website or "unknown"

    prompt = f"""You are a venture capital research assistant. Your task is to find outreach information for the investment firm: {name} (Organization: {organization}).

Based on your internal research data for this firm, extract the following:
1. THE PRIMARY CONTACT: Prefer whoever actually handles inbound deal sourcing day-to-day —
   an Associate, Analyst, or Principal — over a Managing Partner or Director. Senior partners
   rarely reply to cold outreach personally; junior deal-sourcing staff are actively looking
   for deal flow and are far more likely to respond. Only use a senior partner if no
   junior/mid-level contact is known.
2. SCOUTS & ASSOCIATES: List of up to 3 scouts or associates known to work with or for this fund.
3. PORTFOLIO BENCHMARKS: Find 3 companies they have funded. For each, give:
   - Company Name
   - Primary Founder/Contact
   - Approximate Raise Date (Month/Year)
   - Raise Amount (USD)
   - Brief Details of the round (e.g. "Seed round for expansion into Nigeria")

FORMAT YOUR RESPONSE AS JSON ONLY:
{{
  "primaryContact": {{ "name": "...", "email": "...", "linkedin": "...", "role": "..." }},
  "scouts": [ {{ "name": "...", "linkedin": "...", "email": "..." }} ],
  "portfolioBenchmarks": [
     {{ "company": "...", "contact": "...", "raiseDate": "...", "amount": "...", "details": "...", "linkedin": "..." }}
  ]
}}

CRITICAL: Do NOT hallucinate. If you do not have verified, confident knowledge about this specific firm's primary contact, scouts, or portfolio, return null for those fields. It is better to return null than to provide a wrong name. Only return the JSON. If info is missing, use null but keep the structure."""

    try:
        response = await llm_service.generate_with_fallback(
            messages=[{"role": "user", "content": prompt}],
            temperature=0.2
        )

        clean_json = response.strip()
        if "```" in clean_json:
            clean_json = clean_json.split("```")[1].replace("json", "").strip()

        updates = json.loads(clean_json)
        return {"success": True, "updates": updates}
    except Exception as e:
        logger.error(f"Enrichment-by-name error for {name}: {e}")
        return {"success": False, "error": str(e)}
