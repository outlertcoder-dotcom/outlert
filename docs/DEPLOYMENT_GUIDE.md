# Deployment guide

Target: **Vercel** (app + cron) · **Neon** (Postgres) · **Cloudflare R2** (media) · **Resend**
(email) · **Upstash** (rate limits) · **GitHub Actions** (CI).

## 0. Local first

```bash
nvm use                       # Node 22
pnpm install
docker compose up -d          # Postgres 17 with outlert_dev, outlert_test, outlert_shadow
cp .env.example .env.local    # set DATABASE_URL=postgresql://outlert:outlert@localhost:5432/outlert_dev
                              # SHADOW_DATABASE_URL=…/outlert_shadow, BETTER_AUTH_SECRET, BETTER_AUTH_URL
pnpm db:deploy && pnpm db:check-drift && scripts/verify-migrations.sh && pnpm db:seed
pnpm geo:import --fixture   # offline dev fixture; use `pnpm geo:import US` for full data
pnpm geo:import-cities --fixture  # offline city fixture; `pnpm geo:import-cities ALL` for every country
pnpm db:seed:demo           # optional sample channels/deals (never in production)
pnpm dev
pnpm verify && pnpm test:integration && pnpm build && pnpm test:e2e
```

If `db:check-drift` reports changes, see ADR 0002.

## 1. Neon

1. Create project `outlert`, region **AWS us-east-1** (same as Vercel `iad1`), Postgres 17.
2. Branches: `main` = production; create `dev` and `shadow` branches.
3. Copy both connection strings from the dashboard: pooled (`-pooler`) → `DATABASE_URL`,
   direct → `DATABASE_URL_UNPOOLED`. Keep `sslmode=require`.
4. Production compute: disable scale-to-zero; set autoscaling min/max to taste (e.g. 0.5–2 CU).
5. Set the history retention window (point-in-time restore) to at least 7 days.
6. Optional: install the **Neon ↔ Vercel integration** so every preview deployment gets its own
   database branch automatically.

## 2. Cloudflare R2

1. Create buckets: `outlert-media-incoming` (private), `outlert-media-public`, `outlert-private-docs` (private).
2. Incoming bucket: lifecycle rule "delete objects after 1 day"; CORS rule:
   ```json
   [
     {
       "AllowedOrigins": ["https://www.outlert.com", "https://outlert.vercel.app", "http://localhost:3000"],
       "AllowedMethods": ["PUT"],
       "AllowedHeaders": ["content-type", "content-length"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
   (add your preview domain if you test uploads on previews). Without R2 credentials, local development
   uses the local-disk driver (`STORAGE_LOCAL_DIR`, served from `/media`). On Vercel (any environment) and in
   production the local driver is refused: `/api/uploads/sign` answers **503 "Image uploads are temporarily
   unavailable."** and `/api/health` shows `storage: "not_configured"`.
3. Public bucket: connect custom domain `media.outlert.com` (enables Cloudflare cache) →
   `NEXT_PUBLIC_MEDIA_BASE_URL`. For a preview you can instead enable the bucket's **Public Development URL**
   (`https://pub-….r2.dev`, rate-limited, not for production). The value is baked in at build time and
   allowed by `images.remotePatterns` and the CSP: **redeploy after setting or changing it**.
4. Create an API token with **Object Read & Write** limited to these three buckets →
   `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`.
5. Troubleshooting "Upload failed": the uploader now names the failing step. "Upload blocked by storage
   settings (CORS)" → the incoming bucket's CORS rule is missing your site's origin. "Image uploads are
   temporarily unavailable" → R2 variables missing on that deployment. Server-side failures are logged as
   `app.error` with `step: "sign" | "complete"` (and posted to `ERROR_WEBHOOK_URL` if set).

## 3. Resend

1. Add and verify your sending domain (SPF, DKIM, and a DMARC record).
2. Create an API key with "Sending access" → `RESEND_API_KEY`; set `EMAIL_FROM`, `EMAIL_REPLY_TO`.

## 3b. Google sign-in

1. Google Cloud Console → create project "Outlert" → **OAuth consent screen**: External, app name
   Outlert, support email, authorized domain `outlert.com`, scopes `openid email profile`.
   Publish the app (Testing mode only allows listed test users).
2. **Credentials → Create OAuth client ID → Web application**.
   - Authorized JavaScript origins: `https://www.outlert.com` (and `http://localhost:3000` for dev).
   - Authorized redirect URIs: `https://www.outlert.com/api/auth/callback/google`
     (and `http://localhost:3000/api/auth/callback/google`).
3. Copy the client ID/secret → `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
4. Add Google's official "G" mark (docs/SECURITY.md § Google branding) and set `NEXT_PUBLIC_GOOGLE_MARK=1`.

## 3c. Cloudflare Turnstile

Cloudflare dashboard → Turnstile → Add widget (Managed mode) for `outlert.com` (+ `localhost` for
testing) → `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`.

## 4. Upstash Redis

Create a regional database in `us-east-1` → `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`.

## 5. Vercel

1. Import the GitHub repo; framework Next.js; Node 22.
2. Environment variables (Production / Preview / Development) per `ENVIRONMENT_VARIABLES.md`.
   Production: `APP_ENV=production`, `NEXT_PUBLIC_APP_URL=https://www.outlert.com`,
   `BETTER_AUTH_URL=https://www.outlert.com`, fresh `BETTER_AUTH_SECRET`, `CRON_SECRET`,
   `ANALYTICS_HMAC_SECRET` (`openssl rand -hex 32`).
3. `vercel.json` runs `pnpm db:deploy && pnpm build`, so migrations apply before each build
   against that environment's database (direct URL). Migrations must be backward compatible
   (expand → deploy → contract).
4. Domains: add `www.outlert.com` (primary) and `outlert.com` set to **redirect (308) to www**. HTTPS is automatic.
   Production env: `NEXT_PUBLIC_APP_URL=https://www.outlert.com`, `BETTER_AUTH_URL=https://www.outlert.com`.

## 6. First owner

1. Set `OWNER_EMAIL` in your local shell pointing at production env vars (or a one-off Vercel run).
2. Sign up on the live site with that email and verify it.
3. Run `pnpm db:seed` with production `DATABASE_URL_UNPOOLED` → the user becomes OWNER (audited).
4. Run `pnpm geo:import US` with production `DATABASE_URL_UNPOOLED` once (≈41k US ZIP centroids,
   downloads from GeoNames). Re-run yearly; add country codes when expanding.
5. In Vercel → Settings → Cron Jobs, confirm the jobs in `vercel.json` are listed (`trending`,
   `prune-notifications`, `prune-uploads`, `expire-deals`, `deal-reminders`, `rollup-stats`, `prune-events`, `expire-suspensions`, `search-alerts`, `review-reminders`, `infer-interests`,
   `prune-verification-docs`. On Hobby every job runs once a day (as `vercel.json` is today); on Pro, restore the
   schedules in `docs/OPERATIONS.md` §2 — expire-deals every 10 min, trending every 15 min, the hourly jobs hourly)
   and `CRON_SECRET` is set (crons only run on Production). If you migrate existing event data, run
   `pnpm analytics:backfill --days 90` once afterwards.
6. Never run `pnpm db:seed:demo` against production (it refuses when `APP_ENV=production`). It creates
   demo logins with a published password for local/preview review only.

## 7. Smoke test

- `GET https://www.outlert.com/api/health` → `200`, `database: ok`, `storage: ok`, `email: configured`,
  `rateLimitStore: redis`.
- Sign up → receive the Resend email → verify → bell appears in the header.

## 8. Backups & recovery

- Neon point-in-time restore (history window ≥ 7 days). Practice a restore to a branch quarterly.
- Nightly logical backup (`pg_dump` to the private R2 bucket, 30-day lifecycle) is added in Phase 10.

## Rollback

Vercel "Instant Rollback" to the previous deployment. Because migrations are expand/contract, the
previous build works with the newer schema. Never roll back a migration that dropped data;
restore from a Neon branch instead.

## Private documents (Phase 9)

- Create the private R2 bucket named by `R2_BUCKET_PRIVATE` (default `outlert-private-docs`) with **no public
  access**. The app token needs read/write on it.
- Set `DATA_ENCRYPTION_KEY` (`openssl rand -base64 32`). Store it in a password manager too: losing it makes
  stored registration numbers unreadable. Rotating it requires re-encrypting `BusinessVerification.registrationNumber`.
