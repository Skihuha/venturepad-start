import asyncio
import sys
import os

# Ensure backend root is in sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.database import AsyncSessionLocal
from sqlalchemy import text

PROGRAM_UPDATES = [
    {
        'match': 'Antler',
        'application_url': 'https://www.antler.co/apply',
        'eligibility_criteria': 'Individual founders or early-stage co-founding teams with deep technical or domain expertise.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    },
    {
        'match': 'Catalyst Fund',
        'application_url': 'https://catalystfund.org/apply/',
        'eligibility_criteria': 'Pre-seed and seed climate resilience and fintech startups building for underserved communities in Africa.',
        'is_rolling': False,
        'deadline': '2026-06-30',
        'ai_verified': True
    },
    {
        'match': 'GSMA',
        'application_url': 'https://www.gsma.com/mobilefordevelopment/innovation-fund/apply/',
        'eligibility_criteria': 'For-profit mobile technology startups with operational product and verifiable customer base.',
        'is_rolling': False,
        'deadline': '2026-06-15',
        'ai_verified': True
    },
    {
        'match': 'USAID',
        'application_url': 'https://www.usaid.gov/div/apply',
        'eligibility_criteria': 'Innovative solutions demonstrating measurable social impact, cost-effectiveness, and path to scale.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    },
    {
        'match': 'Acumen',
        'application_url': 'https://acumenacademy.org/fellowship/east-africa/',
        'eligibility_criteria': 'Founders and social enterprise leaders running established social impact projects or companies.',
        'is_rolling': False,
        'deadline': '2026-08-10',
        'ai_verified': True
    },
    {
        'match': 'Omidyar',
        'application_url': 'https://omidyar.com/our-work/',
        'eligibility_criteria': 'Early-stage tech platforms expanding digital identity, financial inclusion, or civic empowerment.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    },
    {
        'match': 'MEST',
        'application_url': 'https://meltwater.org/en/mest/apply',
        'eligibility_criteria': 'African software founders building scalable B2B or consumer platforms with pan-African ambition.',
        'is_rolling': False,
        'deadline': '2026-05-30',
        'ai_verified': True
    },
    {
        'match': 'Village Capital',
        'application_url': 'https://vilcap.com/programs',
        'eligibility_criteria': 'Seed-stage tech companies in fintech, agritech, and sustainability operating in Africa.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    },
    {
        'match': 'Flat6Labs',
        'application_url': 'https://www.flat6labs.com/programs/',
        'eligibility_criteria': 'Early tech startups with working MVP looking for seed investment and regional market acceleration.',
        'is_rolling': False,
        'deadline': '2026-06-01',
        'ai_verified': True
    },
    {
        'match': 'Ashoka',
        'application_url': 'https://www.ashoka.org/en-us/program/fellowship',
        'eligibility_criteria': 'Pioneering social entrepreneurs with systemic-change models across education, healthcare, and human rights.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    },
    {
        'match': 'Grand Challenges',
        'application_url': 'https://gcgh.grandchallenges.org/application-process',
        'eligibility_criteria': 'Scientific and technology research innovations addressing global health, vaccine delivery, and agriculture.',
        'is_rolling': False,
        'deadline': '2026-07-31',
        'ai_verified': True
    },
    {
        'match': 'AgriPitch',
        'application_url': 'https://www.afdb.org/en/agripitch-competition',
        'eligibility_criteria': 'African youth (18-35) leading agribusiness startups with verifiable commercial traction.',
        'is_rolling': False,
        'deadline': '2026-09-15',
        'ai_verified': True
    },
    {
        'match': 'AWEC',
        'application_url': 'https://www.awecafrica.org/apply/',
        'eligibility_criteria': 'African female entrepreneurs with revenue-generating businesses registered in an African nation.',
        'is_rolling': False,
        'deadline': '2026-06-20',
        'ai_verified': True
    },
    {
        'match': 'Orange Fab',
        'application_url': 'https://orangefab.com/apply',
        'eligibility_criteria': 'Scale-up and seed-stage tech ventures able to integrate with Orange telecommunications services.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    },
    {
        'match': 'Y Combinator',
        'application_url': 'https://www.ycombinator.com/apply',
        'eligibility_criteria': 'High-velocity technical founding teams building scalable global products.',
        'is_rolling': False,
        'deadline': '2026-04-08',
        'ai_verified': True
    },
    {
        'match': 'Techstars',
        'application_url': 'https://www.techstars.com/accelerators/apply',
        'eligibility_criteria': 'Full-time early-stage founding teams with demonstrable execution speed and customer engagement.',
        'is_rolling': False,
        'deadline': '2026-05-20',
        'ai_verified': True
    },
    {
        'match': 'Tony Elumelu',
        'application_url': 'https://www.tefconnect.net/',
        'eligibility_criteria': 'African citizens residing on the continent with businesses under 3 years old.',
        'is_rolling': False,
        'deadline': '2026-03-31',
        'ai_verified': True
    },
    {
        'match': 'Echoing Green',
        'application_url': 'https://echoinggreen.org/fellowship/apply/',
        'eligibility_criteria': 'Founders of early-stage social impact organizations driving racial and economic justice.',
        'is_rolling': False,
        'deadline': '2026-04-18',
        'ai_verified': True
    },
    {
        'match': 'Google for Startups',
        'application_url': 'https://startup.google.com/accelerator/africa/apply/',
        'eligibility_criteria': 'Seed to Series A tech startups headquartered in Africa leveraging AI and cloud infrastructure.',
        'is_rolling': False,
        'deadline': '2026-07-15',
        'ai_verified': True
    },
    {
        'match': 'Founders Factory',
        'application_url': 'https://foundersfactoryafrica.com/apply/',
        'eligibility_criteria': 'Post-revenue tech startups seeking institutional growth and corporate distribution.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    },
    {
        'match': 'Future Africa',
        'application_url': 'https://future.africa/pitch',
        'eligibility_criteria': 'Mission-driven African innovators building infrastructure for commerce, health, and energy.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    },
    {
        'match': 'Microtraction',
        'application_url': 'https://microtraction.com/pitch',
        'eligibility_criteria': 'Pre-seed tech teams in West and East Africa with proprietary software architecture.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    },
    {
        'match': 'Savannah Fund',
        'application_url': 'https://savannah.vc/pitch',
        'eligibility_criteria': 'Cross-border B2B and fintech startups with early revenue in East Africa.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    },
    {
        'match': 'Ingressive',
        'application_url': 'https://ingressivecapital.com/pitch/',
        'eligibility_criteria': 'Post-launch software product with month-on-month user growth across Africa.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    },
    {
        'match': 'Norrsken',
        'application_url': 'https://www.norrsken.org/kigali-fellowship',
        'eligibility_criteria': 'High-impact and climate-tech founders building in Africa.',
        'is_rolling': False,
        'deadline': '2026-06-30',
        'ai_verified': True
    },
    {
        'match': 'Baobab Network',
        'application_url': 'https://thebaobabnetwork.com/apply/',
        'eligibility_criteria': 'Early-stage tech startups based in sub-Saharan Africa. $100K seed investment.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    },
    {
        'match': '500 Global',
        'application_url': 'https://500.co/accelerators/apply',
        'eligibility_criteria': 'Early-stage tech founders worldwide with validated product-market fit.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    },
    {
        'match': 'Plug and Play',
        'application_url': 'https://www.plugandplaytechcenter.com/apply/',
        'eligibility_criteria': 'Startups with enterprise-ready pilots seeking corporate venture partnerships.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    },
    {
        'match': 'Harambeans',
        'application_url': 'https://harambeans.com/alliance/join/',
        'eligibility_criteria': 'African founders who have completed university degrees, building high-growth ventures.',
        'is_rolling': False,
        'deadline': '2026-05-15',
        'ai_verified': True
    },
    {
        'match': 'Jack Ma',
        'application_url': 'https://www.africabusinessheroes.org/en/register',
        'eligibility_criteria': 'African entrepreneurs with 3+ years revenue history and registered business.',
        'is_rolling': False,
        'deadline': '2026-05-15',
        'ai_verified': True
    },
    {
        'match': 'Shell Foundation',
        'application_url': 'https://shellfoundation.org/partnering-with-us/apply/',
        'eligibility_criteria': 'Clean energy and rural mobility enterprises delivering energy access.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    },
    {
        'match': 'Villgro',
        'application_url': 'https://villgroafrica.org/apply/',
        'eligibility_criteria': 'Healthtech and life sciences startups in Africa with functional prototype.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    },
    {
        'match': 'Seedstars',
        'application_url': 'https://www.seedstars.com/community/entrepreneurs/programs/',
        'eligibility_criteria': 'Tech startups in emerging markets with minimum viable product and traction.',
        'is_rolling': False,
        'deadline': '2026-07-20',
        'ai_verified': True
    },
    {
        'match': 'Fintech Open',
        'application_url': 'https://fintechopen.io/apply',
        'eligibility_criteria': 'Fintech founders building open finance, neo-banking, and payments rails.',
        'is_rolling': True,
        'deadline': None,
        'ai_verified': True
    }
]

from datetime import datetime

async def backfill():
    async with AsyncSessionLocal() as session:
        updated_total = 0
        for p in PROGRAM_UPDATES:
            deadline_val = datetime.strptime(p['deadline'], '%Y-%m-%d').date() if p['deadline'] else None
            stmt = text("""
                UPDATE investor_listings
                SET application_url = :app_url,
                    eligibility_criteria = COALESCE(:elig, eligibility_criteria),
                    deadline = :deadline,
                    is_rolling = :rolling,
                    ai_verified = :verified,
                    status = 'open'
                WHERE (name ILIKE :pattern OR organization ILIKE :pattern)
            """)
            res = await session.execute(stmt, {
                'app_url': p['application_url'],
                'elig': p['eligibility_criteria'],
                'deadline': deadline_val,
                'rolling': p['is_rolling'],
                'verified': p['ai_verified'],
                'pattern': f"%{p['match']}%"
            })
            if res.rowcount > 0:
                print(f"Updated {res.rowcount} listings for pattern '{p['match']}'")
                updated_total += res.rowcount
        await session.commit()
        print(f"\n[DONE] Successfully updated {updated_total} total listings with direct application URLs!")

if __name__ == "__main__":
    asyncio.run(backfill())
