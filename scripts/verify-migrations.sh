#!/usr/bin/env bash
# Proves that replaying prisma/migrations produces exactly the same database as a
# fresh build of prisma/schema.prisma (+ the hand-written *constraints* migrations).
# Complements `pnpm db:check-drift`; works without Prisma's native schema engine.
# Usage: PGURL=postgresql://user:pass@localhost:5432 scripts/verify-migrations.sh
set -euo pipefail
PGURL="${PGURL:-postgresql://outlert:outlert@localhost:5432}"
A=verify_mig_$$; B=verify_fresh_$$
psql "$PGURL/postgres" -qc "CREATE DATABASE $A" -c "CREATE DATABASE $B"
trap 'psql "$PGURL/postgres" -qc "DROP DATABASE IF EXISTS $A" -c "DROP DATABASE IF EXISTS $B" >/dev/null' EXIT
for f in prisma/migrations/*/migration.sql; do psql "$PGURL/$A" -v ON_ERROR_STOP=1 -q -f "$f" >/dev/null; done
node scripts/generate-init-sql.mjs | psql "$PGURL/$B" -v ON_ERROR_STOP=1 -q >/dev/null
# Hand-written SQL lives in migrations whose folder name contains "constraints"; apply those on top.
for f in prisma/migrations/*constraints*/migration.sql; do psql "$PGURL/$B" -v ON_ERROR_STOP=1 -q -f "$f" >/dev/null; done
Q="select table_name||'.'||column_name||' '||data_type||' '||coalesce(character_maximum_length::text,'')||' '||coalesce(numeric_precision::text,'')||','||coalesce(numeric_scale::text,'')||' '||is_nullable||' '||coalesce(column_default,'') from information_schema.columns where table_schema='public' union all select 'IDX '||indexdef from pg_indexes where schemaname='public' union all select 'CON '||conrelid::regclass||' '||conname||' '||pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace union all select 'TRG '||tgname from pg_trigger where not tgisinternal order by 1"
if diff <(psql "$PGURL/$A" -tAc "$Q") <(psql "$PGURL/$B" -tAc "$Q"); then echo "✓ migrations match schema.prisma"; else echo "✗ migrations differ from schema.prisma" >&2; exit 1; fi
