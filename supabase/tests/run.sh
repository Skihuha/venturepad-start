#!/usr/bin/env bash
# Database rule tests: a fresh Supabase Postgres in Docker, every migration in
# order (exactly as `supabase db push` would), then tests/*_test.sql.
# Needs Docker. Run from anywhere:  supabase/tests/run.sh
# KEEP=1 leaves the database running afterwards (container "vp-db-test", or DB_NAME).
set -euo pipefail
cd "$(dirname "$0")/.."
# Same major version as production (17). PG_IMAGE=supabase/postgres:15.8.1.085 runs the old one.
IMAGE="${PG_IMAGE:-supabase/postgres:17.6.1.063}"
NAME="${DB_NAME:-vp-db-test}"

docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" -e POSTGRES_PASSWORD=postgres "$IMAGE" >/dev/null
[ "${KEEP:-}" = "1" ] || trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT

# The image runs its own setup and restarts once; wait until it's settled.
for i in $(seq 1 60); do
  if docker exec "$NAME" psql -U postgres -tAc "select 1 from pg_proc where proname = 'uid'" 2>/dev/null | grep -q 1; then
    sleep 3
    docker exec "$NAME" psql -U postgres -tAc "select 1" >/dev/null 2>&1 && break
  fi
  sleep 2
done

psql_admin() { docker exec -i -e PGPASSWORD=postgres "$NAME" psql -h localhost -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q "$@"; }
psql_pg()    { docker exec -i "$NAME" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

# Supabase tracks a migration by the number before "_": two files with one number
# means the second never reaches production (`db push` refuses to deploy).
dups=$(ls migrations/*.sql | xargs -n1 basename | cut -d_ -f1 | sort | uniq -d)
if [ -n "$dups" ]; then echo "::error::two migrations share a version: $dups (rename one to a new, later number)"; exit 1; fi

# The Postgres 17 image has no storage tables: the storage service makes them on a hosted project.
if ! psql_admin -tAc "select to_regclass('storage.objects')" | grep -q objects; then psql_admin < tests/storage-schema.sql > /dev/null; fi
psql_admin < tests/prelude.sql 2>/dev/null
for f in migrations/*.sql; do
  echo "apply $(basename "$f")"
  psql_pg < "$f" > /dev/null 2>&1 || { echo "::error::migration failed: $f"; psql_pg < "$f" 2>&1 | grep -m3 ERROR; exit 1; }
done
for t in tests/*_test.sql; do
  echo "── $(basename "$t")"
  psql_pg -o /dev/null < "$t" 2>&1 | sed 's/^NOTICE:  //'
  [ "${PIPESTATUS[0]}" = "0" ] || exit 1
done
