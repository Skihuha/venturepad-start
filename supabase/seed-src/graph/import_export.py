#!/usr/bin/env python3
"""
Knowledge graph: import a data export (Crunchbase, Briter Bridges,
startuplist.africa, an investor list, …) into the graph.

Works with CSV or XLSX and recognises three shapes by their column headers:
  • rounds      one row per funding round: company + investor list
                (Crunchbase "Funding Rounds" export, Briter deals export)
  • companies   one row per startup: company + its investors
                (Crunchbase "Companies" export "Top 5 Investors", Briter companies)
  • investors   one row per investor: investor + portfolio list
                (investor lists, Crunchbase "Investors" export)
Every edge is stored with evidence 'licensed_data' and the source name you pass,
so the UI shows e.g. "Crunchbase" or "Briter" next to it. Names that look like a
person (no firm words) become angels (entity_kind = person).

Usage:
  python3 -I import_export.py FILE --source "Crunchbase" [--shape rounds|companies|investors] [--dry-run]
"""
import csv
import json
import re
import sys
import urllib.error
import urllib.request

REF = "bujqxjqwhrisugtipdfn"

# header aliases (lower-case, punctuation-free)
COLS = {
    "company": ["organization name", "organisation name", "company", "company name", "startup", "startup name", "name of company", "investee", "target"],
    "company_site": ["organization website", "website", "company website", "startup website", "url", "domain", "homepage"],
    "company_country": ["headquarters country", "hq country", "country", "headquarters location", "location"],
    "company_sector": ["industries", "industry", "sector", "sectors", "industry groups", "vertical"],
    "investors": ["investor names", "investors", "top 5 investors", "all investors", "participating investors", "backers"],
    "leads": ["lead investors", "lead investor", "lead"],
    "investor": ["investor name", "investor", "fund", "fund name", "firm", "firm name", "angel"],
    "investor_site": ["investor website", "fund website", "firm website"],
    "investor_type": ["investor type", "type", "investor category"],
    "portfolio": ["portfolio companies", "portfolio", "investments", "notable investments", "portfolio highlights"],
    "round": ["funding type", "round", "round type", "stage", "series"],
    "amount": ["money raised in usd", "money raised", "amount raised usd", "amount usd", "amount", "deal size"],
    "date": ["announced date", "date", "deal date", "announced on", "closed date"],
    "source_url": ["source", "source url", "link", "transaction name url", "organization name url"],
}
FIRM_WORDS = re.compile(r"\b(capital|ventures?|partners|fund|funds|group|bank|holdings?|labs?|network|angels|foundation|"
                        r"investments?|management|equity|advisors?|accelerator|incubator|inc|llc|ltd|limited|plc|gmbh|sa|corp|"
                        r"company|co|trust|vc|syndicate|club|collective|fintech|global|africa|technologies|tech|studio|"
                        r"asset|assets|finance|financial|insurance|ministry|government|agency|university|programme|program|"
                        r"challenge|initiative|alliance|association|corporation|enterprises?|\&)\b", re.I)


def norm(h: str) -> str:
    return re.sub(r"[^a-z0-9 ]+", " ", (h or "").lower()).strip()


def pick(headers: list[str], key: str) -> str | None:
    hs = {norm(h): h for h in headers}
    for alias in COLS[key]:
        if alias in hs:
            return hs[alias]
    if key in ("investor", "investor_type"):
        return None  # these must match exactly ("Funding Type" is not an investor type)
    for alias in COLS[key]:  # loose: header contains alias
        for nh, h in hs.items():
            if alias in nh:
                return h
    return None


def split_names(cell: str) -> list[str]:
    if not cell:
        return []
    parts = re.split(r"\s*[,;|\n]\s*|\s+and\s+", str(cell))
    return [p.strip(" .\t\"'") for p in parts if 1 < len(p.strip()) <= 120]


def looks_like_person(name: str) -> bool:
    words = name.split()
    return 2 <= len(words) <= 4 and not FIRM_WORDS.search(name) and all(w[:1].isupper() for w in words if w[0].isalpha())


def read_rows(path: str) -> list[dict]:
    if path.lower().endswith((".xlsx", ".xlsm")):
        from openpyxl import load_workbook
        ws = load_workbook(path, read_only=True, data_only=True).worksheets[0]
        it = ws.iter_rows(values_only=True)
        headers = [str(h or "").strip() for h in next(it)]
        return [{headers[i]: ("" if v is None else str(v)) for i, v in enumerate(r) if i < len(headers)} for r in it]
    with open(path, newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def sql(q):
    req = urllib.request.Request(f"https://api.supabase.com/v1/projects/{REF}/database/query",
                                 data=json.dumps({"query": q}).encode(), method="POST",
                                 headers={"Authorization": "Bearer proxy-injected", "Content-Type": "application/json", "User-Agent": "graph-import"})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise RuntimeError(e.read().decode()[:500])


def main():
    if len(sys.argv) < 2 or "--source" not in sys.argv:
        sys.exit(__doc__)
    path = sys.argv[1]
    source = sys.argv[sys.argv.index("--source") + 1]
    dry = "--dry-run" in sys.argv
    rows = read_rows(path)
    if not rows:
        sys.exit("empty file")
    headers = list(rows[0].keys())
    col = {k: pick(headers, k) for k in COLS}
    shape = sys.argv[sys.argv.index("--shape") + 1] if "--shape" in sys.argv else (
        "investors" if col["investor"] and col["portfolio"] and not col["company"]
        else "rounds" if col["company"] and (col["investors"] or col["leads"]) and (col["round"] or col["date"])
        else "companies" if col["company"] and col["investors"] else None)
    print(f"{len(rows)} rows · shape={shape} · columns: " + ", ".join(f"{k}→{v}" for k, v in col.items() if v))
    if not shape:
        sys.exit("Couldn't tell the file's shape; pass --shape rounds|companies|investors")

    edges = []
    for r in rows:
        g = lambda k: (r.get(col[k]) or "").strip() if col[k] else ""
        src_url = g("source_url") or None
        if shape in ("rounds", "companies"):
            company = g("company")
            if not company:
                continue
            cextra = {"countries": [], "sectors": [s for s in split_names(g("company_sector"))][:6]}
            leads = set(n.lower() for n in split_names(g("leads")))
            for name in dict.fromkeys(split_names(g("investors")) + split_names(g("leads"))):
                iextra = {"investor_type": "angel"} if looks_like_person(name) else {}
                edges.append({"investor": {"name": name, "extra": iextra},
                              "company": {"name": company, "website": g("company_site") or None, "extra": cextra},
                              "edge": {"evidence": "licensed_data", "source_url": src_url, "source_name": source,
                                       "confidence": 0.9 if name.lower() in leads else 0.85}})
        else:
            inv = g("investor")
            if not inv:
                continue
            itype = g("investor_type").lower()
            iextra = {"investor_type": "angel"} if ("angel" in itype or "individual" in itype or (not itype and looks_like_person(inv))) else {}
            for company in split_names(g("portfolio")):
                edges.append({"investor": {"name": inv, "website": g("investor_site") or None, "extra": iextra},
                              "company": {"name": company},
                              "edge": {"evidence": "licensed_data", "source_url": src_url, "source_name": source, "confidence": 0.8}})
    angels = sum(1 for e in edges if e["investor"]["extra"].get("investor_type") == "angel")
    print(f"{len(edges)} investment links prepared ({angels} by people → angels)")
    if dry:
        print(json.dumps(edges[:3], indent=1))
        return
    sql(f"INSERT INTO public.graph_runs (source, notes) VALUES ({json.dumps(source).replace(chr(34), chr(39))}, 'export import: {shape}')")
    tot = {"investors_created": 0, "companies_created": 0, "edges_created": 0, "failed": 0}
    for k in range(0, len(edges), 250):
        payload = json.dumps(edges[k:k + 250]).replace("$gi$", "")
        res = sql(f"SELECT public.graph_ingest($gi${payload}$gi$::jsonb, $gi${source}$gi$) r")[0]["r"]
        for key in tot:
            tot[key] += res.get(key, 0)
        print(f"  {min(k + 250, len(edges))}/{len(edges)} → {tot}", flush=True)
    sql("SELECT public.refresh_graph_edges()")
    print("done", tot)


if __name__ == "__main__":
    main()
