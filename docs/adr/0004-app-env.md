# ADR 0004: APP_ENV separates deployment tier from NODE_ENV

**Status:** accepted (Phase 2). **Date:** 2026-11-18.

`NODE_ENV` is always `production` during `next build`, so it can't distinguish a real production
deploy from a local or CI build. `APP_ENV` (`development` | `preview` | `production`, defaulting to
`VERCEL_ENV` on Vercel) controls strictness: with `APP_ENV=production`, missing Resend, R2, Upstash,
`CRON_SECRET` or `ANALYTICS_HMAC_SECRET` is a hard startup error, and the breached-password check is on.
