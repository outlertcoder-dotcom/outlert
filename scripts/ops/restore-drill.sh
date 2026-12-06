#!/usr/bin/env bash
# Restore drill: restores a backup into a SCRATCH database and runs basic checks.
# Never point TARGET_DATABASE_URL at production.
# Usage: TARGET_DATABASE_URL=postgresql://.../outlert_restore_test scripts/ops/restore-drill.sh backups/outlert-....dump
set -euo pipefail
: "${TARGET_DATABASE_URL:?Set TARGET_DATABASE_URL to an empty scratch database}"
dump="${1:?Pass the .dump file}"
case "$TARGET_DATABASE_URL" in *prod*|*production*) echo "Refusing: target looks like production"; exit 1;; esac
sha256sum --check "$dump.sha256"
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$TARGET_DATABASE_URL" "$dump"
psql "$TARGET_DATABASE_URL" -v ON_ERROR_STOP=1 -At -c "SELECT 'users', count(*) FROM \"User\" UNION ALL SELECT 'channels', count(*) FROM \"Channel\" UNION ALL SELECT 'deals', count(*) FROM \"Deal\" UNION ALL SELECT 'owners', count(*) FROM \"User\" WHERE \"platformRole\"='OWNER';"
echo "✓ restore drill finished — compare the counts above with production."
