/**
 * Prisma CLI configuration (Prisma ORM 7).
 *
 * The CLI (migrate, db pull, studio) must use the DIRECT (unpooled) Neon URL:
 * migrations need session-level features that PgBouncer transaction pooling drops.
 * The application runtime uses the POOLED URL via the driver adapter
 * (see src/server/db/client.ts) and never reads this file.
 */
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Fall back to DATABASE_URL for local Postgres, where pooled == direct.
    url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? "",
    // Empty scratch database used by `migrate dev` and `db:check-drift` to replay migrations.
    // On Neon, point this at a dedicated branch (see docs/DEPLOYMENT_GUIDE.md).
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL,
  },
});
