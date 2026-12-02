#!/usr/bin/env python3
"""
Knowledge graph source: Wikidata (CC0). Pulls every "investor" statement
(P1951: company → investor) plus basic facts for both ends (website, country,
inception, industry, type) and writes them through public.graph_ingest, which
resolves each node (Wikidata Q-id → website domain → exact name) before
creating a thin profile.

Run: python3 -I wikidata_ingest.py [--limit N] [--dry-run]
Needs: query.wikidata.org reachable, and the Supabase Management API (token is
injected by the session proxy as "Bearer proxy-injected").
"""
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

REF = "bujqxjqwhrisugtipdfn"
SPARQL = "https://query.wikidata.org/sparql"
UA = "VenturePrepGraph/0.1 (knowledge-graph research; open data)"
LIMIT = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else None
DRY = "--dry-run" in sys.argv


def sparql(q: str, tries: int = 4):
    for t in range(tries):
        try:
            req = urllib.request.Request(SPARQL + "?" + urllib.parse.urlencode({"query": q}),
                                         headers={"Accept": "application/sparql-results+json", "User-Agent": UA})
            with urllib.request.urlopen(req, timeout=180) as r:
                return json.load(r)["results"]["bindings"]
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as e:
            wait = 10 * (t + 1)
            print(f"  sparql retry {t + 1} in {wait}s: {e}", flush=True)
            time.sleep(wait)
    raise RuntimeError("SPARQL failed")


def sql(q: str):
    req = urllib.request.Request(f"https://api.supabase.com/v1/projects/{REF}/database/query",
                                 data=json.dumps({"query": q}).encode(), method="POST",
                                 headers={"Authorization": "Bearer proxy-injected", "Content-Type": "application/json",
                                          "User-Agent": "graph-ingest"})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise RuntimeError(e.read().decode()[:500])


def qid(uri: str) -> str:
    return uri.rsplit("/", 1)[-1]


# ── 1. Edges ─────────────────────────────────────────────────────────────────
print("fetching investor statements…", flush=True)
edges = sparql("""
SELECT ?c ?i ?ref WHERE {
  ?c p:P1951 ?st . ?st ps:P1951 ?i .
  # Only businesses / organisations: P1951 is mostly EIB loan "projects",
  # buildings and artworks, which are not startups.
  FILTER EXISTS { ?c wdt:P31/wdt:P279* ?t . VALUES ?t { wd:Q4830453 wd:Q43229 } }
  FILTER NOT EXISTS { ?c wdt:P31 wd:Q170584 }
  OPTIONAL { ?st prov:wasDerivedFrom/pr:P854 ?ref . }
}""")
pairs = {}
for b in edges:
    key = (qid(b["c"]["value"]), qid(b["i"]["value"]))
    if key not in pairs or ("ref" in b and not pairs[key]):
        pairs[key] = b.get("ref", {}).get("value")
pairs = list(pairs.items())[:LIMIT] if LIMIT else list(pairs.items())
print(f"  {len(pairs)} company→investor pairs", flush=True)

# ── 2. Node facts (batched) ──────────────────────────────────────────────────
ids = sorted({c for (c, _), _ in pairs} | {i for (_, i), _ in pairs})
facts: dict[str, dict] = {}
TYPE_MAP = [("venture capital", "vc"), ("venture fund", "vc"), ("private equity", "pe"), ("accelerator", "accelerator"),
            ("incubator", "accelerator"), ("angel", "angel_network"), ("human", "angel"), ("sovereign", "sovereign_fund"),
            ("development finance", "dfi"), ("development bank", "dfi"), ("bank", "bank"), ("foundation", "foundation"),
            ("family office", "family_office"), ("government", "government"), ("corporate venture", "cvc")]
for k in range(0, len(ids), 300):
    batch = ids[k:k + 300]
    rows = sparql(f"""
SELECT ?e ?label ?desc ?site ?countryIso ?inception (GROUP_CONCAT(DISTINCT ?typeLabel; separator="|") AS ?types)
       (GROUP_CONCAT(DISTINCT ?industryLabel; separator="|") AS ?industries) WHERE {{
  VALUES ?e {{ {' '.join('wd:' + x for x in batch)} }}
  OPTIONAL {{ ?e rdfs:label ?label FILTER(lang(?label) = "en") }}
  OPTIONAL {{ ?e schema:description ?desc FILTER(lang(?desc) = "en") }}
  OPTIONAL {{ ?e wdt:P856 ?site }}
  OPTIONAL {{ ?e wdt:P17|wdt:P27 ?country . ?country wdt:P297 ?countryIso }}
  OPTIONAL {{ ?e wdt:P571 ?inception }}
  OPTIONAL {{ ?e wdt:P31 ?type . ?type rdfs:label ?typeLabel FILTER(lang(?typeLabel) = "en") }}
  OPTIONAL {{ ?e wdt:P452 ?ind . ?ind rdfs:label ?industryLabel FILTER(lang(?industryLabel) = "en") }}
}} GROUP BY ?e ?label ?desc ?site ?countryIso ?inception""")
    for b in rows:
        q = qid(b["e"]["value"])
        f = facts.setdefault(q, {"types": set(), "industries": set()})
        for fld in ("label", "desc", "site", "countryIso", "inception"):
            if fld in b and not f.get(fld):
                f[fld] = b[fld]["value"]
        f["types"] |= set(filter(None, b.get("types", {}).get("value", "").split("|")))
        f["industries"] |= set(filter(None, b.get("industries", {}).get("value", "").split("|")))
    print(f"  facts {min(k + 300, len(ids))}/{len(ids)}", flush=True)
    time.sleep(1)


def node(q: str, kind: str) -> dict | None:
    f = facts.get(q, {})
    name = f.get("label")
    if not name or name == q:
        return None
    extra = {"description": f.get("desc"), "external_url": f"https://www.wikidata.org/wiki/{q}",
             "source_url": f"https://www.wikidata.org/wiki/{q}"}
    if f.get("countryIso"):
        extra["hq_country"] = f["countryIso"]
        extra["countries"] = [f["countryIso"]]
    if f.get("industries"):
        extra["sectors"] = sorted(f["industries"])[:6]
    if kind == "company" and f.get("inception", "")[:4].isdigit():
        extra["founded_year"] = f["inception"][:4]
    if kind == "investor":
        types = " ".join(f.get("types", ())).lower()
        extra["investor_type"] = next((v for k, v in TYPE_MAP if k in types), "other" if types else "unknown")
    return {"name": name, "website": f.get("site"), "system": "wikidata", "external_id": q, "extra": extra}


rows = []
for (c, i), ref in pairs:
    com, inv = node(c, "company"), node(i, "investor")
    if not com or not inv:
        continue
    rows.append({"investor": inv, "company": com,
                 "edge": {"evidence": "open_data", "source_url": ref or f"https://www.wikidata.org/wiki/{c}",
                          "source_name": "Wikidata (CC0)", "confidence": 0.8 if ref else 0.7}})
print(f"{len(rows)} rows ready", flush=True)
if DRY:
    print(json.dumps(rows[:3], indent=1))
    sys.exit()

sql("INSERT INTO public.graph_runs (source, notes) VALUES ('wikidata', 'P1951 investor statements')")
totals = {"investors_created": 0, "companies_created": 0, "edges_created": 0, "failed": 0}
for k in range(0, len(rows), 250):
    payload = json.dumps(rows[k:k + 250]).replace("$gi$", "")
    res = sql(f"SELECT public.graph_ingest($gi${payload}$gi$::jsonb, 'wikidata') r")[0]["r"]
    for key in totals:
        totals[key] += res.get(key, 0)
    print(f"  ingested {min(k + 250, len(rows))}/{len(rows)} → {totals}", flush=True)
sql(f"""UPDATE public.graph_runs SET finished_at = now(), nodes_created = {totals['investors_created'] + totals['companies_created']},
        edges_created = {totals['edges_created']} WHERE source = 'wikidata' AND finished_at IS NULL""")
sql("SELECT public.refresh_graph_edges()")
print("done", totals, flush=True)
