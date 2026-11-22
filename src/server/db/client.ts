import "server-only";
import { neonConfig } from "@neondatabase/serverless";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";
import ws from "ws";
import { PrismaClient } from "@/generated/prisma/client";
import { serverEnv } from "@/server/env";

/**
 * Single Prisma client per server instance.
 *
 * Production (Neon): `@prisma/adapter-neon` over WebSockets to Neon's POOLED
 * endpoint (PgBouncer, transaction mode). Supports interactive transactions.
 * Local / Docker / CI Postgres: `@prisma/adapter-pg` over TCP.
 * Selection: DATABASE_DRIVER env, else auto-detect "neon.tech" in the URL.
 */
export function resolveDriver(url: string, explicit?: "neon" | "pg"): "neon" | "pg" {
  if (explicit) return explicit;
  try {
    return new URL(url).hostname.endsWith(".neon.tech") ? "neon" : "pg";
  } catch {
    return "pg";
  }
}

function createPrismaClient() {
  const env = serverEnv();
  const driver = resolveDriver(env.DATABASE_URL, env.DATABASE_DRIVER);

  if (driver === "neon") {
    // Node has a global WebSocket from v22, but `ws` is the battle-tested choice
    // recommended by Neon for Node runtimes.
    neonConfig.webSocketConstructor = ws;
    const adapter = new PrismaNeon({ connectionString: env.DATABASE_URL });
    return new PrismaClient({ adapter, log: logLevels(env.NODE_ENV) });
  }

  const adapter = new PrismaPg({ connectionString: env.DATABASE_URL, max: 10 });
  return new PrismaClient({ adapter, log: logLevels(env.NODE_ENV) });
}

function logLevels(nodeEnv: string): ("warn" | "error")[] {
  return nodeEnv === "production" ? ["error"] : ["warn", "error"];
}

type Db = ReturnType<typeof createPrismaClient>;
const globalForPrisma = globalThis as unknown as { __prisma?: Db };

/** Lazily created so `next build` does not need a database unless a page queries one. */
export function getDb(): Db {
  if (!globalForPrisma.__prisma) {
    globalForPrisma.__prisma = createPrismaClient();
  }
  return globalForPrisma.__prisma;
}

/** Convenience proxy: `db.user.findMany()` resolves the singleton on first use. */
export const db: Db = new Proxy({} as Db, {
  get(_target, prop, receiver) {
    const client = getDb();
    const value = Reflect.get(client as object, prop, receiver);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export type DbClient = Db;
/** Transaction client type passed into `db.$transaction(async (tx) => ...)`. */
export type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];
