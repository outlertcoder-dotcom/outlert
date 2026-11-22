/**
 * Integration tests run against a real PostgreSQL database with both migrations
 * applied (CI: a Postgres service container or a Neon branch).
 * TEST_DATABASE_URL defaults to the local docker-compose database.
 */
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://outlert:outlert@localhost:5432/outlert_test";
process.env.BETTER_AUTH_SECRET ??= "test-secret-test-secret-test-secret-0123";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
delete process.env.RESEND_API_KEY;
delete process.env.UPSTASH_REDIS_REST_URL;
process.env.OWNER_EMAIL = "owner@example.com";
