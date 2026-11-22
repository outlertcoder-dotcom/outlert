# ADR 0001: Stay on Prisma ORM 7 (not 8)

**Status:** accepted (Phase 1). **Date:** 2026-11-17.

`npm install prisma` now resolves to Prisma ORM 8 (release candidate at the time of writing), a
rewrite that replaces Prisma Client with `@prisma/orm-postgres`. Better Auth's Prisma adapter
requires Prisma Client, and Prisma's own Better Auth guide has no Prisma 8 version yet.

**Decision:** pin `prisma`, `@prisma/client`, `@prisma/adapter-neon`, `@prisma/adapter-pg` to `^7`.
Prisma 7 is supported for 18 months after Prisma 8's final release.

**Revisit when:** Better Auth ships a Prisma 8 adapter. Migration surface is limited to
`src/server/db`, repositories in `src/server/modules/*`, and `prisma/seed.ts`.
