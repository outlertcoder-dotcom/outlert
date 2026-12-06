#!/usr/bin/env bash
# Logical backup of the production database (in addition to Neon's point-in-time restore).
# Usage: DATABASE_URL_UNPOOLED=... scripts/ops/backup.sh [output-dir]
# Produces outlert-YYYYMMDD-HHMMSS.dump (pg_dump custom format, compressed) and a SHA-256 file.
# Store the output encrypted and off-platform (e.g. an R2 bucket with object lock, or S3 Glacier).
set -euo pipefail
: "${DATABASE_URL_UNPOOLED:?Set DATABASE_URL_UNPOOLED (direct, non-pooled connection)}"
out="${1:-./backups}"
mkdir -p "$out"
file="$out/outlert-$(date -u +%Y%m%d-%H%M%S).dump"
pg_dump --format=custom --compress=9 --no-owner --no-privileges --dbname="$DATABASE_URL_UNPOOLED" --file="$file"
sha256sum "$file" > "$file.sha256"
pg_restore --list "$file" > /dev/null # sanity check: archive is readable
echo "✓ backup written: $file ($(du -h "$file" | cut -f1))"
