import "server-only";
import { Redis } from "@upstash/redis";
import { AppError } from "@/lib/errors";
import { integrations, serverEnv } from "@/server/env";

/**
 * Fixed-window rate limiting with an ATOMIC consume (INCR + EXPIRE in one Lua
 * call), shared by Better Auth (customStorage) and our own actions.
 *
 * Production: Upstash Redis (required; serverless instances share no memory).
 * Development/test: in-memory fallback, per process.
 */
export type ConsumeResult = { allowed: boolean; remaining: number; retryAfter: number };
export type Rule = { window: number; max: number }; // window in seconds

const LUA = `
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('TTL', KEYS[1])
return {c, ttl}
`;

let redis: Redis | null | undefined;
function getRedis(): Redis | null {
  if (redis !== undefined) return redis;
  const env = serverEnv();
  redis = integrations().redis
    ? new Redis({ url: env.UPSTASH_REDIS_REST_URL!, token: env.UPSTASH_REDIS_REST_TOKEN! })
    : null;
  return redis;
}

const memory = new Map<string, { count: number; resetAt: number }>();

function consumeMemory(key: string, rule: Rule, now = Date.now()): ConsumeResult {
  const entry = memory.get(key);
  if (!entry || entry.resetAt <= now) {
    memory.set(key, { count: 1, resetAt: now + rule.window * 1000 });
    if (memory.size > 10_000) {
      for (const [k, v] of memory) if (v.resetAt <= now) memory.delete(k);
    }
    return { allowed: true, remaining: rule.max - 1, retryAfter: 0 };
  }
  entry.count += 1;
  const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
  return { allowed: entry.count <= rule.max, remaining: Math.max(0, rule.max - entry.count), retryAfter };
}

export async function consume(key: string, rule: Rule): Promise<ConsumeResult> {
  if (serverEnv().DISABLE_RATE_LIMITS === "1") return { allowed: true, remaining: rule.max, retryAfter: 0 };
  const r = getRedis();
  if (!r) return consumeMemory(key, rule);
  const [count, ttl] = (await r.eval(LUA, [`rl:${key}`], [String(rule.window)])) as [number, number];
  return {
    allowed: count <= rule.max,
    remaining: Math.max(0, rule.max - count),
    retryAfter: count <= rule.max ? 0 : Math.max(1, ttl),
  };
}

/** Named limits for app actions. Tune here, not at call sites. */
export const LIMITS = {
  "notifications.read": { window: 60, max: 120 },
  "account.update": { window: 60, max: 30 },
  "account.security": { window: 3600, max: 20 },
  "account.export": { window: 3600, max: 5 },
  "channel.create": { window: 3600, max: 5 },
  "handle.check": { window: 60, max: 40 },
  "geo.lookup": { window: 60, max: 60 },
  "geo.cities": { window: 60, max: 120 },
  "deal.save": { window: 60, max: 60 },
  "deal.contact": { window: 3600, max: 60 },
  "search.query": { window: 60, max: 60 },
  "upload.sign": { window: 3600, max: 120 },
  "deal.write": { window: 3600, max: 200 },
  "deal.status": { window: 3600, max: 300 },
  "analytics.export": { window: 3600, max: 30 },
  "moderation.decide": { window: 60, max: 120 },
  "report.create": { window: 86_400, max: 10 },
  "collection.write": { window: 60, max: 60 },
  "verification.submit": { window: 86_400, max: 5 },
  "search.save": { window: 3600, max: 30 },
  "appeal.create": { window: 86_400, max: 10 },
  "admin.write": { window: 3600, max: 300 },
  "deal.create": { window: 86_400, max: 30 },
  "follow.toggle": { window: 60, max: 60 },
  "like.toggle": { window: 60, max: 60 },
  "review.write": { window: 3600, max: 30 },
  "review.flag": { window: 3600, max: 30 },
  "contact.form": { window: 3600, max: 5 },
  "events.ingest": { window: 60, max: 120 },
} satisfies Record<string, Rule>;

export type LimitName = keyof typeof LIMITS;

/** Throws AppError("RATE_LIMITED") when the caller is over the limit. */
export async function enforceRateLimit(name: LimitName, identifier: string): Promise<void> {
  const result = await consume(`${name}:${identifier}`, LIMITS[name]);
  if (!result.allowed) {
    throw new AppError("RATE_LIMITED", undefined, { internal: { name, identifier, retryAfter: result.retryAfter } });
  }
}

/** Test helper. */
export function __resetMemoryRateLimitsForTests() {
  memory.clear();
}
