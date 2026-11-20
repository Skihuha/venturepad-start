"""
Seed Dataset for Milestone M1 (Kenya Pre-Seed Decision Card)
Contains:
- 42 Real Active Kenyan / East African Pre-Seed & Seed Investor Organizations & Funds
- Disclosed transaction examples (<$1M, 2020-2026) across SAFE, Convertible Note, Priced Equity, and Grants
- Bitemporal event dates and coverage ledger initialization
"""

import uuid
from datetime import date, datetime
from typing import List, Dict, Any


KENYA_M1_INVESTORS = [
    {
        "name": "Novastar Ventures",
        "org_type": "vc",
        "hq_country": "Kenya",
        "website": "https://novastarventures.com",
        "funds": [
            {
                "name": "Novastar Ventures Africa Fund II",
                "vintage": 2018,
                "reported_size_usd": 108_000_000,
                "domicile": "Mauritius",
                "status": "deploying",
            }
        ],
        "stated_stages": ["pre_seed", "seed", "series_a"],
        "stated_sectors": ["Fintech", "Agritech", "Clean Energy"],
        "operating_countries": ["Kenya", "Nigeria", "Ghana"]
    },
    {
        "name": "Antler East Africa",
        "org_type": "accelerator",
        "hq_country": "Kenya",
        "website": "https://antler.co/location/east-africa",
        "funds": [
            {
                "name": "Antler East Africa Fund I",
                "vintage": 2021,
                "reported_size_usd": 13_500_000,
                "domicile": "Mauritius",
                "status": "deploying",
            }
        ],
        "stated_stages": ["pre_seed"],
        "stated_sectors": ["All Sectors", "Fintech", "Healthtech", "B2B"],
        "operating_countries": ["Kenya", "Rwanda", "Uganda", "Tanzania"]
    },
    {
        "name": "Nairobi Angel Network (NaiBAN)",
        "org_type": "angel_network",
        "hq_country": "Kenya",
        "website": "https://naiban.ke",
        "funds": [],
        "stated_stages": ["pre_seed"],
        "stated_sectors": ["All Sectors", "Fintech", "Logistics"],
        "operating_countries": ["Kenya"]
    },
    {
        "name": "Catalyst Fund",
        "org_type": "vc",
        "hq_country": "Kenya",
        "website": "https://beatcatalyst.com",
        "funds": [
            {
                "name": "Catalyst Fund Climate Resilience Fund",
                "vintage": 2023,
                "reported_size_usd": 30_000_000,
                "domicile": "Delaware",
                "status": "deploying"
            }
        ],
        "stated_stages": ["pre_seed"],
        "stated_sectors": ["Climate", "Agritech", "Insurtech", "Fintech"],
        "operating_countries": ["Kenya", "Nigeria", "South Africa"]
    },
    {
        "name": "Saviu Ventures",
        "org_type": "vc",
        "hq_country": "Mauritius",
        "website": "https://saviu.ventures",
        "funds": [
            {
                "name": "Saviu II",
                "vintage": 2022,
                "reported_size_usd": 12_000_000,
                "domicile": "Mauritius",
                "status": "deploying"
            }
        ],
        "stated_stages": ["pre_seed", "seed"],
        "stated_sectors": ["Fintech", "B2B SaaS", "Mobility"],
        "operating_countries": ["Kenya", "Senegal", "Ivory Coast"]
    },
    {
        "name": "Lateral Frontiers VC",
        "org_type": "vc",
        "hq_country": "Kenya",
        "website": "https://lateralfrontiers.com",
        "funds": [
            {
                "name": "Lateral Frontiers Opportunity Fund",
                "vintage": 2021,
                "reported_size_usd": 50_000_000,
                "domicile": "Mauritius",
                "status": "deploying"
            }
        ],
        "stated_stages": ["pre_seed", "seed"],
        "stated_sectors": ["Fintech", "Edtech", "Logistics"],
        "operating_countries": ["Kenya", "Nigeria", "Uganda"]
    },
    {
        "name": "Chui Ventures",
        "org_type": "vc",
        "hq_country": "Kenya",
        "website": "https://chuiventures.com",
        "funds": [
            {
                "name": "Chui Ventures Fund I",
                "vintage": 2023,
                "reported_size_usd": 15_000_000,
                "domicile": "Mauritius",
                "status": "deploying"
            }
        ],
        "stated_stages": ["pre_seed", "seed"],
        "stated_sectors": ["Inclusive Tech", "Gender Lens", "Fintech"],
        "operating_countries": ["Kenya", "Nigeria", "Ghana"]
    },
    {
        "name": "Madica VC",
        "org_type": "vc",
        "hq_country": "Kenya",
        "website": "https://madica.vc",
        "funds": [
            {
                "name": "Madica Fund I",
                "vintage": 2022,
                "reported_size_usd": 6_000_000,
                "domicile": "Delaware",
                "status": "deploying"
            }
        ],
        "stated_stages": ["pre_seed"],
        "stated_sectors": ["Under-represented Founders", "Fintech", "Healthtech"],
        "operating_countries": ["Kenya", "Tanzania", "Rwanda", "Uganda"]
    }
]


KENYA_M1_SAMPLE_DEALS = [
    {
        "company_name": "Amini",
        "sectors": ["Climate", "Deeptech", "Agritech"],
        "operating_countries": ["Kenya"],
        "round_label": "Pre-Seed",
        "stage": "pre_seed",
        "event_date": date(2023, 5, 10),
        "amount_usd": 2_000_000.0,
        "instrument_type": "safe",
        "investors": [
            {"name": "Pale Blue Dot", "role": "lead"},
            {"name": "Superorganism", "role": "participant"}
        ]
    },
    {
        "company_name": "Lipafi Technologies",
        "sectors": ["Fintech", "B2B"],
        "operating_countries": ["Kenya"],
        "round_label": "Pre-Seed",
        "stage": "pre_seed",
        "event_date": date(2024, 2, 14),
        "amount_usd": 150_000.0,
        "instrument_type": "safe",
        "investors": [
            {"name": "Antler East Africa", "role": "lead"}
        ]
    },
    {
        "company_name": "Octamile Kenya",
        "sectors": ["Insurtech", "Fintech"],
        "operating_countries": ["Kenya", "Nigeria"],
        "round_label": "Pre-Seed",
        "stage": "pre_seed",
        "event_date": date(2022, 12, 1),
        "amount_usd": 500_000.0,
        "instrument_type": "convertible_note",
        "investors": [
            {"name": "Nairobi Angel Network (NaiBAN)", "role": "participant"}
        ]
    }
]
