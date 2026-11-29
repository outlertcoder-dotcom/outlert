# Environment variables

Validated at first use by `src/server/env.ts` (Zod). Missing or invalid values produce one error
listing every problem. Template: `.env.example`. Never commit `.env*` files except `.env.example`.

| Variable                                                    | Required                                          | Scope  | Purpose                                                           |
| ----------------------------------------------------------- | ------------------------------------------------- | ------ | ----------------------------------------------------------------- |
| `APP_ENV`                                                   | no (default `development`; Vercel → `VERCEL_ENV`) | server | `production` makes the integrations below mandatory (ADR 0004)    |
| `NEXT_PUBLIC_APP_NAME`                                      | no                                                | public | Brand name (default "Outlert")                                    |
| `NEXT_PUBLIC_APP_URL`                                       | yes                                               | public | Canonical origin for metadata, sitemap, email links               |
| `NEXT_PUBLIC_MEDIA_BASE_URL`                                | prod                                              | public | Public R2 bucket origin (custom domain, or the `pub-….r2.dev` URL for previews). Baked in at build time: redeploy after changing it |
| `NEXT_PUBLIC_MAP_TILE_URL`                                  | no                                                | public | Map tiles for the seller location pin, e.g. `https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=…`. Default: OpenStreetMap standard tiles (fine for low traffic; use a provider key in production per the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/)). Its host is added to the CSP `img-src` at build time |
| `NEXT_PUBLIC_MAP_ATTRIBUTION`                               | with a custom tile URL                            | public | Attribution HTML your tile provider requires (default: OpenStreetMap contributors) |
| `DATABASE_URL`                                              | **yes**                                           | server | Neon **pooled** URL (`-pooler` host) used at runtime              |
| `DATABASE_URL_UNPOOLED`                                     | prod                                              | CLI    | Neon **direct** URL for migrations/Studio                         |
| `SHADOW_DATABASE_URL`                                       | dev/CI                                            | CLI    | Empty DB for `migrate dev` / `db:check-drift`                     |
| `DATABASE_DRIVER`                                           | no                                                | server | `neon` or `pg`; auto-detected from the host                       |
| `BETTER_AUTH_SECRET`                                        | **yes** (≥32 chars)                               | server | Signs sessions/tokens. `openssl rand -base64 32`                  |
| `BETTER_AUTH_URL`                                           | **yes**                                           | server | Public origin; also the CSRF origin for Route Handlers            |
| `RESEND_API_KEY`                                            | prod                                              | server | Without it, emails print to the console (dev/test)                |
| `EMAIL_FROM`                                                | prod                                              | server | Verified sender, e.g. `Outlert <no-reply@yourdomain.com>`         |
| `EMAIL_REPLY_TO`                                            | no                                                | server | Support address                                                   |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | prod                                              | server | R2 API token scoped to the three buckets (Object Read & Write)    |
| `R2_BUCKET_INCOMING` / `_PUBLIC` / `_PRIVATE`               | no (defaults)                                     | server | Bucket names                                                      |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`        | prod                                              | server | Shared rate-limit store                                           |
| `CRON_SECRET`                                               | prod                                              | server | Bearer token Vercel Cron sends to `/api/cron/*`                   |
| `ERROR_WEBHOOK_URL`                                         | optional                                          | server | Slack/Discord-style webhook for error alerts (Phase 10)           |
| `DATA_ENCRYPTION_KEY`                                       | prod                                              | server | 32 bytes base64; encrypts business registration numbers (Phase 9) |
| `ANALYTICS_HMAC_SECRET`                                     | prod                                              | server | Keys anonymous visitor hashes (Phase 4/7)                         |
| `OWNER_EMAIL`                                               | seed                                              | CLI    | Promoted to OWNER by `pnpm db:seed` once signed up + verified     |
| `TEST_DATABASE_URL`                                         | tests                                             | CLI    | Integration test DB (default local `outlert_test`)                |
| `PLAYWRIGHT_CHROME_PATH`, `E2E_BASE_URL`                    | no                                                | CLI    | E2E browser override / target URL                                 |

Rules: anything prefixed `NEXT_PUBLIC_` ships to browsers — never put secrets there. Rotate
`BETTER_AUTH_SECRET` only with a planned forced sign-out.

| `STORAGE_LOCAL_DIR` | no (default `.storage`) | server | Dev/preview without R2: uploads stored on disk and served from `/media` |
