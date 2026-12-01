#!/usr/bin/env python3
"""
Builds supabase/migrations/20261201091000_legacy_app_tables.sql: the app tables
that existed only in the old project "vprep" (eeojaflz…), recreated with the
SAME columns/defaults/constraints/indexes (taken from the old database's own
catalog) but with OWNER-SCOPED row-level security.

The old project's policies on these tables were `USING (true)` / `WITH CHECK (true)`
for the `public` role, i.e. anyone holding the public anon key could read and
modify every founder's Founder DNA, simulations, advisor messages, etc.
Those policies are intentionally NOT copied.

Usage: python3 -I build_legacy_tables.py <ddl.json>
  where ddl.json = [{"t": table, "ddl": "CREATE TABLE …", "idx": "CREATE INDEX …"}]
  (produced by the catalog query in docs/IMPROVEMENT_PLAN_2026-12.md §11).
"""
import json
import re
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "migrations" / "20261201091000_legacy_app_tables.sql"

ADMIN = "public.has_role(auth.uid(), 'admin')"
MY_FOUNDER = "founder_id IN (SELECT public.my_founder_profile_ids())"

# table -> list of (policy name, command, roles, USING, WITH CHECK)
P = {
    # ── Public content ────────────────────────────────────────────────────────
    "prompts": [("Public reads prompts", "SELECT", "anon, authenticated", "true", None)],
    "prompt_categories": [("Public reads prompt categories", "SELECT", "anon, authenticated", "true", None)],
    "skills": [("Public reads skills", "SELECT", "anon, authenticated", "true", None)],
    "testimonials": [
        ("Public reads active testimonials", "SELECT", "anon, authenticated", "is_active", None),
        ("Users submit testimonials for review", "INSERT", "authenticated", None, "is_active = false"),
    ],
    # ── Admin / ops only ──────────────────────────────────────────────────────
    "admin_audit_log": [],
    "listing_queue": [],
    "scrape_jobs": [],
    "error_logs": [("Users log their own errors", "INSERT", "authenticated", None, "user_id IS NULL OR user_id = auth.uid()")],
    # ── Owned by the user directly ────────────────────────────────────────────
    "users": [("Own user row", "SELECT", "authenticated", "id = auth.uid()", None)],
    "founder_profiles": [
        ("Own founder profile read", "SELECT", "authenticated", "user_id = auth.uid()", None),
        ("Own founder profile insert", "INSERT", "authenticated", None, "user_id = auth.uid()"),
        ("Own founder profile update", "UPDATE", "authenticated", "user_id = auth.uid()", "user_id = auth.uid()"),
    ],
    "pitch_sessions": [
        ("Own pitch sessions", "ALL", "authenticated", "user_id = auth.uid()", "user_id = auth.uid()"),
    ],
    "pitch_reports": [
        ("Own pitch reports", "ALL", "authenticated",
         "user_id = auth.uid() OR session_id IN (SELECT id FROM public.pitch_sessions WHERE user_id = auth.uid())",
         "user_id = auth.uid() OR session_id IN (SELECT id FROM public.pitch_sessions WHERE user_id = auth.uid())"),
    ],
    # ── Owned through the founder profile (founder_id = founder_profiles.id) ──
    "crm_custom_stages": [("Own CRM stages (legacy)", "ALL", "authenticated", MY_FOUNDER, MY_FOUNDER)],
    "crm_investor_entries": [("Own CRM entries (legacy)", "ALL", "authenticated", MY_FOUNDER, MY_FOUNDER)],
    "deck_build_sessions": [("Own deck builds", "ALL", "authenticated", MY_FOUNDER, MY_FOUNDER)],
    "founder_icp_profiles": [("Own ICP profile", "ALL", "authenticated", MY_FOUNDER, MY_FOUNDER)],
    "simulation_sessions": [
        ("Own simulations read", "SELECT", "authenticated", "public.can_access_sim_session(id)", None),
        ("Own simulations insert", "INSERT", "authenticated", None, f"{MY_FOUNDER} OR user_id = auth.uid()"),
        ("Own simulations update", "UPDATE", "authenticated", "public.can_access_sim_session(id)", f"{MY_FOUNDER} OR user_id = auth.uid()"),
    ],
    "simulation_reports": [
        ("Own simulation reports", "ALL", "authenticated",
         "user_id = auth.uid() OR public.can_access_sim_session(session_id)",
         "user_id = auth.uid() OR public.can_access_sim_session(session_id)"),
    ],
    # ── Founder DNA (agent0): works signed-out for 24h, then only the owner ──
    "agent0_sessions": [
        ("Agent0 sessions read", "SELECT", "anon, authenticated", "public.can_access_agent0_session(id)", None),
        ("Agent0 sessions insert", "INSERT", "anon, authenticated", None, "user_id IS NULL OR user_id = auth.uid()"),
        ("Agent0 sessions update", "UPDATE", "anon, authenticated", "public.can_access_agent0_session(id)",
         "user_id IS NULL OR user_id = auth.uid()"),
    ],
    "agent0_answers": [
        ("Agent0 answers read", "SELECT", "anon, authenticated", "public.can_access_agent0_session(session_id)", None),
        ("Agent0 answers insert", "INSERT", "anon, authenticated", None, "public.can_access_agent0_session(session_id)"),
    ],
    "agent0_reports": [
        ("Agent0 reports read", "SELECT", "anon, authenticated", "public.can_access_agent0_session(session_id)", None),
        ("Agent0 reports insert", "INSERT", "anon, authenticated", None, "public.can_access_agent0_session(session_id)"),
        ("Agent0 reports update", "UPDATE", "anon, authenticated", "public.can_access_agent0_session(session_id)",
         "public.can_access_agent0_session(session_id)"),
    ],
    # ── Advisor marketplace ───────────────────────────────────────────────────
    "advisor_profiles": [
        ("Signed-in users browse advisors", "SELECT", "authenticated", "true", None),
        ("Advisors create own profile", "INSERT", "authenticated", None, "user_id = auth.uid()"),
        ("Advisors edit own profile", "UPDATE", "authenticated", "user_id = auth.uid()", "user_id = auth.uid()"),
    ],
    "advisor_requests": [
        ("Request parties read", "SELECT", "authenticated", "public.can_access_advisor_request(id)", None),
        ("Founders create requests", "INSERT", "authenticated", None, f"{MY_FOUNDER} OR user_id = auth.uid()"),
        ("Request parties update", "UPDATE", "authenticated", "public.can_access_advisor_request(id)", "public.can_access_advisor_request(id)"),
    ],
    "advisor_messages": [
        ("Request parties read messages", "SELECT", "authenticated", "public.can_access_advisor_request(request_id)", None),
        ("Request parties send messages", "INSERT", "authenticated", None, "public.can_access_advisor_request(request_id)"),
    ],
    "advisor_deliverables": [
        ("Request parties read deliverables", "SELECT", "authenticated", "public.can_access_advisor_request(request_id)", None),
        ("Request parties add deliverables", "INSERT", "authenticated", None, "public.can_access_advisor_request(request_id)"),
        ("Request parties update deliverables", "UPDATE", "authenticated", "public.can_access_advisor_request(request_id)",
         "public.can_access_advisor_request(request_id)"),
    ],
    # Payments are written by the server (service role) only.
    "advisor_transactions": [
        ("Request parties read transactions", "SELECT", "authenticated", "public.can_access_advisor_request(request_id)", None),
    ],
    "advisor_reviews": [
        ("Signed-in users read reviews", "SELECT", "authenticated", "true", None),
        ("Founders review their own requests", "INSERT", "authenticated", None,
         f"public.can_access_advisor_request(request_id) AND ({MY_FOUNDER})"),
    ],
}

HELPERS = f"""
-- ── Ownership helpers (SECURITY DEFINER so policies don't recurse) ──────────
CREATE OR REPLACE FUNCTION public.my_founder_profile_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.founder_profiles WHERE user_id = auth.uid()
$$;
CREATE OR REPLACE FUNCTION public.my_advisor_profile_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.advisor_profiles WHERE user_id = auth.uid()
$$;
CREATE OR REPLACE FUNCTION public.can_access_advisor_request(_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.advisor_requests r
    WHERE r.id = _id AND (
      r.founder_id IN (SELECT public.my_founder_profile_ids())
      OR r.advisor_id IN (SELECT public.my_advisor_profile_ids())
      OR r.user_id = auth.uid()))
  OR {ADMIN}
$$;
CREATE OR REPLACE FUNCTION public.can_access_sim_session(_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.simulation_sessions s
    WHERE s.id = _id AND (
      s.founder_id IN (SELECT public.my_founder_profile_ids()) OR s.user_id = auth.uid()))
  OR {ADMIN}
$$;
-- Founder DNA can be started signed-out: an anonymous session (user_id NULL)
-- stays reachable for 24h so the report can be shown and then linked to the
-- account on sign-up. After that only its owner (or an admin) can read it.
CREATE OR REPLACE FUNCTION public.can_access_agent0_session(_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.agent0_sessions s
    WHERE s.id = _id AND (
      s.user_id = auth.uid()
      OR (s.user_id IS NULL AND s.created_at > now() - interval '24 hours')))
  OR (auth.uid() IS NOT NULL AND {ADMIN})
$$;
REVOKE EXECUTE ON FUNCTION public.my_founder_profile_ids() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.my_advisor_profile_ids() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.can_access_advisor_request(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.can_access_sim_session(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.can_access_agent0_session(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_founder_profile_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_advisor_profile_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_advisor_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_sim_session(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_agent0_session(uuid) TO anon, authenticated;
"""


def main():
    rows = json.load(open(sys.argv[1]))
    by_table = {r["t"]: r for r in rows}
    missing = set(P) - set(by_table)
    if missing:
        sys.exit(f"tables missing from catalog dump: {sorted(missing)}")

    out = [
        "-- ─────────────────────────────────────────────────────────────────────────────",
        "-- App tables carried over from the old project (vprep / eeojaflz…).",
        "-- GENERATED by supabase/seed-src/build_legacy_tables.py from the old database's",
        "-- catalog: same columns, defaults, constraints and indexes.",
        "-- Row-level security is REDESIGNED: the old policies allowed anyone with the",
        "-- public key to read/modify every founder's data. Here each row is visible",
        "-- only to its owner (directly, through their founder/advisor profile, or",
        "-- through the advisor request they're part of) and to admins.",
        "-- Idempotent: safe to re-run; no-op where the tables already exist.",
        "-- ─────────────────────────────────────────────────────────────────────────────",
    ]
    # Tables first (helpers reference some of them).
    for t in sorted(P):
        r = by_table[t]
        out.append(f"\n-- ── {t} ──")
        out.append(r["ddl"])
        for line in (r.get("idx") or "").splitlines():
            line = re.sub(r"^CREATE (UNIQUE )?INDEX ", lambda m: f"CREATE {m.group(1) or ''}INDEX IF NOT EXISTS ", line)
            out.append(line)
    out.append(HELPERS)
    out.append("-- ── Row-level security ───────────────────────────────────────────────────────")
    for t in sorted(P):
        q = f"public.{t}"
        out.append(f"\nALTER TABLE {q} ENABLE ROW LEVEL SECURITY;")
        out.append(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {q} TO authenticated;")
        anon_cmds = sorted({cmd for (_, cmd, roles, _, _) in P[t] if "anon" in roles})
        if anon_cmds:
            out.append(f"GRANT {', '.join('SELECT, INSERT, UPDATE' if c == 'ALL' else c for c in anon_cmds)} ON {q} TO anon;")
        out.append(f"GRANT ALL ON {q} TO service_role;")
        for name, cmd, roles, using, check in P[t] + [(f"Admins manage {t}", "ALL", "authenticated", ADMIN, ADMIN)]:
            out.append(f'DROP POLICY IF EXISTS "{name}" ON {q};')
            s = f'CREATE POLICY "{name}" ON {q} FOR {cmd} TO {roles}'
            if using:
                s += f"\n  USING ({using})"
            if check:
                s += f"\n  WITH CHECK ({check})"
            out.append(s + ";")
        if "updated_at timestamp" in by_table[t]["ddl"]:
            out.append(f"DROP TRIGGER IF EXISTS {t}_updated ON {q};")
            out.append(f"CREATE TRIGGER {t}_updated BEFORE UPDATE ON {q} FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();")
    OUT.write_text("\n".join(out) + "\n", encoding="utf-8")
    print(f"wrote {OUT} ({OUT.stat().st_size:,} bytes, {len(P)} tables)")


if __name__ == "__main__":
    main()
