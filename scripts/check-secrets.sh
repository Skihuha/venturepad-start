#!/usr/bin/env bash
# Fails if a key, token or password looks committed (CLAUDE.md: secrets never in code).
# Run from the repo root; CI runs it on every push.
set -uo pipefail
PATTERN='(eyJhbGciOi[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{40,}\.[A-Za-z0-9_-]{20,}|sk_live_[A-Za-z0-9]{16,}|gsk_[A-Za-z0-9]{30,}|re_[A-Za-z0-9]{8}_[A-Za-z0-9]{16,}|sbp_[a-f0-9]{30,}|AIza[0-9A-Za-z_-]{35}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{36}|xox[bp]-[A-Za-z0-9-]{20,}|postgres(ql)?://[^:/ ]+:[^@ ${}<]{6,}@|-----BEGIN [A-Z ]*PRIVATE KEY-----)'
hits=$(git grep -nIE "$PATTERN" -- ':!*.lock' ':!*package-lock.json' ':!scripts/check-secrets.sh' | grep -v 'xxxxxxxx' | cut -c1-120)
if [ -n "$hits" ]; then
  echo "::error::Possible secrets committed (rotate them, then remove):"
  echo "$hits"
  exit 1
fi
echo "No secrets found."
