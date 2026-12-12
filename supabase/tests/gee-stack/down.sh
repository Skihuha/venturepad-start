#!/usr/bin/env bash
# Stops the local stack; RESET=1 also deletes its database.
STACK="${GEE_STACK_DIR:-/tmp/gee-stack}"
for n in gw fn ai mail rest auth; do [ -f "$STACK/$n.pid" ] && kill "$(cat "$STACK/$n.pid")" 2>/dev/null; rm -f "$STACK/$n.pid"; done
pkill -f "serve-fn.ts" 2>/dev/null
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
RUNAS=""; [ "$(id -u)" = "0" ] && RUNAS="runuser -u geestack --"
[ -d "$STACK/pg" ] && $RUNAS "$PGBIN/pg_ctl" -D "$STACK/pg" -m fast stop >/dev/null 2>&1
[ "${RESET:-}" = "1" ] && rm -rf "$STACK/pg" "$STACK/env" "$STACK/mail"
echo stopped
