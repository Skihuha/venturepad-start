#!/usr/bin/env python3
"""Writes docs/DATA_DICTIONARY.md from a migrated database, so it can't drift from the schema.

  KEEP=1 supabase/tests/run.sh && scripts/db/data-dictionary.py      (reads container vp-db-test)
  DB_NAME=<container> scripts/db/data-dictionary.py

What a table is for comes from PURPOSE below; add a line when you add an important table."""
import json, os, subprocess, pathlib, collections

PURPOSE = """
profiles|People|One row per account: name, email, country. Owns the name.
founder_profiles|People|What a founder told us about their company: sector, stage, country, raise, opt-in to be seen by investors.
investor_profiles|People|An investor's thesis, cheque range and claimed fund.
advisor_profiles|People|An advisor's public profile. Visible to every signed-in person.
user_roles|People|The role that decides what an account may do. Changed by admins only.
users|People|Old copy of accounts (id, email, role) that older tables still point at. To be retired.
founder_goals|People|A founder's goal, 30-day win and practice times.
user_goals|People|The same for investors, accelerators and advisors.
email_prefs|People|Which emails a person agreed to.
login_history|People|Sign-ins, 12 months.
test_accounts|People|Accounts made for testing, kept out of analytics.
vault_files|Files|A document in a Founder Vault. storage_path must sit in the owner's folder.
vault_file_versions|Files|Earlier versions of a document.
vault_file_pages|Files|Text of each page, for search and Gee.
vault_identity|Files|Company registration details a founder stored.
dataroom_rooms|Files|A data room: name, stage, round, branding.
dataroom_room_items|Files|Which files are in which room.
dataroom_shares|Files|A link to a room or file: who for, password hash, expiry, what it shows.
dataroom_views|Files|Visits to a link.
dataroom_page_views|Files|Time spent per page.
dataroom_questions|Files|Questions investors asked in a room.
dataroom_agreements|Files|Confidentiality agreements accepted before opening a room.
report_links|Files|Share links to a Deck Doctor review.
report_shares|Files|Reports a founder sent to an advisor for comment.
deck_reviews|Founder tools|Deck Doctor results.
deck_rewrites|Founder tools|Deck Rewrite jobs and the changes accepted.
agent0_sessions|Founder tools|A Founder DNA run.
agent0_answers|Founder tools|Answers in a Founder DNA run.
agent0_reports|Founder tools|Founder DNA reports.
dna_traits|Founder tools|Six trait scores per run.
dna_fixes|Founder tools|Blind spots to work on.
simulation_sessions|Founder tools|Pitch Simulator sessions.
simulation_turns|Founder tools|What was said, turn by turn.
simulation_reports|Founder tools|Debriefs.
deal_files|Founder tools|Term sheets in the Deal Room.
deal_file_versions|Founder tools|Earlier versions of a term sheet.
crm_investor_entries|Founder tools|The investor tracker: one investor a founder is talking to.
crm_investor_interactions|Founder tools|Notes and contacts per tracked investor.
investor_agent_runs|Founder tools|Investor Match searches.
readiness_history|Founder tools|Readiness score over time.
vee_conversations|Founder tools|Gee chat threads.
vee_messages|Founder tools|Gee chat messages.
gee_applications|Gee extension|Funding applications a founder is working on.
gee_facts|Gee extension|Facts read from a founder's own files, each with its source.
gee_usage|Gee extension|Each AI use, refunded when it fails.
gee_sessions|Gee extension|Signed-in extensions. Tokens are stored hashed.
gee_team|Gee extension|A team member who may read a founder's Vault.
organizations|Programmes|A hub or accelerator.
cohorts|Programmes|One programme with dates, places, what each startup gets and where it stands.
cohort_members|Programmes|Who is in a cohort: founder, mentor or programme admin.
cohort_startups|Programmes|A startup in a cohort; co-founders share it.
cohort_invites|Programmes|Invites by email, single use, 14 days. Tokens are stored hashed.
cohort_sharing|Programmes|What a founder lets the programme see. Off until they switch it on.
cohort_milestones|Programmes|The plan: what is due and when.
cohort_milestone_results|Programmes|When each startup reached a milestone.
cohort_checkpoints|Programmes|The three programme pitches: same investor, stage and weights for everyone.
cohort_snapshots|Programmes|Scores frozen at a checkpoint, with what was shared at the time.
cohort_numbers|Programmes|Revenue, customers, jobs and money raised, typed in by founders.
cohort_assignments|Programmes|Which mentor sees which startup.
cohort_notes|Programmes|Notes, to-dos, comments and requests for help.
cohort_report_shares|Programmes|A deck review or debrief a founder shared with the programme.
cohort_attention_marks|Programmes|Items on the "needs you" list put off by staff.
cohort_access_log|Programmes|Who opened a startup's page or report. Founders see it.
gee_tasks|Founder tools|Work MyGee prepared and what the person said to it. 12 months.
crm_stage_events|Founder tools|When a tracked investor moved stage.
advisor_requests|Advisors|A job a founder gives an advisor. Payment and status are server-owned.
advisor_messages|Advisors|Messages inside a job.
advisor_deliverables|Advisors|Work an advisor sent back.
advisor_reviews|Advisors|Reviews of finished jobs.
advisor_transactions|Advisors|Money for a job, in dollars.
billing_products|Payments|Packages and prices in whole Kenyan shillings.
billing_payments|Payments|Paystack payments in whole Kenyan shillings; refunds and invoices.
billing_passes|Payments|What an account may use, and until when.
billing_usage|Payments|Each use of an allowance.
data_api_keys|Payments|Data licence API keys, SHA-256 only.
investors|Market data|Investors, by hand and from the news. domain and name_norm are computed.
companies|Market data|Companies that raised or are in a portfolio.
deals|Market data|Funding rounds. amount_original and currency as written; amount_usd at the announcement date.
deal_investors|Market data|Who took part in a round, and who led.
deal_sources|Market data|Articles behind a round.
deal_facts|Market data|The words behind each fact.
deal_review|Market data|Facts two articles disagree on.
investor_portfolio|Market data|Companies on an investor's own portfolio page.
investor_coinvest_edges|Market data|Pairs that invest together (nightly).
investor_stats|Market data|Pace and round sizes per investor (nightly).
investor_relationships|Market data|Who follows whom (nightly).
company_facts|Market data|Facts about a company with quote and page.
founders|Market data|Founders named in public sources.
investor_team|Market data|People at a fund, each with a source link.
investor_contacts|Market data|Public contact details of funds. Readable after opening that investor.
fx_rates|Market data|Daily exchange rates.
opportunities|Market data|Funding calls.
networking_events|Market data|Events.
ref_countries|Market data|ISO country list.
app_settings|Operations|Settings an admin can change. Written only through admin_set_setting.
admin_audit_log|Operations|Every admin change. Cannot be edited.
error_logs|Operations|Server failures. Removed 90 days after they are resolved.
ai_calls|Operations|Each AI call: agent, model, tokens, cost.
email_log|Operations|Every email sent, skipped or failed. 12 months.
funnel_events|Operations|Product analytics. 12 months.
page_visits|Operations|Page visits.
rate_limit_hits|Operations|Counters behind every limit.
data_quality_results|Operations|Nightly data-quality results, 180 days.
""".strip().splitlines()
PURPOSE = {k: (g, d) for k, g, d in (l.split("|", 2) for l in PURPOSE)}

SQL = r"""
SELECT json_agg(t ORDER BY t.name) FROM (
 SELECT c.relname AS name, c.relkind AS kind,
  (SELECT json_agg(json_build_object('n', a.attname, 't', format_type(a.atttypid, a.atttypmod), 'req', a.attnotnull, 'gen', a.attgenerated <> '',
     'pk', EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'p' AND a.attnum = ANY (k.conkey)),
     'uq', EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'u' AND k.conkey = ARRAY[a.attnum]),
     'fk', (SELECT confrelid::regclass || CASE confdeltype WHEN 'c' THEN ', deleted with it' WHEN 'n' THEN ', emptied when it goes' ELSE ', blocks its deletion' END
              FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'f' AND k.conkey = ARRAY[a.attnum]
             ORDER BY confrelid::regclass::text LIMIT 1),
     'in', (SELECT (regexp_match(pg_get_constraintdef(k.oid), 'ARRAY\[(.*?)\]'))[1] FROM pg_constraint k
             WHERE k.conrelid = c.oid AND k.contype = 'c' AND k.conkey = ARRAY[a.attnum] AND pg_get_constraintdef(k.oid) LIKE '%= ANY%' LIMIT 1)
   ) ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped) AS cols,
  (SELECT json_agg(DISTINCT p.cmd || ':' || CASE WHEN coalesce(p.qual, p.with_check) LIKE '%has_role%admin%' AND coalesce(p.qual, p.with_check) NOT LIKE '%OR%' THEN 'admins'
      WHEN 'anon' = ANY (p.roles) THEN 'everyone' WHEN coalesce(p.qual, p.with_check) = 'true' THEN 'signed-in' ELSE 'own' END)
    FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS pol
 FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'm')) t"""

box = os.environ.get("DB_NAME", "vp-db-test")
raw = subprocess.run(["docker", "exec", "-i", box, "psql", "-U", "postgres", "-qtAX"], input=SQL, capture_output=True, text=True, check=True).stdout
tables = json.loads(raw)

WHO = {"own": "the owner (and whoever the policy names)", "admins": "admins", "everyone": "everyone", "signed-in": "every signed-in person"}
def access(t):
    if t["kind"] == "m": return "server only"
    seen = collections.defaultdict(set)
    for p in t["pol"] or []:
        cmd, who = p.split(":")
        for c in (["SELECT", "INSERT", "UPDATE", "DELETE"] if cmd == "ALL" else [cmd]): seen[c].add(who)
    if not seen: return "server only"
    word = {"SELECT": "read", "INSERT": "add", "UPDATE": "change", "DELETE": "delete"}
    by = collections.defaultdict(list)
    for c in word:
        for w in sorted(seen[c]): by[w].append(word[c])
    return "; ".join(f"{WHO[w]}: {', '.join(v)}" for w, v in by.items())

out = ["# Data dictionary", "",
  "*Generated by `scripts/db/data-dictionary.py` from the migrated schema. Don't edit by hand.*", "",
  f"{len(tables)} tables. **Access** is what row-level security lets a browser do; Edge Functions and database functions can do more.",
  "**Bold** columns are required. Times are stored in UTC; \"today\" and deadlines are Nairobi days.", ""]
groups = collections.OrderedDict((g, []) for g in ["People", "Files", "Founder tools", "Programmes", "Gee extension", "Advisors", "Payments", "Market data", "Operations", "Other tables"])
for t in tables: groups[PURPOSE.get(t["name"], ("Other tables", ""))[0]].append(t)
out += ["| Group | Tables |", "|---|---|"] + [f"| [{g}](#{g.lower().replace(' ', '-')}) | {len(v)} |" for g, v in groups.items()] + [""]
for g, ts in groups.items():
    out += [f"## {g}", ""]
    for t in ts:
        out += [f"### {t['name']}", ""]
        if t["name"] in PURPOSE: out += [PURPOSE[t["name"]][1], ""]
        out += [f"Access: {access(t)}.", "", "| Column | Type | Notes |", "|---|---|---|"]
        for c in t["cols"]:
            n = []
            if c["pk"]: n.append("key")
            if c["uq"]: n.append("unique")
            if c["gen"]: n.append("computed")
            if c["fk"]: n.append("→ " + c["fk"])
            if c["in"]: n.append("one of " + c["in"].replace("::text", "").replace("::character varying", "").replace("'", "").replace("|", "/"))
            name = f"**{c['n']}**" if c["req"] else c["n"]
            out.append(f"| {name} | {c['t']} | {'; '.join(n)} |")
        out.append("")
missing = sorted(set(PURPOSE) - {t["name"] for t in tables})
if missing: raise SystemExit(f"PURPOSE names tables that don't exist: {missing}")
pathlib.Path(__file__).resolve().parents[2].joinpath("docs/DATA_DICTIONARY.md").write_text("\n".join(out))
print(f"{len(tables)} tables, {sum(len(t['cols']) for t in tables)} columns")
