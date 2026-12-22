#!/usr/bin/env bash
# Restores a backup (roles.sql, schema.sql, data.sql, extras.sql from db-backup.yml) into an empty, throwaway
# Supabase project on this machine and checks what came back. Never touches the live project.
#   scripts/db/restore-test.sh <backup folder>
# Needs Docker, psql and the Supabase CLI (SUPABASE_BIN, default "supabase"). KEEP=1 keeps the project.
# Prints counts of tables and rules only, never rows: the workflow log is public.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
DIR=$(cd "${1:?backup folder}" && pwd)
SB=${SUPABASE_BIN:-supabase}; PORT=${RESTORE_PORT:-55432}
WORK=$(mktemp -d); export PGPASSWORD=postgres; URL="postgresql://postgres@127.0.0.1:$PORT/postgres"
cleanup() { [ "${KEEP:-}" = "1" ] || { (cd "$WORK" && "$SB" stop --no-backup >/dev/null 2>&1) || true; rm -rf "$WORK"; }; }
trap cleanup EXIT
for f in roles schema data; do test -s "$DIR/$f.sql" || { echo "::error::$f.sql is missing or empty"; exit 1; }; done
started=$(date +%s)

cd "$WORK"; mkdir supabase
cat > supabase/config.toml <<T
project_id = "restore-test"
[db]
port = $PORT
shadow_port = $((PORT + 1))
major_version = 17
T
[ "${RESTORE_NO_AUTH:-}" = "1" ] && printf '[auth]\nenabled = false\n' >> supabase/config.toml
"$SB" db start >/dev/null 2>"$WORK/start.log" || { tail -5 "$WORK/start.log"; exit 1; }
q() { psql "$URL" -qtAX -v ON_ERROR_STOP=1 -c "$1"; }
if [ "${RESTORE_NO_AUTH:-}" = "1" ]; then psql "${URL/postgres@/supabase_admin@}" -qX -f "$ROOT/supabase/tests/prelude.sql" >/dev/null 2>&1 || true; fi
q "CREATE EXTENSION IF NOT EXISTS pg_cron; CREATE EXTENSION IF NOT EXISTS pg_net" >/dev/null

load() { # $1 = name, rest = psql options. Errors are counted by kind; anything that could quote a row is cut.
  local n=$1; shift; local SRC="$DIR/$n.sql" TAIL=""
  [ "$n" = extras ] && TAIL="SELECT cron.alter_job(jobid, active := false) FROM cron.job"
  psql "$URL" -qX -v ON_ERROR_STOP=0 "$@" -f "$SRC" ${TAIL:+-c "$TAIL"} >/dev/null 2>"$WORK/$n.err" || true
  local e; e=$(grep -c 'ERROR:' "$WORK/$n.err" || true); echo "$n: $e errors"
  grep 'ERROR:' "$WORK/$n.err" | sed -E 's/.*ERROR: +//; s/\([^)]*\)//g; /^(permission denied|must be owner|(relation|column|schema|role|function|type|extension) )/!s/".*//' | sort | uniq -c | sort -rn | head -8 || true
}
load roles
load schema
load data -c "SET session_replication_role = replica"
jobs=0; objects=0
if [ -s "$DIR/extras.sql" ]; then
  # one transaction, and every job switched off in it: a drill must never send an email or call the live project
  load extras -1 -v ON_ERROR_STOP=1 -c "SET lock_timeout = '10s'"; objects=$(grep -c '^DROP POLICY' "$DIR/extras.sql" || true); jobs=$(grep -c '^SELECT cron.schedule' "$DIR/extras.sql" || true)
else echo "::warning::no extras.sql: file access rules and scheduled jobs are not in this backup"; fi
errors=$(cat "$WORK"/{schema,data}.err | grep -c 'ERROR:' || true)

# Supabase's own bookkeeping tables may be newer on the hosted project than in the CLI's copy, so a
# shortfall there is only a warning. Everything of ours, sign-ins and file records must be complete.
must='^(public\..*|auth\.(users|identities|mfa_factors)|storage\.(objects|buckets))$'
# every table in the dump must hold as many rows as the dump gave it
awk '/^COPY /{t=$2; n=0; on=1; next} on&&/^\\\.$/{print t"\t"n; on=0; next} on{n++}' "$DIR/data.sql" | sed 's/"//g' > "$WORK/want.tsv"
short=0; rows=0; own=0
while IFS=$'\t' read -r t n; do
  got=$(q "SELECT count(*) FROM \"${t%%.*}\".\"${t#*.}\"" 2>/dev/null || echo -1); rows=$((rows + n))
  [[ "$t" =~ $must ]] && own=$((own + 1))
  if [ "$got" -lt "$n" ]; then
    if [[ "$t" =~ $must ]]; then short=$((short + 1)); echo "short: $t"; else echo "short (Supabase's own, not counted): $t"; fi
  fi
done < "$WORK/want.tsv"

want_tables=$(grep -c '^CREATE TABLE IF NOT EXISTS "public"' "$DIR/schema.sql" || true)
want_policies=$(grep -c '^CREATE POLICY ' "$DIR/schema.sql" || true)
tables=$(q "SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p')")
policies=$(q "SELECT count(*) FROM pg_policies")
norls=$(q "SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' AND NOT relrowsecurity")
nologin=$(q "SELECT count(*) FROM public.profiles p WHERE NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p.id)")
gotjobs=$(q "SELECT count(*) FROM cron.job"); gotobjects=$(q "SELECT count(*) FROM pg_policies WHERE schemaname='storage'")
minutes=$(( ($(date +%s) - started + 59) / 60 ))
echo "tables that must be complete: $own, short: $short"
echo "public tables: $tables of $want_tables; policies: $policies of $want_policies; tables without row-level security: $norls"
echo "profiles that lost their sign-in: $nologin"
echo "scheduled jobs: $gotjobs of $jobs; file access rules: $gotobjects of $objects"
echo "restore time: $minutes min"
fail=0
[ "$rows" -gt 0 ]                       || { echo "::error::the backup holds no rows"; fail=1; }
grep -q '^auth.users' "$WORK/want.tsv" || { echo "::error::the backup holds no accounts"; fail=1; }
[ "$short" -eq 0 ]                      || { echo "::error::$short tables came back with fewer rows than the backup holds"; fail=1; }
[ "$tables" -ge "$want_tables" ]        || { echo "::error::tables are missing"; fail=1; }
[ "$policies" -ge "$want_policies" ]    || { echo "::error::security policies are missing"; fail=1; }
[ "$norls" -eq 0 ]                      || { echo "::error::tables without row-level security"; fail=1; }
[ "$nologin" -eq 0 ]                    || { echo "::error::profiles without a sign-in"; fail=1; }
[ "$(q "SELECT count(*) FROM cron.job WHERE active")" -eq 0 ] || { echo "::error::a restored job is switched on"; fail=1; }
[ "$gotjobs" -ge "$jobs" ]              || { echo "::error::scheduled jobs are missing"; fail=1; }
[ "$gotobjects" -ge "$objects" ]        || { echo "::error::file access rules are missing"; fail=1; }
[ "$fail" -eq 0 ] && echo "RESTORE OK ($errors load errors)"
exit "$fail"
