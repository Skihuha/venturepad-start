#!/usr/bin/env python3
"""
Knowledge graph source: angels and individual investors from Wikidata (CC0).
People whose occupation is angel investor (Q778274) or venture capitalist
(Q16023665), plus every person recorded as an investor in a company (P1951).
For each person:
  • investments: companies that list them as investor (P1951) or that they own
    a stake in (P1830 "owner of", businesses only)
  • affiliations: employer (P108) / member of (P463) / founder of (P112 inverse)
    organisations that are investors (venture/PE/accelerator/angel network/fund)
Written through graph_ingest / graph_ingest_affiliations (same resolver).

Run: python3 -I wikidata_angels.py
"""
import json
import time
import urllib.error
import urllib.parse
import urllib.request

REF = "bujqxjqwhrisugtipdfn"
SPARQL = "https://query.wikidata.org/sparql"
UA = "VenturePrepGraph/0.1 (knowledge-graph research; open data)"
INVESTOR_ORG = ("venture", "private equity", "investment", "capital", "accelerator", "incubator", "angel", "fund",
                "asset management", "holding company", "family office", "syndicate")


def sparql(q, tries=4):
    for t in range(tries):
        try:
            req = urllib.request.Request(SPARQL + "?" + urllib.parse.urlencode({"query": q}),
                                         headers={"Accept": "application/sparql-results+json", "User-Agent": UA})
            with urllib.request.urlopen(req, timeout=180) as r:
                return json.load(r)["results"]["bindings"]
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as e:
            print(f"  sparql retry {t + 1}: {e}", flush=True)
            time.sleep(10 * (t + 1))
    raise RuntimeError("SPARQL failed")


def sql(q):
    req = urllib.request.Request(f"https://api.supabase.com/v1/projects/{REF}/database/query",
                                 data=json.dumps({"query": q}).encode(), method="POST",
                                 headers={"Authorization": "Bearer proxy-injected", "Content-Type": "application/json",
                                          "User-Agent": "graph-ingest"})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise RuntimeError(e.read().decode()[:500])


qid = lambda uri: uri.rsplit("/", 1)[-1]
v = lambda b, k: b[k]["value"] if k in b else None

PEOPLE = """
  { ?p wdt:P106 wd:Q778274 } UNION { ?p wdt:P106 wd:Q16023665 } UNION { ?c wdt:P1951 ?p . ?p wdt:P31 wd:Q5 }
  ?p wdt:P31 wd:Q5 .
"""

print("people + investments…", flush=True)
inv_rows = sparql(f"""
SELECT DISTINCT ?p ?pLabel ?pDesc ?pSite ?pCountry ?c ?cLabel ?cDesc ?cSite ?cCountry ?cInception ?how WHERE {{
  {PEOPLE}
  {{ ?c wdt:P1951 ?p . BIND("investor" AS ?how) }}
  UNION {{ ?p wdt:P1830 ?c . ?c wdt:P31/wdt:P279* wd:Q4830453 . BIND("owner" AS ?how) }}
  OPTIONAL {{ ?p schema:description ?pDesc FILTER(lang(?pDesc) = "en") }}
  OPTIONAL {{ ?p wdt:P856 ?pSite }}
  OPTIONAL {{ ?p wdt:P27/wdt:P297 ?pCountry }}
  OPTIONAL {{ ?c schema:description ?cDesc FILTER(lang(?cDesc) = "en") }}
  OPTIONAL {{ ?c wdt:P856 ?cSite }}
  OPTIONAL {{ ?c wdt:P17/wdt:P297 ?cCountry }}
  OPTIONAL {{ ?c wdt:P571 ?cInception }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". ?p rdfs:label ?pLabel . ?c rdfs:label ?cLabel . }}
}}""")
print(f"  {len(inv_rows)} person→company rows", flush=True)

print("affiliations…", flush=True)
people_ids = sorted({qid(b["p"]["value"]) for b in sparql(f"SELECT DISTINCT ?p WHERE {{ {PEOPLE} }}")})
print(f"  {len(people_ids)} people", flush=True)
aff_rows = []
for k in range(0, len(people_ids), 50):
    batch = " ".join("wd:" + x for x in people_ids[k:k + 50])
    aff_rows += sparql(f"""
SELECT ?p ?pLabel ?pDesc ?pCountry ?o ?oLabel ?rel WHERE {{
  VALUES ?p {{ {batch} }}
  {{ ?p wdt:P108 ?o . BIND("partner" AS ?rel) }} UNION {{ ?p wdt:P463 ?o . BIND("member" AS ?rel) }}
  UNION {{ ?o wdt:P112 ?p . BIND("founder" AS ?rel) }}
  OPTIONAL {{ ?p rdfs:label ?pLabel FILTER(lang(?pLabel) = "en") }}
  OPTIONAL {{ ?o rdfs:label ?oLabel FILTER(lang(?oLabel) = "en") }}
  OPTIONAL {{ ?p schema:description ?pDesc FILTER(lang(?pDesc) = "en") }}
  OPTIONAL {{ ?p wdt:P27/wdt:P297 ?pCountry }}
}}""")
    time.sleep(1)
# organisation types / website / country, in a second, light pass
org_ids = sorted({qid(b["o"]["value"]) for b in aff_rows})
org_info = {}
for k in range(0, len(org_ids), 150):
    batch = " ".join("wd:" + x for x in org_ids[k:k + 150])
    for b in sparql(f"""
SELECT ?o ?site ?country (GROUP_CONCAT(DISTINCT ?tLabel; separator="|") AS ?types) WHERE {{
  VALUES ?o {{ {batch} }}
  OPTIONAL {{ ?o wdt:P31 ?t . ?t rdfs:label ?tLabel FILTER(lang(?tLabel) = "en") }}
  OPTIONAL {{ ?o wdt:P856 ?site }}
  OPTIONAL {{ ?o wdt:P17/wdt:P297 ?country }}
}} GROUP BY ?o ?site ?country"""):
        o = qid(b["o"]["value"])
        info = org_info.setdefault(o, {"types": ""})
        info["types"] += "|" + (v(b, "types") or "")
        info.setdefault("site", v(b, "site"))
        info.setdefault("country", v(b, "country"))
    time.sleep(1)
for b in aff_rows:
    info = org_info.get(qid(b["o"]["value"]), {})
    b["types"] = {"value": info.get("types", "")}
    if info.get("site"):
        b["oSite"] = {"value": info["site"]}
    if info.get("country"):
        b["oCountry"] = {"value": info["country"]}
print(f"  {len(aff_rows)} person→organisation rows", flush=True)


def person(b):
    q = qid(v(b, "p"))
    name = v(b, "pLabel")
    if not name or name == q:
        return None
    extra = {"description": v(b, "pDesc"), "investor_type": "angel", "external_url": f"https://www.wikidata.org/wiki/{q}",
             "source_url": f"https://www.wikidata.org/wiki/{q}"}
    if v(b, "pCountry"):
        extra.update(hq_country=v(b, "pCountry"), countries=[v(b, "pCountry")])
    return {"name": name, "website": v(b, "pSite"), "system": "wikidata", "external_id": q, "extra": extra}


rows = []
for b in inv_rows:
    p = person(b)
    cq = qid(v(b, "c"))
    cname = v(b, "cLabel")
    if not p or not cname or cname == cq:
        continue
    cextra = {"description": v(b, "cDesc"), "external_url": f"https://www.wikidata.org/wiki/{cq}", "source_url": f"https://www.wikidata.org/wiki/{cq}"}
    if v(b, "cCountry"):
        cextra.update(hq_country=v(b, "cCountry"), countries=[v(b, "cCountry")])
    if (v(b, "cInception") or "")[:4].isdigit():
        cextra["founded_year"] = v(b, "cInception")[:4]
    rows.append({"investor": p, "company": {"name": cname, "website": v(b, "cSite"), "system": "wikidata", "external_id": cq, "extra": cextra},
                 "edge": {"evidence": "open_data", "source_url": f"https://www.wikidata.org/wiki/{cq}", "source_name": "Wikidata (CC0)",
                          "confidence": 0.75 if v(b, "how") == "investor" else 0.6}})

affs = []
for b in aff_rows:
    types = (v(b, "types") or "").lower()
    if not any(k in types for k in INVESTOR_ORG):
        continue  # only organisations that invest (not universities, governments, clubs…)
    p = person(b)
    oq = qid(v(b, "o"))
    oname = v(b, "oLabel")
    if not p or not oname or oname == oq:
        continue
    oextra = {"external_url": f"https://www.wikidata.org/wiki/{oq}", "source_url": f"https://www.wikidata.org/wiki/{oq}"}
    if v(b, "oCountry"):
        oextra.update(hq_country=v(b, "oCountry"), countries=[v(b, "oCountry")])
    affs.append({"person": p, "org": {"name": oname, "website": v(b, "oSite"), "system": "wikidata", "external_id": oq, "extra": oextra},
                 "role": v(b, "rel"), "source_url": f"https://www.wikidata.org/wiki/{qid(v(b, 'p'))}",
                 "source_name": "Wikidata (CC0)", "confidence": 0.75})

print(f"{len(rows)} investments, {len(affs)} affiliations ready", flush=True)
sql("INSERT INTO public.graph_runs (source, notes) VALUES ('wikidata_angels', 'angels / individual investors')")
tot = {"investors_created": 0, "companies_created": 0, "edges_created": 0, "failed": 0}
for k in range(0, len(rows), 250):
    payload = json.dumps(rows[k:k + 250]).replace("$gi$", "")
    res = sql(f"SELECT public.graph_ingest($gi${payload}$gi$::jsonb, 'wikidata') r")[0]["r"]
    for key in tot:
        tot[key] += res.get(key, 0)
print("investments:", tot, flush=True)
atot = {"affiliations": 0, "failed": 0}
for k in range(0, len(affs), 250):
    payload = json.dumps(affs[k:k + 250]).replace("$gi$", "")
    res = sql(f"SELECT public.graph_ingest_affiliations($gi${payload}$gi$::jsonb, 'wikidata') r")[0]["r"]
    for key in atot:
        atot[key] += res.get(key, 0)
print("affiliations:", atot, flush=True)
sql(f"""UPDATE public.graph_runs SET finished_at = now(), edges_created = {tot['edges_created'] + atot['affiliations']},
        nodes_created = {tot['investors_created'] + tot['companies_created']} WHERE source = 'wikidata_angels' AND finished_at IS NULL""")
sql("SELECT public.refresh_graph_edges()")
print("done", flush=True)
