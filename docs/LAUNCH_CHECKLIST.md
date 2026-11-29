# Launch checklist — www.outlert.com

Tick every line before pointing the domain at production. Owner: sohailahmedsw@gmail.com.

## Accounts and infrastructure

- [ ] Vercel project on the **Pro** plan (13 cron jobs, longer function timeouts), region `iad1`, Neon integration connected.
- [ ] Neon production branch with PITR ≥ 7 days; a `dev` branch for previews; alerts on CPU/storage.
- [ ] Cloudflare R2: public media bucket (custom domain e.g. `media.outlert.com`, CORS rule from the deployment guide),
      incoming bucket (24 h lifecycle), private documents bucket (no public access), one scoped API token.
- [ ] Resend: `outlert.com` domain verified (SPF, DKIM, DMARC `p=quarantine`), from-address set.
- [ ] Upstash Redis for rate limits (`/api/health` must show `rateLimitStore: "redis"`).
- [ ] Google OAuth client with `https://www.outlert.com/api/auth/callback/google` as redirect URI; consent screen published.
- [ ] Cloudflare Turnstile site + secret keys.
- [ ] DNS: apex → `www` redirect; `www` → Vercel; HSTS preload submitted after a week of stable HTTPS.

## Configuration

- [ ] Every variable in `docs/ENVIRONMENT_VARIABLES.md` set for Production with `APP_ENV=production`
      (the app refuses to boot if a required one is missing).
- [ ] Fresh random values for `BETTER_AUTH_SECRET`, `CRON_SECRET`, `ANALYTICS_HMAC_SECRET`, `DATA_ENCRYPTION_KEY`
      (`openssl rand -base64 32`), saved in the password manager.
- [ ] `MAIL_DEV_DIR` and `DISABLE_RATE_LIMITS` **not** set anywhere in Production.
- [ ] `OWNER_EMAIL=sohailahmedsw@gmail.com`. Never run `pnpm db:seed:demo` against production.
- [ ] Optional: `ERROR_WEBHOOK_URL` (Slack/Discord) for error alerts; a log drain attached.

## Data

- [ ] `pnpm db:deploy && pnpm db:check-drift && pnpm db:seed` against production.
- [ ] `pnpm geo:import-cities ALL` (cities for every picker and "near you") and `pnpm geo:import US` (US ZIP search).
- [ ] R2 incoming bucket CORS allows the production origin (and `https://outlert.vercel.app` while it is used);
      `NEXT_PUBLIC_MEDIA_BASE_URL` set before the build; `/api/health` → `storage: "ok"`.
- [ ] Map tiles: set `NEXT_PUBLIC_MAP_TILE_URL` to a provider with a key (MapTiler/Stadia) before heavy traffic.
- [ ] Owner signs up with Google or email, verifies, re-runs `pnpm db:seed` → OWNER role granted.
- [ ] In `/admin/team`, add moderators with the **Moderator** preset; everyone turns on two-step verification.
- [ ] Review `/admin/settings` defaults (3 reviewed deals for new channels, 60% / 80% discount thresholds).

## Verification

- [ ] CI green on `main`: lint, typecheck, unit, integration, migration drift, build, E2E.
- [ ] `GET /api/health` → 200, `database: ok`, `storage: ok`, `email: configured`, `rateLimitStore: redis`.
- [ ] Smoke test on production: sign up, verify email, Google sign-in, create a channel, upload a cover, post a deal,
      approve it from another admin account, save it, receive the notification, report it, dismiss the report.
- [ ] Share a deal link in Slack/WhatsApp — the share image shows.
- [ ] `https://www.outlert.com/sitemap.xml` and `/robots.txt` load; submit the sitemap in Google Search Console.
- [ ] Security headers check (securityheaders.com): CSP, HSTS, nosniff, frame denial present.
- [ ] Uptime monitor on `/api/health`; first backup taken with `scripts/ops/backup.sh` and a restore drill passed.

## Legal and content

- [ ] Terms, Privacy and Affiliate disclosure reviewed by a lawyer for your launch markets.
- [ ] Support inbox (e.g. support@outlert.com) monitored — suspension emails tell members to reply there.
- [ ] Prohibited items list matches what moderators enforce.
