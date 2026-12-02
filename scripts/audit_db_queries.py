"""Static audit: every Supabase query in the code vs the live database schema.
Reports tables / columns / embedded relations / RPCs / storage buckets the code
uses that don't exist in the database (the class of bug behind the Library
crash and the unsaved advisor messages).

1. Export the schema (Supabase SQL editor or Management API) to scripts/schema.json:
     select json_build_object(
       'cols', (select json_object_agg(t, cols) from (select table_name t, json_agg(column_name) cols
                from information_schema.columns where table_schema='public' group by 1) x),
       'fns', (select json_agg(distinct proname) from pg_proc where pronamespace='public'::regnamespace),
       'buckets', (select json_agg(id) from storage.buckets)) j
   and save the result as [{"j": …}].
2. python3 scripts/audit_db_queries.py [paths…]   (defaults: frontend/src, supabase/functions)

Known limits: queries combined in one Promise.all statement can bleed into each
other (false positives), and PostgREST FK-hint embeds (alias:fk_column(cols))
are reported as unknown relations; check those by hand.
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
ROOTS = sys.argv[1:] or [os.path.join(REPO, "frontend/src"), os.path.join(REPO, "supabase/functions")]
schema = json.load(open(os.path.join(HERE, "schema.json")))[0]["j"]
COLS = {t: set(c) for t, c in schema["cols"].items()}
FNS = set(schema["fns"])
BUCKETS = set(schema["buckets"])

FILTERS = r"eq|neq|gt|gte|lt|lte|like|ilike|is|in|contains|containedBy|overlaps|order|not|textSearch"
issues = []

def split_top(s):
    out, depth, cur = [], 0, ""
    for ch in s:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            out.append(cur.strip()); cur = ""
        else:
            cur += ch
    if cur.strip():
        out.append(cur.strip())
    return out

def check_select(table, sel, where):
    for part in split_top(sel.replace("\n", " ")):
        if not part or part == "*" or part.startswith("count"):
            continue
        part = re.sub(r"\s+", "", part)
        m = re.match(r"^(?:([\w]+):)?([\w]+)(?:!([\w]+))?(?:\((.*)\))?$", part)
        if not m:
            continue
        alias, name, _hint, inner = m.groups()
        name = name.split("::")[0]
        if inner is not None:  # embedded relation
            if name not in COLS:
                issues.append((where, f"relation '{name}' (embedded in {table}) does not exist"))
            else:
                check_select(name, inner, where)
        elif table in COLS and name not in COLS[table]:
            issues.append((where, f"column '{table}.{name}' does not exist"))

for root in ROOTS:
    for dp, _, files in os.walk(root):
        if "node_modules" in dp:
            continue
        for fn in files:
            if not fn.endswith((".ts", ".tsx")):
                continue
            path = os.path.join(dp, fn)
            src = open(path, encoding="utf-8").read()
            rel = os.path.relpath(path, REPO)
            line_of = lambda i: src.count("\n", 0, i) + 1
            for m in re.finditer(r"\.rpc\(\s*[\"'](\w+)[\"']", src):
                if m.group(1) not in FNS:
                    issues.append((f"{rel}:{line_of(m.start())}", f"RPC '{m.group(1)}' does not exist"))
            for m in re.finditer(r"storage\s*\.from\(\s*[\"']([\w-]+)[\"']", src):
                if m.group(1) not in BUCKETS:
                    issues.append((f"{rel}:{line_of(m.start())}", f"storage bucket '{m.group(1)}' does not exist"))
            for m in re.finditer(r"(?<!storage)\.from\(\s*[\"'](\w+)[\"']", src):
                if re.search(r"storage\s*$", src[max(0, m.start() - 12):m.start()]):
                    continue
                table = m.group(1)
                where = f"{rel}:{line_of(m.start())}"
                if table not in COLS:
                    issues.append((where, f"table '{table}' does not exist"))
                    continue
                # the query chain: until the statement ends
                end = len(src)
                for stop in (";\n", ";\r", "\n\n"):
                    k = src.find(stop, m.end())
                    if k != -1:
                        end = min(end, k)
                chain = src[m.end():min(end, m.end() + 2500)]
                for sm in re.finditer(r"\.select\(\s*([\"'`])(.*?)\1", chain, re.S):
                    check_select(table, sm.group(2), where)
                for fm in re.finditer(rf"\.({FILTERS})\(\s*[\"'](\w+)[\"']", chain):
                    col = fm.group(2)
                    if col not in COLS[table] and not col.startswith(("fts", "search")):
                        issues.append((where, f".{fm.group(1)}('{col}') — column '{table}.{col}' does not exist"))
                for om in re.finditer(r"\.or\(\s*[\"'`]([^\"'`]+)", chain):
                    for cond in om.group(1).split(","):
                        col = cond.split(".")[0].strip()
                        if col and "${" not in col and col not in COLS[table]:
                            issues.append((where, f".or() — column '{table}.{col}' does not exist"))
                for wm in re.finditer(r"\.(insert|update|upsert)\(\s*\{(.*?)\}\s*[,)]", chain, re.S):
                    body = wm.group(2)
                    depth, keys, cur = 0, [], ""
                    for ch in body:
                        if ch in "{[(":
                            depth += 1
                        elif ch in "}])":
                            depth -= 1
                        if ch == "," and depth == 0:
                            keys.append(cur); cur = ""
                        else:
                            cur += ch
                    keys.append(cur)
                    for kv in keys:
                        kv = kv.strip()
                        if not kv or kv.startswith("..."):
                            continue
                        km = re.match(r"^[\"']?(\w+)[\"']?\s*(:|$)", kv)
                        if km and km.group(1) not in COLS[table]:
                            issues.append((where, f".{wm.group(1)}() writes '{km.group(1)}' — column '{table}.{km.group(1)}' does not exist"))

seen = set()
for where, msg in sorted(issues):
    if (where, msg) in seen:
        continue
    seen.add((where, msg))
    print(f"{where}  {msg}")
print(f"\n{len(seen)} issue(s)")
