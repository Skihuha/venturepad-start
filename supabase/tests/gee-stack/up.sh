#!/usr/bin/env bash
# A local Supabase-shaped stack without Docker, for MyGee's end-to-end tests:
#   Postgres (local binaries) + every migration, Supabase Auth (GoTrue), PostgREST,
#   the `gee` and `dataroom` Edge Functions under Deno, a stand-in AI provider, and a
#   gateway on :54321 that routes /auth/v1, /rest/v1 and /functions/v1 like Supabase
#   (plus a small stand-in for Storage uploads).
# Usage: supabase/tests/gee-stack/up.sh      (prints the env file path when ready)
#        supabase/tests/gee-stack/down.sh
# Needs: postgres 15/16 binaries on PATH or in /usr/lib/postgresql/*/bin, deno, node, curl.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../../.." && pwd)"
STACK="${GEE_STACK_DIR:-/tmp/gee-stack}"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
LOCAL_PW=postgres  # throwaway password of the local test database (127.0.0.1 only)
PGPORT=54329; REST_PORT=54330; AUTH_PORT=54331; FN_PORT=54332; AI_PORT=54333; GW_PORT=54321
mkdir -p "$STACK/bin" "$STACK/log"

# ── binaries ────────────────────────────────────────────────────────────────
[ -x "$STACK/bin/postgrest" ] || curl -sSL https://github.com/PostgREST/postgrest/releases/download/v12.2.3/postgrest-v12.2.3-linux-static-x64.tar.xz | tar -xJ -C "$STACK/bin"
[ -x "$STACK/bin/auth" ] || curl -sSL https://github.com/supabase/auth/releases/download/v2.177.0/auth-v2.177.0-x86.tar.gz | tar -xz -C "$STACK/bin"

# ── keys (local only, random per stack) ─────────────────────────────────────
if [ ! -f "$STACK/env" ]; then
  SECRET=$(head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 48)
  ANON=$(node "$HERE/jwt.mjs" "$SECRET" anon)
  SERVICE=$(node "$HERE/jwt.mjs" "$SECRET" service_role)
  cat > "$STACK/env" <<EOF
JWT_SECRET=$SECRET
SUPABASE_URL=http://127.0.0.1:$GW_PORT
SUPABASE_ANON_KEY=$ANON
SUPABASE_SERVICE_ROLE_KEY=$SERVICE
DATABASE_URL=postgres://postgres:${LOCAL_PW}@127.0.0.1:$PGPORT/postgres
EOF
fi
set -a; . "$STACK/env"; set +a

# ── Postgres (runs as an unprivileged user when we're root) ─────────────────
RUNAS=""
if [ "$(id -u)" = "0" ]; then id geestack >/dev/null 2>&1 || useradd -M -s /bin/bash geestack; chown -R geestack "$STACK"; RUNAS="runuser -u geestack --"; fi
if [ ! -d "$STACK/pg" ]; then
  $RUNAS "$PGBIN/initdb" -D "$STACK/pg" -U postgres --auth=trust >/dev/null
  echo "listen_addresses='127.0.0.1'" >> "$STACK/pg/postgresql.conf"
  echo "port=$PGPORT" >> "$STACK/pg/postgresql.conf"
  echo "unix_socket_directories='$STACK'" >> "$STACK/pg/postgresql.conf"
  FRESH=1
fi
$RUNAS "$PGBIN/pg_ctl" -D "$STACK/pg" -l "$STACK/log/pg.log" -w status >/dev/null 2>&1 || $RUNAS "$PGBIN/pg_ctl" -D "$STACK/pg" -l "$STACK/log/pg.log" -w start >/dev/null
PSQL="psql -h 127.0.0.1 -p $PGPORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q"

if [ "${FRESH:-}" = "1" ]; then
  $PSQL -f "$HERE/prelude.sql"
  # Supabase Auth creates and migrates the auth schema itself
  ( cd "$STACK/bin" && GOTRUE_DB_DRIVER=postgres DATABASE_URL="postgres://supabase_auth_admin:${LOCAL_PW}@127.0.0.1:$PGPORT/postgres" \
      GOTRUE_DB_MIGRATIONS_PATH="$STACK/bin/migrations" API_EXTERNAL_URL="http://127.0.0.1:$GW_PORT/auth/v1" GOTRUE_SITE_URL="http://127.0.0.1:4173" \
      GOTRUE_JWT_SECRET="$JWT_SECRET" ./auth migrate > "$STACK/log/auth-migrate.log" 2>&1 )
  $PSQL -c "GRANT USAGE ON SCHEMA auth TO postgres, service_role; GRANT SELECT, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA auth TO postgres, service_role; GRANT INSERT, UPDATE, DELETE ON auth.users TO postgres;"
  $PSQL -f "$REPO/supabase/tests/prelude.sql" >/dev/null 2>&1 || true
  for f in "$REPO"/supabase/migrations/*.sql; do
    if ! $PSQL -f "$f" > "$STACK/log/migrate.log" 2>&1; then echo "migration failed: $(basename "$f")"; grep -m3 ERROR "$STACK/log/migrate.log"; exit 1; fi
  done
  $PSQL -c "NOTIFY pgrst, 'reload schema';"
  echo "applied $(ls "$REPO"/supabase/migrations/*.sql | wc -l) migrations"
fi

start() { # name, command...
  local name=$1; shift
  if [ -f "$STACK/$name.pid" ] && kill -0 "$(cat "$STACK/$name.pid")" 2>/dev/null; then return; fi
  nohup "$@" > "$STACK/log/$name.log" 2>&1 &
  echo $! > "$STACK/$name.pid"
}

start auth env GOTRUE_DB_DRIVER=postgres DATABASE_URL="postgres://supabase_auth_admin:${LOCAL_PW}@127.0.0.1:$PGPORT/postgres" \
  GOTRUE_API_HOST=127.0.0.1 PORT=$AUTH_PORT API_EXTERNAL_URL="http://127.0.0.1:$GW_PORT/auth/v1" GOTRUE_SITE_URL="http://127.0.0.1:4173" \
  GOTRUE_URI_ALLOW_LIST="*" GOTRUE_JWT_SECRET="$JWT_SECRET" GOTRUE_JWT_EXP=3600 GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated \
  GOTRUE_JWT_ADMIN_ROLES=service_role GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_MAILER_AUTOCONFIRM=true GOTRUE_DISABLE_SIGNUP=false \
  GOTRUE_SMTP_HOST=127.0.0.1 GOTRUE_SMTP_PORT=54325 GOTRUE_SMTP_ADMIN_EMAIL=gee@test.local GOTRUE_MAILER_OTP_EXP=600 GOTRUE_SMTP_MAX_FREQUENCY=1s \
  GOTRUE_RATE_LIMIT_EMAIL_SENT=1000 GOTRUE_RATE_LIMIT_VERIFY=1000 GOTRUE_RATE_LIMIT_OTP=1000 GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED=true \
  GOTRUE_DB_MIGRATIONS_PATH="$STACK/bin/migrations" "$STACK/bin/auth"
start rest env PGRST_DB_URI="postgres://authenticator:${LOCAL_PW}@127.0.0.1:$PGPORT/postgres" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon \
  PGRST_JWT_SECRET="$JWT_SECRET" PGRST_SERVER_PORT=$REST_PORT PGRST_SERVER_HOST=127.0.0.1 PGRST_DB_EXTRA_SEARCH_PATH=public,extensions "$STACK/bin/postgrest"
start mail node "$HERE/mailsink.mjs" 54325 "$STACK/mail"
start ai node "$HERE/fake-ai.mjs" $AI_PORT
# GEE_REAL_AI=1 with GROQ_API_KEY set: the functions call the real model (quality evals,
# supabase/tests/gee-eval). Otherwise the local stand-in answers.
if [ "${GEE_REAL_AI:-}" = "1" ] && [ -n "${GROQ_API_KEY:-}" ]; then AI_ENV=(GROQ_API_KEY="$GROQ_API_KEY" AI_DAILY_CALLS="${GEE_EVAL_MAX_CALLS:-150}"); echo "using the real model"
else AI_ENV=(GROQ_API_KEY=local-test-key GROQ_API_BASE="http://127.0.0.1:$AI_PORT/v1" AI_DAILY_CALLS=100000); fi
start fn env SUPABASE_URL="$SUPABASE_URL" SUPABASE_SERVICE_ROLE_KEY="$SUPABASE_SERVICE_ROLE_KEY" SUPABASE_ANON_KEY="$SUPABASE_ANON_KEY" \
  "${AI_ENV[@]}" RESEND_API_KEY=local-test-key RESEND_API_BASE="http://127.0.0.1:$AI_PORT" CRON_SECRET=local-cron-secret SITE_URL="http://127.0.0.1:4173" GEE_RATE_PER_MINUTE=300 \
  node "$HERE/functions.mjs" $FN_PORT "$REPO/supabase/functions"
start gw node "$HERE/gateway.mjs" $GW_PORT $AUTH_PORT $REST_PORT $FN_PORT

for i in $(seq 1 60); do
  if curl -sf "http://127.0.0.1:$GW_PORT/auth/v1/health" >/dev/null && curl -sf "http://127.0.0.1:$GW_PORT/rest/v1/" -H "apikey: $SUPABASE_ANON_KEY" >/dev/null \
     && curl -sf "http://127.0.0.1:$GW_PORT/functions/v1/gee/v1/health" >/dev/null; then echo "stack ready: $STACK/env"; exit 0; fi
  sleep 1
done
echo "stack didn't come up; logs in $STACK/log"; tail -n 5 "$STACK"/log/*.log; exit 1
