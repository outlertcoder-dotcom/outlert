# ADR 0002: Initial migration generated from the Prisma DMMF

**Status:** accepted (Phase 2). **Date:** 2026-11-18.

Phase 2 was built in a sandbox that blocked `binaries.prisma.sh`, so Prisma's native schema engine
(needed by `migrate dev/diff/deploy`) could not be downloaded. Validation, formatting, client
generation and the query engine all run from bundled WASM and worked normally.

**Decision:** produce `20261118000000_init/migration.sql` with `scripts/generate-init-sql.mjs`,
which reads Prisma's parsed data model (`getDMMF`) and emits SQL using Prisma Migrate's naming
(`Model_pkey`, `Model_field_key`, `Model_a_b_idx`, `Model_field_fkey`, `TIMESTAMPTZ(3)`,
`DECIMAL(p,s)`, GIN + opclass).

**Verification:** applied to PostgreSQL 16; all 30 models written and read through the generated
client (`tests/integration/schema.test.ts`); constraints and triggers covered by
`tests/integration/constraints.test.ts`.

**Safety net:** CI runs `pnpm db:check-drift` (`prisma migrate diff --from-migrations … --exit-code`).
If it ever reports a difference on a normal machine, generate an aligning migration with
`prisma migrate dev` and commit it. The script is kept for reference only.
