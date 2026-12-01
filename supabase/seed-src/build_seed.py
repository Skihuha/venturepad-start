#!/usr/bin/env python3
"""
Builds the Lovable Cloud seed migrations for market intelligence + opportunities.

Sources (all read-only; nothing here is executed):
  backend/scripts/backfill_*.py         DEALS lists (parsed with ast, never imported)
  backend/scripts/add_global_investors  INVESTORS list
  backend/app/routers/investors.py      STATIC_INVESTORS list
  backend/data/seed/*.csv               M1 / E2 / E3 research files
  supabase/seed-src/recent_deals_2026.json
  supabase/seed-src/opportunities_2026-12.json
  --greencape  GreenCape Finance Database (xlsx)
  --cdfi       US Treasury CDFI certified list (xlsx)

Usage (from repo root):
  python3 -I supabase/seed-src/build_seed.py --greencape <xlsx> --cdfi <xlsx>

Writes:
  supabase/migrations/20261201090400_seed_market_intel.sql
  supabase/migrations/20261201090500_seed_investor_databases.sql
  supabase/migrations/20261201090600_seed_opportunities.sql

Every statement is idempotent: re-running only fills empty fields, never
overwrites values an admin has edited.
"""
from __future__ import annotations

import argparse
import ast
import csv
import json
import re
import sys
from collections import OrderedDict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS = ROOT / "supabase" / "migrations"
SEED_SRC = ROOT / "supabase" / "seed-src"
BACKEND = ROOT / "backend"

# ── Reference data ────────────────────────────────────────────────────────────
# Mirrors public.ref_countries in 20261201090200_market_intel_core.sql.
COUNTRIES = {
    "DZ": ["Algeria"], "AO": ["Angola"], "BJ": ["Benin"], "BW": ["Botswana"], "BF": ["Burkina Faso"],
    "BI": ["Burundi"], "CV": ["Cabo Verde", "Cape Verde"], "CM": ["Cameroon"],
    "CF": ["Central African Republic", "CAR"], "TD": ["Chad"], "KM": ["Comoros"],
    "CG": ["Congo", "Republic of the Congo", "Congo-Brazzaville"],
    "CD": ["DR Congo", "DRC", "Democratic Republic of the Congo", "Congo-Kinshasa"],
    "CI": ["Côte d'Ivoire", "Cote d'Ivoire", "Ivory Coast"], "DJ": ["Djibouti"], "EG": ["Egypt"],
    "GQ": ["Equatorial Guinea"], "ER": ["Eritrea"], "SZ": ["Eswatini", "Swaziland"], "ET": ["Ethiopia"],
    "GA": ["Gabon"], "GM": ["Gambia", "The Gambia"], "GH": ["Ghana"], "GN": ["Guinea"],
    "GW": ["Guinea-Bissau"], "KE": ["Kenya"], "LS": ["Lesotho"], "LR": ["Liberia"], "LY": ["Libya"],
    "MG": ["Madagascar"], "MW": ["Malawi"], "ML": ["Mali"], "MR": ["Mauritania"], "MU": ["Mauritius"],
    "MA": ["Morocco"], "MZ": ["Mozambique"], "NA": ["Namibia"], "NE": ["Niger"], "NG": ["Nigeria"],
    "RW": ["Rwanda"], "ST": ["São Tomé and Príncipe", "Sao Tome and Principe"], "SN": ["Senegal"],
    "SC": ["Seychelles"], "SL": ["Sierra Leone"], "SO": ["Somalia"], "ZA": ["South Africa", "SA", "RSA"],
    "SS": ["South Sudan"], "SD": ["Sudan"], "TZ": ["Tanzania"], "TG": ["Togo"], "TN": ["Tunisia"],
    "UG": ["Uganda"], "ZM": ["Zambia"], "ZW": ["Zimbabwe"],
    "US": ["United States", "USA", "United States of America", "U.S."], "CA": ["Canada"],
    "GB": ["United Kingdom", "UK", "England", "Great Britain"], "FR": ["France"], "DE": ["Germany"],
    "NL": ["Netherlands", "Holland"], "CH": ["Switzerland"], "SE": ["Sweden"], "DK": ["Denmark"],
    "NO": ["Norway"], "FI": ["Finland"], "BE": ["Belgium"], "LU": ["Luxembourg"], "IE": ["Ireland"],
    "ES": ["Spain"], "IT": ["Italy"], "PT": ["Portugal"], "AE": ["United Arab Emirates", "UAE", "Dubai"],
    "SA": ["Saudi Arabia", "KSA"], "QA": ["Qatar"], "IL": ["Israel"], "IN": ["India"], "CN": ["China"],
    "JP": ["Japan"], "SG": ["Singapore"], "KR": ["South Korea", "Korea"], "BR": ["Brazil"], "AU": ["Australia"],
}
_COUNTRY_LOOKUP = {}
for iso, names in COUNTRIES.items():
    _COUNTRY_LOOKUP[iso.lower()] = iso
    for n in names:
        _COUNTRY_LOOKUP.setdefault(n.lower(), iso)
# "SA" is ambiguous (South Africa vs Saudi Arabia ISO code). As a *name* in
# this data it means South Africa; ISO codes are only accepted upper-case below.
_COUNTRY_LOOKUP["sa"] = "ZA"

REGIONS = [
    (r"pan[\s-]*africa|^africa$|sub[\s-]*saharan", "AFRICA"),
    (r"east(ern)?\s+africa", "EAST_AFRICA"), (r"west(ern)?\s+africa", "WEST_AFRICA"),
    (r"southern\s+africa", "SOUTHERN_AFRICA"), (r"north(ern)?\s+africa|mena", "NORTH_AFRICA"),
    (r"central\s+africa", "CENTRAL_AFRICA"), (r"global|worldwide", "GLOBAL"),
    (r"emerging\s+markets", "EMERGING_MARKETS"),
]


def country_code(value: str | None) -> str | None:
    if not value:
        return None
    v = str(value).strip()
    if re.fullmatch(r"[A-Z]{2}", v) and v in COUNTRIES:
        return v
    hit = _COUNTRY_LOOKUP.get(v.lower())
    if hit:
        return hit
    for pat, code in REGIONS:
        if re.search(pat, v, re.I):
            return code
    return None


def country_codes(values) -> list[str]:
    out = []
    for v in values or []:
        for part in re.split(r"[|;,/]", str(v)):
            c = country_code(part)
            if c and c not in out:
                out.append(c)
    return out


SECTOR_RULES = [
    (r"insur", "Insurtech"), (r"fin|payment|bank|crypto|lend|credit|remit|wallet", "Fintech"),
    (r"agri|farm|food\s*security|aquacult", "Agritech"), (r"health|med|pharma|clinic", "Healthtech"),
    (r"clean|climate|energy|solar|power|renewable|green", "Climate & Energy"),
    (r"mobil|\bev\b|transport|ride", "Mobility"), (r"logist|freight|supply\s*chain|delivery", "Logistics"),
    (r"commerce|retail|marketplace", "E-commerce"), (r"edu|learn", "Edtech"),
    (r"enterprise|saas|b2b|software", "Enterprise & SaaS"), (r"telecom|connectiv", "Telecom"),
    (r"prop|real\s*estate|housing", "Proptech"), (r"\bai\b|artificial|data|analytics", "AI & Data"),
    (r"water|sanitation", "Water"), (r"waste|recycl", "Waste"), (r"space|satellite", "Space"),
    (r"robot", "Robotics"), (r"media|entertain|gaming|creator", "Media & Entertainment"),
    (r"manufactur|industrial", "Manufacturing"), (r"food|beverage|fmcg", "Food & Beverage"),
    (r"^all$|all\s*sectors|multiple|agnostic|generalist", "Sector Agnostic"),
]


def sector_name(value: str | None) -> str | None:
    if not value:
        return None
    v = str(value).strip()
    if not v or v.lower() in ("none", "null", "n/a", "-", "other"):
        return None
    for pat, name in SECTOR_RULES:
        if re.search(pat, v, re.I):
            return name
    return v.title()


def sector_names(values) -> list[str]:
    out = []
    for v in values or []:
        if v is None:
            continue
        for part in re.split(r"[|;,\n/]", str(v)):
            s = sector_name(part)
            if s and s not in out:
                out.append(s)
    return out


def slugify(name: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9]+", "-", name.lower()).strip("-")
    return s or "unnamed"


GENERIC_SUFFIX = {"vc", "ventures", "venture", "fund", "funds", "capital", "partners", "management", "llc", "ltd",
                  "limited", "inc", "group", "international", "global", "holdings", "investments", "studio"}


def match_key(slug: str) -> str:
    """'launch-africa-ventures' and 'launch-africa' share the key 'launch-africa'."""
    parts = slug.split("-")
    while len(parts) > 1 and parts[-1] in GENERIC_SUFFIX:
        parts.pop()
    return "-".join(parts)


def clean_name(name) -> str:
    return re.sub(r"\s+", " ", str(name or "")).strip().strip('"').strip()


def clean_url(u) -> str | None:
    if not u:
        return None
    u = str(u).strip()
    if not u or u.lower() in ("none", "n/a", "-", "#"):
        return None
    u = u.split()[0]
    if not re.match(r"^https?://", u, re.I):
        u = "https://" + u.lstrip("/")
    return u


# Known name variants seen in deal data → canonical investor slug.
ALIASES = {
    "partech africa": "partech-partners", "partech": "partech-partners",
    "norrsken22": "norrsken-foundation", "tlcom": "tlcom-capital",
    "kepple africa ventures": "kepple-africa", "rally cap ventures": "rally-cap",
    "ifc": "international-finance-corporation", "international finance corporation (ifc)": "international-finance-corporation",
    "bii": "british-international-investment", "british international investment (bii)": "british-international-investment",
    "fmo": "fmo-dutch-entrepreneurial-development-bank",
    "afdb": "african-development-bank", "african development bank (afdb)": "african-development-bank",
}

DFI_HINTS = re.compile(r"\b(ifc|fmo|proparco|deg|norfund|swedfund|bii|cdc group|afreximbank|afdb|"
                       r"african development bank|development bank|finnfund|bio invest|"
                       r"international finance corporation|british international investment|"
                       r"development finance|infraco|oikocredit|dutch entrepreneurial)\b", re.I)


def infer_type(name: str) -> str:
    n = name.lower()
    if DFI_HINTS.search(n):
        return "dfi"
    if "angel" in n and ("network" in n or n.endswith("angels") or "club" in n):
        return "angel_network"
    if "angel" in n:
        return "angel"
    if re.search(r"accelerator|techstars|y combinator|500 global|antler|founders factory|catalyst fund|launchpad", n):
        return "accelerator"
    if "foundation" in n:
        return "foundation"
    if re.search(r"\bbank\b|bank group", n):
        return "bank"
    if re.search(r"family office", n):
        return "family_office"
    if re.search(r"ventures?|capital|partners|\bvc\b|fund|invest|labs|holdings|equity|\bvs\b", n):
        return "vc"
    return "unknown"


# ── SQL helpers ───────────────────────────────────────────────────────────────
def q(v) -> str:
    if v is None or v == "":
        return "NULL"
    return "'" + str(v).replace("'", "''") + "'"


def num(v) -> str:
    if v is None or v == "":
        return "NULL"
    try:
        f = float(v)
    except (TypeError, ValueError):
        return "NULL"
    return str(int(f)) if f == int(f) else repr(f)


def arr(values) -> str:
    vals = [v for v in (values or []) if v not in (None, "")]
    if not vals:
        return "'{}'::text[]"
    return "ARRAY[" + ",".join(q(v) for v in vals) + "]::text[]"


def boolean(v) -> str:
    return "true" if v else "false"


def date_or_null(v) -> str:
    if not v:
        return "NULL"
    s = str(v)[:10]
    return q(s) + "::date" if re.fullmatch(r"\d{4}-\d{2}-\d{2}", s) else "NULL"


# ── Registry ─────────────────────────────────────────────────────────────────
class Registry:
    def __init__(self):
        self.investors: "OrderedDict[str, dict]" = OrderedDict()
        self.contacts: list[dict] = []
        self.companies: "OrderedDict[str, dict]" = OrderedDict()
        self.deals: "OrderedDict[str, dict]" = OrderedDict()
        self.portfolio: list[tuple[str, str, str, str | None]] = []
        self.db_slugs: list[str] = []  # investors touched by GreenCape / CDFI loaders
        self.keys: dict[str, str] = {}   # match_key -> first slug seen (fuzzy de-duplication)

    # Investors ---------------------------------------------------------------
    def investor(self, name: str, slug: str | None = None, **fields) -> str:
        name = clean_name(name)
        if not name:
            raise ValueError("empty investor name")
        if slug is None:
            slug = ALIASES.get(name.lower()) or slugify(name)
            # Merge obvious variants ("X" / "X Ventures" / "X VC") into the first one seen.
            # Not applied to explicit slugs (the CDFI loader passes its own, to keep
            # thousands of similarly named US institutions apart).
            slug = self.keys.setdefault(match_key(slug), slug)
        cur = self.investors.get(slug)
        if cur is None:
            cur = {"slug": slug, "name": name, "investor_type": "unknown", "countries_focus": [],
                   "sectors_focus": [], "stages_focus": [], "instruments": [], "tags": [],
                   "is_impact": False, "verification_status": "unverified", "source": "manual"}
            self.investors[slug] = cur
        for k, v in fields.items():
            if v in (None, "", []):
                continue
            if isinstance(v, list):
                for x in v:
                    if x not in cur.setdefault(k, []):
                        cur[k].append(x)
            elif k == "investor_type":
                if cur["investor_type"] == "unknown":
                    cur[k] = v
            elif k == "is_impact":
                cur[k] = cur[k] or bool(v)
            elif k == "verification_status":
                rank = {"unverified": 0, "source_cited": 1, "verified": 2}
                if rank[v] > rank[cur[k]]:
                    cur[k] = v
            elif k == "source":
                if cur["source"] == "manual":
                    cur[k] = v
            elif cur.get(k) in (None, ""):
                cur[k] = v
        return slug

    # Companies ---------------------------------------------------------------
    def company(self, name: str, **fields) -> str:
        name = clean_name(name)
        slug = slugify(name)
        cur = self.companies.setdefault(slug, {"slug": slug, "name": name, "countries": [], "sectors": []})
        for k, v in fields.items():
            if v in (None, "", []):
                continue
            if isinstance(v, list):
                for x in v:
                    if x not in cur[k]:
                        cur[k].append(x)
            elif cur.get(k) in (None, ""):
                cur[k] = v
        if not cur.get("hq_country") and cur["countries"]:
            first = next((c for c in cur["countries"] if len(c) == 2), None)
            if first:
                cur["hq_country"] = first
        return slug

    # Deals ---------------------------------------------------------------------
    def deal(self, company_slug: str, *, date: str | None, amount_usd, investors: list[tuple[str, str]],
             status: str, key: str | None = None, **fields) -> str:
        key = key or f"{company_slug}:{date or 'nodate'}:{int(float(amount_usd)) if amount_usd not in (None, '') else 'na'}"
        if key in self.deals:
            d = self.deals[key]
            for inv in investors:
                if inv[0] not in [i[0] for i in d["investors"]]:
                    d["investors"].append(inv)
            return key
        self.deals[key] = {"key": key, "company": company_slug, "date": date, "amount_usd": amount_usd,
                           "investors": list(investors), "status": status, **fields}
        return key


R = Registry()


# ── Loaders ──────────────────────────────────────────────────────────────────
def _ast_value(node):
    if isinstance(node, ast.Call) and getattr(node.func, "id", None) == "date":
        y, m, d = (a.value for a in node.args)
        return f"{y:04d}-{m:02d}-{d:02d}"
    if isinstance(node, ast.Dict):
        return {_ast_value(k): _ast_value(v) for k, v in zip(node.keys, node.values)}
    if isinstance(node, (ast.List, ast.Tuple)):
        return [_ast_value(x) for x in node.elts]
    if isinstance(node, ast.Constant):
        return node.value
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub):
        return -_ast_value(node.operand)
    if isinstance(node, ast.BinOp):  # e.g. 3 * 1_000_000 — numbers only, no eval
        left, right = _ast_value(node.left), _ast_value(node.right)
        if not all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in (left, right)):
            return None
        ops = {ast.Add: lambda a, b: a + b, ast.Sub: lambda a, b: a - b,
               ast.Mult: lambda a, b: a * b, ast.Div: lambda a, b: a / b}
        fn = ops.get(type(node.op))
        return fn(left, right) if fn else None
    return None


def module_constants(path: Path) -> dict:
    tree = ast.parse(path.read_text(encoding="utf-8"))
    out = {}
    for node in tree.body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            if isinstance(node.value, (ast.List, ast.Dict)):
                out[node.targets[0].id] = _ast_value(node.value)
    return out


FILE_SECTOR = {"agritech": "Agritech", "cleantech": "Climate & Energy", "enterprise": "Enterprise & SaaS",
               "healthtech": "Healthtech"}


def load_backfill_deals():
    rejections = set()
    bad = BACKEND / "scripts" / "backfill_known_bad_deals.py"
    if bad.exists():
        rejections = {k.lower() for k in module_constants(bad).get("REJECTIONS", {})}
    count = 0
    for path in sorted((BACKEND / "scripts").glob("backfill_*.py")):
        deals = module_constants(path).get("DEALS")
        if not isinstance(deals, list):
            continue
        file_sector = next((v for k, v in FILE_SECTOR.items() if k in path.name), None)
        for d in deals:
            name = clean_name(d.get("company_name"))
            if not name or name.lower() in rejections or d.get("status") == "rejected":
                continue
            countries = country_codes(d.get("operating_countries"))
            sectors = sector_names([d.get("sector")]) or ([file_sector] if file_sector else [])
            cslug = R.company(name, countries=countries, sectors=sectors)
            invs = []
            for inv in d.get("investor_names") or []:
                inv = clean_name(inv)
                if not inv:
                    continue
                s = R.investor(inv, investor_type=infer_type(inv), verification_status="source_cited",
                               source="deal_backfill")
                invs.append((s, "unknown"))
            R.deal(cslug, date=d.get("date_announced"), amount_usd=d.get("amount_usd"), investors=invs,
                   status="published", round_label=d.get("stage"), stage=d.get("stage"),
                   instrument=d.get("instrument"), amount_display=d.get("amount_display"),
                   source_url=d.get("source_url"), source_name=d.get("source_name"),
                   corroborating_url=d.get("corroborating_url"), data_source=path.name, precision="day")
            count += 1
    return count


def load_recent_deals():
    data = json.loads((SEED_SRC / "recent_deals_2026.json").read_text(encoding="utf-8"))
    for d in data["deals"]:
        countries = d.get("countries") or ([d["country"]] if d.get("country") else [])
        cslug = R.company(d["company"], countries=countries, hq_country=d.get("country"),
                          sectors=sector_names([d.get("sector")]))
        invs = []
        for inv in d.get("investors", []):
            s = R.investor(inv["name"], investor_type=infer_type(inv["name"]), verification_status="source_cited",
                           source="deal_research_2026")
            invs.append((s, inv.get("role", "unknown")))
        R.deal(cslug, date=d["date"], amount_usd=d.get("amount_usd"), investors=invs, status="published",
               round_label=d.get("stage"), stage=d.get("stage"), amount_display=d.get("amount_display"),
               source_url=d["source_url"], source_name=re.sub(r"^https?://(www\.)?([^/]+).*", r"\2", d["source_url"]),
               data_source="recent_deals_2026.json", precision=d.get("precision", "day"))
    return len(data["deals"])


def read_csv(name: str) -> list[dict]:
    p = BACKEND / "data" / "seed" / name
    if not p.exists():
        return []
    with p.open(encoding="utf-8", newline="") as fh:
        return list(csv.DictReader(fh))


STAGE_LABEL = {"pre_seed": "Pre-Seed", "seed": "Seed", "series_a": "Series A", "series_b": "Series B",
               "grant": "Grant", "bridge": "Bridge"}


def load_research_csvs():
    """M1/E2/E3 research files. Their deal source links don't match the real URL
    formats of the outlets they cite, so deals go in as pending_review (admin-only)
    until someone confirms them. Investor profiles + portfolio pages are kept."""
    n = 0
    for r in read_csv("m1_phase1_investors.csv"):
        R.investor(r["canonical_name"], investor_type=r.get("investor_type") if r.get("investor_type") in VALID_TYPES else None,
                   hq_country=country_code(r.get("hq_country")), website=clean_url(r.get("website")),
                   countries_focus=country_codes([r.get("operating_markets")]), description=r.get("description"),
                   source_url=clean_url(r.get("source_url")), source="research_m1")
        n += 1
    for r in read_csv("step_e3_profiles.csv"):
        R.investor(r["investor_org_name"], investor_type=r.get("investor_type") if r.get("investor_type") in VALID_TYPES else None,
                   hq_country=country_code(r.get("hq_country")), hq_city=r.get("hq_city"),
                   website=clean_url(r.get("website")), description=r.get("thesis_summary"),
                   ticket_min_usd=r.get("ticket_min_usd") or None, ticket_max_usd=r.get("ticket_max_usd") or None,
                   sectors_focus=sector_names([r.get("sectors")]), stages_focus=[s.strip() for s in (r.get("stages") or "").split("|") if s.strip()],
                   source_url=clean_url(r.get("source_url")), source="research_e3")
        n += 1
    for r in read_csv("step_e2_antler_profile.csv"):
        R.investor(r["investor_name"], investor_type="accelerator", hq_country=country_code(r.get("hq_country")),
                   hq_city=r.get("hq_city"), website=clean_url(r.get("website")), description=r.get("thesis_summary"),
                   ticket_min_usd=r.get("ticket_min_stated") or None, ticket_max_usd=r.get("ticket_max_stated") or None,
                   source_url=clean_url(r.get("source_url")), source="research_e2")
        n += 1
    for r in read_csv("step_e3_portfolio_listings.csv") + read_csv("step_e2_antler_portfolio_listings.csv"):
        inv = r.get("investor_org_name") or r.get("investor_name")
        comp = r.get("company_name")
        if not inv or not comp:
            continue
        islug = R.investor(inv)
        cslug = R.company(comp, countries=country_codes([r.get("company_hq_country")]),
                          website=clean_url(r.get("company_website")))
        status = {"active_stated": "active", "active": "active", "exited": "exited"}.get((r.get("portfolio_status") or "").lower(), "unknown")
        R.portfolio.append((islug, cslug, status, clean_url(r.get("source_url"))))
    # Deals (pending review)
    tickets: dict[str, list] = {}
    for t in read_csv("m1_phase2_tickets.csv"):
        tickets.setdefault(t["deal_key"], []).append(t)
    for r in read_csv("m1_phase2_deals.csv"):
        key = f"{r['company_name']}:{r['round_label']}"
        cslug = R.company(r["company_name"], countries=country_codes([r.get("country_iso2")]),
                          sectors=sector_names([r.get("sector")]))
        invs = []
        for t in tickets.get(key, []):
            s = R.investor(t["investor_name"], investor_type=infer_type(t["investor_name"]))
            invs.append((s, t.get("role") if t.get("role") in ("lead", "participant") else "unknown"))
        R.deal(cslug, key="m1:" + slugify(key), date=r.get("announced_date"), amount_usd=r.get("amount_usd") or None,
               investors=invs, status="pending_review", round_label=r.get("round_label"),
               stage=STAGE_LABEL.get(r.get("stage") or "", r.get("stage")), instrument=r.get("instrument_type"),
               source_url=clean_url(r.get("source_url")), evidence=r.get("evidence_excerpt"),
               data_source="m1_phase2_deals.csv", precision="day")
        n += 1
    for r in read_csv("step_e2_antler_investments.csv"):
        cslug = R.company(r["company_name"], countries=country_codes([r.get("company_hq_country"), r.get("company_operating_markets")]),
                          sectors=sector_names([r.get("company_sector")]), website=clean_url(r.get("company_website")),
                          founded_year=r.get("company_founded_year") or None)
        s = R.investor(r["investor_name"], investor_type="accelerator")
        R.deal(cslug, key="e2:" + slugify(r["deal_key"]), date=r.get("event_date"),
               amount_usd=r.get("round_total_original") if r.get("round_total_currency") == "USD" else None,
               investors=[(s, r.get("role") if r.get("role") in ("lead", "participant") else "unknown")],
               status="pending_review", round_label=r.get("round_label"),
               stage=STAGE_LABEL.get(r.get("stage") or "", r.get("stage")), instrument=r.get("instrument_type"),
               source_url=clean_url(r.get("source_url")), evidence=r.get("evidence_excerpt"),
               data_source="step_e2_antler_investments.csv", precision=r.get("date_precision") or "day")
        n += 1
    return n


VALID_TYPES = {"vc", "angel", "angel_network", "accelerator", "cvc", "pe", "dfi", "impact_fund", "family_office",
               "bank", "government", "sovereign_fund", "cdfi", "credit_union", "loan_fund", "foundation",
               "venture_debt", "other", "unknown"}
LISTING_TYPE = {"vcs": "vc", "angels": "angel", "accelerators": "accelerator", "grants": "foundation"}


def load_static_investors():
    n = 0
    for path, const in ((BACKEND / "app" / "routers" / "investors.py", "STATIC_INVESTORS"),
                        (BACKEND / "scripts" / "add_global_investors.py", "INVESTORS")):
        if not path.exists():
            continue
        for r in module_constants(path).get(const, []) or []:
            if r.get("category") in ("grants",):
                continue  # programmes, not investors — handled by opportunities
            name = r.get("organization") or r.get("name")
            if not name:
                continue
            slug = R.investor(name, investor_type=LISTING_TYPE.get(r.get("category"), "unknown"),
                              description=r.get("description"), website=clean_url(r.get("website")),
                              linkedin_url=clean_url(r.get("linkedin_url")),
                              countries_focus=country_codes(r.get("geography_focus")),
                              sectors_focus=sector_names(r.get("sector_focus_json")),
                              stages_focus=r.get("stage_focus") or [], ticket_display=r.get("amount_display"),
                              source_url=clean_url(r.get("source_url")), source="static_catalog")
            for pc in r.get("portfolio_companies") or []:
                pname = pc.get("name") if isinstance(pc, dict) else pc
                if pname:
                    R.portfolio.append((slug, R.company(pname), "unknown", clean_url(r.get("source_url"))))
            n += 1
    return n


def load_greencape(path: Path):
    import openpyxl  # noqa: local import so the rest works without it
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.worksheets[0]
    type_map = {"commercial bank": "bank", "dfi": "dfi", "government department": "government",
                "private equity": "pe", "sovereign fund": "sovereign_fund", "venture capital": "vc",
                "enterprise development programme": "other", "other": "other"}
    n = 0
    for row in ws.iter_rows(min_row=3, values_only=True):
        row = list(row) + [None] * 12
        ftype, name, desc, overview, sectors, instr, size, person, phone, email, web = row[:11]
        name = clean_name(name)
        if not name:
            continue
        description = " ".join(x for x in (clean_name(desc), clean_name(overview)) if x) or None
        instruments = []
        for part in re.split(r"[\n,/;]", str(instr or "")):
            p = part.strip().lower()
            if p and p not in instruments:
                instruments.append(p)
        itype = type_map.get(clean_name(ftype).lower(), "other")
        slug = R.investor(name, investor_type=itype, description=description, website=clean_url(web),
                          hq_country="ZA" if itype in ("bank", "government", "sovereign_fund") else None,
                          countries_focus=["ZA"], sectors_focus=sector_names([sectors]) or ["Sector Agnostic"],
                          instruments=instruments, ticket_display=(f"{clean_name(size)} (ZAR)" if size and clean_name(size).lower() not in ("depends", "") else None),
                          is_impact=True, tags=["green-finance", "south-africa"],
                          source="GreenCape Finance Database v7", verification_status="source_cited")
        R.db_slugs.append(slug)
        if person or phone or email:
            R.contacts.append({"slug": slug, "contact_name": clean_name(person) or None, "email": clean_name(email) or None,
                               "phone": clean_name(phone) or None, "address": None, "source": "GreenCape v7"})
        n += 1
    return n


def load_cdfi(path: Path):
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.worksheets[0]
    rows = list(ws.iter_rows(values_only=True))
    hdr_idx = next(i for i, r in enumerate(rows) if r and str(r[0]).strip() == "Organization Name")
    hdr = [str(h).strip() if h is not None else "" for h in rows[hdr_idx]]

    def col(r, name):
        try:
            return r[hdr.index(name)]
        except (ValueError, IndexError):
            return None

    type_map = {"bank or thrift": "bank", "credit union": "credit_union",
                "depository institution holding company": "bank", "bank holding company": "bank",
                "loan fund": "loan_fund", "venture capital fund": "vc", "venture capital": "vc"}
    seen_names: dict[str, int] = {}
    n = 0
    for r in rows[hdr_idx + 1:]:
        name = clean_name(col(r, "Organization Name"))
        if not name:
            continue
        ftype = clean_name(col(r, "Financial Institution Type"))
        city = clean_name(col(r, "City")).title() or None
        state = clean_name(col(r, "State")).upper() or None
        native = clean_name(col(r, "Native CDFI (Y/N)")).upper() == "Y"
        itype = type_map.get(ftype.lower(), "cdfi")
        slug = slugify(name)
        seen_names[slug] = seen_names.get(slug, 0) + 1
        if seen_names[slug] > 1 or slug in R.investors:
            slug = slugify(f"{name} {state or ''} cdfi")
        where = ", ".join(x for x in (city, state) if x)
        desc = (f"US Treasury-certified Community Development Financial Institution ({ftype or 'CDFI'})"
                f"{' based in ' + where if where else ''}. CDFIs provide loans, investment and banking to businesses "
                f"and communities in underserved US markets — relevant to founders with a US entity (e.g. a Delaware "
                f"company) and US operations or customers.")
        tags = ["cdfi", "us-only"] + (["native-cdfi"] if native else [])
        R.investor(name, slug=slug, investor_type=itype, description=desc,
                   website=clean_url(col(r, "Organization Website")), hq_country="US", hq_city=city, hq_region=state,
                   countries_focus=["US"], instruments=(["equity"] if itype == "vc" else ["debt"]),
                   is_impact=True, tags=tags, source="US Treasury CDFI Fund certified list (2021-04-14)",
                   verification_status="source_cited")
        R.db_slugs.append(slug)
        addr = ", ".join(x for x in (clean_name(col(r, "Address1")), clean_name(col(r, "Address2")), city, state,
                                     clean_name(col(r, "Zipcode")).replace("--", "-")) if x)
        if addr:
            R.contacts.append({"slug": slug, "contact_name": None, "email": None, "phone": None, "address": addr,
                               "source": "CDFI Fund 2021"})
        n += 1
    return n


# ── Emitters ─────────────────────────────────────────────────────────────────
INV_COLS = ["slug", "name", "investor_type", "description", "website", "linkedin_url", "hq_country", "hq_city",
            "hq_region", "countries_focus", "sectors_focus", "stages_focus", "instruments", "ticket_min_usd",
            "ticket_max_usd", "ticket_display", "application_url", "is_impact", "tags", "source", "source_url",
            "verification_status", "last_verified_at"]


def investor_values(i: dict) -> str:
    vals = []
    for c in INV_COLS:
        v = i.get(c)
        if c in ("countries_focus", "sectors_focus", "stages_focus", "instruments", "tags"):
            vals.append(arr(v))
        elif c in ("ticket_min_usd", "ticket_max_usd"):
            vals.append(num(v))
        elif c == "is_impact":
            vals.append(boolean(v))
        elif c == "investor_type":
            vals.append(q(v if v in VALID_TYPES else "unknown"))
        elif c == "last_verified_at":
            vals.append(q(v) + "::timestamptz" if v else "NULL::timestamptz")
        else:
            vals.append(q(v))
    return "(" + ", ".join(vals) + ")"


INV_UPSERT = """ON CONFLICT (slug) DO UPDATE SET
  investor_type   = CASE WHEN investors.investor_type = 'unknown' THEN EXCLUDED.investor_type ELSE investors.investor_type END,
  description     = coalesce(investors.description, EXCLUDED.description),
  website         = coalesce(investors.website, EXCLUDED.website),
  linkedin_url    = coalesce(investors.linkedin_url, EXCLUDED.linkedin_url),
  hq_country      = coalesce(investors.hq_country, EXCLUDED.hq_country),
  hq_city         = coalesce(investors.hq_city, EXCLUDED.hq_city),
  hq_region       = coalesce(investors.hq_region, EXCLUDED.hq_region),
  countries_focus = ARRAY(SELECT DISTINCT unnest(investors.countries_focus || EXCLUDED.countries_focus)),
  sectors_focus   = ARRAY(SELECT DISTINCT unnest(investors.sectors_focus || EXCLUDED.sectors_focus)),
  stages_focus    = ARRAY(SELECT DISTINCT unnest(investors.stages_focus || EXCLUDED.stages_focus)),
  instruments     = ARRAY(SELECT DISTINCT unnest(investors.instruments || EXCLUDED.instruments)),
  tags            = ARRAY(SELECT DISTINCT unnest(investors.tags || EXCLUDED.tags)),
  ticket_min_usd  = coalesce(investors.ticket_min_usd, EXCLUDED.ticket_min_usd),
  ticket_max_usd  = coalesce(investors.ticket_max_usd, EXCLUDED.ticket_max_usd),
  ticket_display  = coalesce(investors.ticket_display, EXCLUDED.ticket_display),
  application_url = coalesce(investors.application_url, EXCLUDED.application_url),
  is_impact       = investors.is_impact OR EXCLUDED.is_impact,
  source_url      = coalesce(investors.source_url, EXCLUDED.source_url),
  verification_status = CASE WHEN investors.verification_status = 'unverified' THEN EXCLUDED.verification_status ELSE investors.verification_status END,
  last_verified_at = coalesce(investors.last_verified_at, EXCLUDED.last_verified_at);"""


def chunks(seq, n):
    for i in range(0, len(seq), n):
        yield seq[i:i + n]


def emit_investors(slugs: list[str]) -> list[str]:
    out = []
    for batch in chunks(slugs, 200):
        out.append("INSERT INTO public.investors (" + ", ".join(INV_COLS) + ") VALUES\n  " +
                   ",\n  ".join(investor_values(R.investors[s]) for s in batch) + "\n" + INV_UPSERT)
    return out


def emit_contacts(contacts: list[dict]) -> list[str]:
    out = []
    seen, unique = set(), []
    for c in contacts:  # the same contact can appear twice in a source sheet
        k = (c["slug"], (c["email"] or "").lower(), c["phone"] or "", c["address"] or "")
        if k not in seen:
            seen.add(k)
            unique.append(c)
    contacts = unique
    for batch in chunks(contacts, 200):
        rows = ",\n  ".join(f"({q(c['slug'])}, {q(c['contact_name'])}, {q(c['email'])}, {q(c['phone'])}, {q(c['address'])}, {q(c['source'])})"
                            for c in batch)
        out.append(f"""INSERT INTO public.investor_contacts (investor_id, contact_name, email, phone, address, source)
SELECT i.id, v.contact_name, v.email, v.phone, v.address, v.source
FROM (VALUES
  {rows}
) AS v(slug, contact_name, email, phone, address, source)
JOIN public.investors i ON i.slug = v.slug
WHERE NOT EXISTS (
  SELECT 1 FROM public.investor_contacts c
  WHERE c.investor_id = i.id AND coalesce(c.email, '') = coalesce(v.email, '')
    AND coalesce(c.phone, '') = coalesce(v.phone, '') AND coalesce(c.address, '') = coalesce(v.address, ''));""")
    return out


def emit_market_intel(core_slugs: list[str]) -> str:
    parts = [HEADER.format(title="Seed: companies, deals, investors from repo research data")]
    parts += emit_investors(core_slugs)
    # Companies
    for batch in chunks(list(R.companies.values()), 200):
        rows = ",\n  ".join(
            f"({q(c['slug'])}, {q(c['name'])}, {q(c.get('hq_country'))}, {arr(c['countries'])}, {arr(c['sectors'])}, "
            f"{q(c.get('website'))}, {num(c.get('founded_year'))})" for c in batch)
        parts.append(f"""INSERT INTO public.companies (slug, name, hq_country, countries, sectors, website, founded_year) VALUES
  {rows}
ON CONFLICT (slug) DO UPDATE SET
  hq_country   = coalesce(companies.hq_country, EXCLUDED.hq_country),
  countries    = ARRAY(SELECT DISTINCT unnest(companies.countries || EXCLUDED.countries)),
  sectors      = ARRAY(SELECT DISTINCT unnest(companies.sectors || EXCLUDED.sectors)),
  website      = coalesce(companies.website, EXCLUDED.website),
  founded_year = coalesce(companies.founded_year, EXCLUDED.founded_year);""")
    # Deals
    for batch in chunks(list(R.deals.values()), 150):
        rows = ",\n  ".join(
            f"({q(d['key'])}, {q(d['company'])}, {q(d.get('round_label'))}, {q(d.get('stage'))}, {q(d.get('instrument'))}, "
            f"{num(d.get('amount_usd'))}::numeric, {q(d.get('amount_display'))}, {date_or_null(d.get('date'))}, "
            f"{q(d.get('precision') if d.get('precision') in ('day','month','quarter','year') else 'day')}, "
            f"{q(d.get('source_url'))}, {q(d.get('source_name'))}, {q(d.get('corroborating_url'))}, {q(d.get('evidence'))}, "
            f"{q(d['status'])}, {q(d.get('data_source'))})" for d in batch)
        parts.append(f"""INSERT INTO public.deals (dedupe_key, company_id, round_label, stage, instrument, amount_usd, amount_display,
                          date_announced, date_precision, source_url, source_name, corroborating_url, evidence,
                          status, data_source)
SELECT v.k, c.id, v.round_label, v.stage, v.instrument, v.amount_usd, v.amount_display, v.date_announced,
       v.date_precision, v.source_url, v.source_name, v.corroborating_url, v.evidence, v.status, v.data_source
FROM (VALUES
  {rows}
) AS v(k, company_slug, round_label, stage, instrument, amount_usd, amount_display, date_announced, date_precision,
       source_url, source_name, corroborating_url, evidence, status, data_source)
JOIN public.companies c ON c.slug = v.company_slug
ON CONFLICT (dedupe_key) DO NOTHING;""")
    links = [(d["key"], s, role) for d in R.deals.values() for s, role in d["investors"]]
    for batch in chunks(links, 300):
        rows = ",\n  ".join(f"({q(k)}, {q(s)}, {q(r)})" for k, s, r in batch)
        parts.append(f"""INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, v.role
FROM (VALUES
  {rows}
) AS v(k, slug, role)
JOIN public.deals d ON d.dedupe_key = v.k
JOIN public.investors i ON i.slug = v.slug
ON CONFLICT (deal_id, investor_id) DO NOTHING;""")
    pf = list(OrderedDict(((i, c), (i, c, s, u)) for i, c, s, u in R.portfolio).values())
    for batch in chunks(pf, 300):
        rows = ",\n  ".join(f"({q(i)}, {q(c)}, {q(s)}, {q(u)})" for i, c, s, u in batch)
        parts.append(f"""INSERT INTO public.investor_portfolio (investor_id, company_id, status, source_url)
SELECT i.id, c.id, v.status, v.source_url
FROM (VALUES
  {rows}
) AS v(inv, comp, status, source_url)
JOIN public.investors i ON i.slug = v.inv
JOIN public.companies c ON c.slug = v.comp
ON CONFLICT (investor_id, company_id) DO NOTHING;""")
    return "\n\n".join(parts) + "\n"


def emit_databases() -> str:
    slugs = list(OrderedDict.fromkeys(R.db_slugs))
    parts = [HEADER.format(title="Seed: GreenCape Finance Database v7 (ZA green finance) + US Treasury CDFI list (2021)")]
    parts.append("-- GreenCape contacts and CDFI addresses go to investor_contacts (signed-in users only).")
    parts += emit_investors(slugs)
    parts += emit_contacts(R.contacts)
    return "\n\n".join(parts) + "\n"


def emit_opportunities() -> str:
    data = json.loads((SEED_SRC / "opportunities_2026-12.json").read_text(encoding="utf-8"))
    verified = data["verified_on"]
    parts = [HEADER.format(title=f"Seed: opportunities checked on {verified}")]
    rows = []
    for o in data["items"]:
        rolling = bool(o.get("is_rolling"))
        rows.append("(" + ", ".join([
            q(o["slug"]), q(o["title"]), q(o["organization"]), q(o["type"]), q(o.get("description")),
            q(o.get("amount_display")), num(o.get("amount_max_usd")) + "::numeric", boolean(o.get("is_equity_free")),
            boolean(o.get("is_impact")), arr(o.get("countries")), arr(o.get("sectors")), arr(o.get("stages")),
            q(o.get("eligibility")), q(o["source_url"]), q(o.get("application_url")), date_or_null(o.get("opens_at")),
            date_or_null(o.get("deadline")), q(o.get("deadline_note")), boolean(rolling),
            (q(verified) + "::timestamptz") if rolling else "NULL::timestamptz",
            q(o.get("status", "needs_review")), q(verified) + "::timestamptz",
            q("Checked by web search on " + verified), q("research_" + verified),
        ]) + ")")
    parts.append("""INSERT INTO public.opportunities (slug, title, organization, type, description, amount_display, amount_max_usd,
  is_equity_free, is_impact, countries, sectors, stages, eligibility, source_url, application_url, opens_at,
  deadline, deadline_note, is_rolling, rolling_confirmed_at, status, last_verified_at, verification_note, data_source)
VALUES
  """ + ",\n  ".join(rows) + "\nON CONFLICT (slug) DO NOTHING;")
    # Link opportunities to investor profiles when the organisation is a known investor.
    parts.append("""UPDATE public.opportunities o SET investor_id = i.id
FROM public.investors i
WHERE o.investor_id IS NULL AND lower(i.name) = lower(o.organization);""")
    return "\n\n".join(parts) + "\n"


HEADER = """-- ─────────────────────────────────────────────────────────────────────────────
-- {title}
-- GENERATED by supabase/seed-src/build_seed.py — edit the sources, then re-run it.
-- Idempotent: safe to re-apply; only fills empty fields, never overwrites edits.
-- ─────────────────────────────────────────────────────────────────────────────"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--greencape", type=Path)
    ap.add_argument("--cdfi", type=Path)
    a = ap.parse_args()

    stats = {
        "static investors": load_static_investors(),
        "backfill deals": load_backfill_deals(),
        "recent deals": load_recent_deals(),
        "research csv rows": load_research_csvs(),
    }
    core_slugs = list(R.investors)
    if a.greencape:
        stats["greencape"] = load_greencape(a.greencape)
    if a.cdfi:
        stats["cdfi"] = load_cdfi(a.cdfi)
    (MIGRATIONS / "20261201090400_seed_market_intel.sql").write_text(emit_market_intel(core_slugs), encoding="utf-8")
    if a.greencape or a.cdfi:
        # Entities that already exist from deal data get GreenCape/CDFI facts merged by the upsert.
        (MIGRATIONS / "20261201090500_seed_investor_databases.sql").write_text(emit_databases(), encoding="utf-8")
    (MIGRATIONS / "20261201090600_seed_opportunities.sql").write_text(emit_opportunities(), encoding="utf-8")

    pub = sum(1 for d in R.deals.values() if d["status"] == "published")
    stats.update({"investors total": len(R.investors), "investors from deals/research": len(core_slugs),
                  "companies": len(R.companies), "deals": len(R.deals), "deals published": pub,
                  "deal-investor links": sum(len(d["investors"]) for d in R.deals.values()),
                  "portfolio links": len(R.portfolio), "contacts": len(R.contacts)})
    for k, v in stats.items():
        print(f"{k:32s} {v}")


if __name__ == "__main__":
    sys.exit(main())
