# Outlert — TODO

Findings from the live-site review on 2026-12-04 (https://outlert.vercel.app). Ordered by priority inside each
section. Tick items off here and note the change in `docs/CHANGELOG.md` as usual.

Current state: storage (R2), database (Neon), rate limits (Upstash) and GeoNames cities are live; the testing_V1
client fixes are deployed and uploads work end to end.

---

## 1. Waiting on the client (accounts, payment, domain)

These need the client's accounts or a paid plan. Do them as soon as the client provides access.

- [ ] **Email (Resend)** — verify the sending domain, set `RESEND_API_KEY`, `EMAIL_FROM` (and `EMAIL_REPLY_TO`) in
      Vercel. Until then `/api/health` shows `email: "not_configured"` and sign-up verification, password reset and
      notification emails are not delivered.
- [ ] **Vercel Pro** — the 13 cron jobs in `vercel.json` (expire deals every 10 min, trending every 15 min, hourly
      rollups, reminders, search alerts, suspensions) only run daily on Hobby. Without Pro, expired deals stay live for
      hours. Interim option: call the same `/api/cron/*` routes from Upstash QStash or cron-job.org with `CRON_SECRET`.
- [ ] **Custom domain** (e.g. `www.outlert.com`) — add to Vercel, then update `NEXT_PUBLIC_APP_URL`,
      `BETTER_AUTH_URL`, Google OAuth redirect URI, and the R2 incoming bucket CORS `AllowedOrigins`.
- [ ] **Media domain** (e.g. `media.outlert.com`) on the `outlert-media-public` bucket — the `r2.dev` URL is
      rate-limited and not for production. Set `NEXT_PUBLIC_MEDIA_BASE_URL` and redeploy.
- [ ] **Map tiles key** (MapTiler or Stadia) — set `NEXT_PUBLIC_MAP_TILE_URL`; OpenStreetMap's public tiles are for
      light use only. Add the tile host to CSP `img-src` in `next.config.ts` if it differs.
- [ ] **Switch to `APP_ENV=production`** on Vercel Production — only after all of the above are set (production
      mode makes every missing integration a hard error).
- [ ] Work through `docs/LAUNCH_CHECKLIST.md` line by line once the domain is live.

## 2. Before real users (no client input needed)

- [ ] **Remove demo data from the live database** — `pnpm db:seed:demo --remove` against production. Demo shops,
      deals and demo logins (published password) are currently live.
- [ ] **Separate dev database** — create a Neon `dev` branch and point the local `.env` at it. Today the local
      `.env` points at the production database, so local scripts and tests can write to real data.
- [ ] **Moderation backlog** — deals have been waiting in `/admin/moderation` since 2026-11-29. Review them.
- [ ] **First backup + restore drill** — `scripts/ops/backup.sh` and `scripts/ops/restore-drill.sh`
      (`docs/OPERATIONS.md`). Set Neon point-in-time restore to at least 7 days.
- [ ] **Uptime monitor** — UptimeRobot / Better Stack on `/api/health` every 5 minutes, alerting the owner.
- [ ] **Error alerts** — set `ERROR_WEBHOOK_URL` (Slack/Discord) so server errors reach someone.
- [ ] **Protect `main` on GitHub** — CI (`.github/workflows/ci.yml`: lint, typecheck, unit, migrations, integration,
      build, e2e) already runs on PRs and pushes to `main`. Add a branch rule "require CI to pass" and work on
      branches + PRs, so a failing commit can't auto-deploy. (GitHub → Settings → Branches.)
- [ ] **Local test database** — this PC has no Docker/Postgres, so integration tests only run in CI. Install Docker
      Desktop (then `docker compose up -d`) or PostgreSQL 17 to run `pnpm test:integration` locally.

## 3. Robustness (code)

- [x] **Moderator alerts** — done 2026-12-05 (`MODERATION_QUEUE`, `review-reminders` cron).
- [x] **Shorter cache for empty results** — done 2026-12-05 (`lookupCacheControl`: 5 min for empty answers).
- [x] **Leftover review-round test files** — `.overflow-check` removed; `.prod-check` kept as the live smoke check.
- [x] **Backfill `Address.cityId`** — script done (`pnpm geo:backfill-cities`). Dry run on production: 20 of 21
      addresses would be linked. **Still to do:** run it with `--apply` against production (owner's go-ahead).

## 4. Easier to use (UAE / Pakistan market)

- [x] **"Why is my deal pending?"** — done 2026-12-05 (note on the seller's Deals page with "N of 3 approved").
- [x] **WhatsApp contact** — already built (channel contact field + WhatsApp button on deals).
- [x] **Camera upload** — done 2026-12-05 ("Take a photo" on touch devices).
- [ ] **Arabic and Urdu (RTL)** — i18n with right-to-left layout, starting with buyer pages (home, deal, channel,
      search).
- [ ] **Simpler first deal** — guided short form for a seller's first deal (title, price, photo, city, contact).
- [ ] **Phone-first sign-in** — phone number + SMS code as an alternative to email (many users in PK rarely use
      email). Needs an SMS provider account (Twilio / local gateway) — client.

### Look and feel (branch `ui/look-and-feel`, 2026-12-05)

- [x] Broken images → fallbacks; sticky "Get deal" bar on phones; seller box below the action; shorter phone header;
      one-row filters; one-line "no local deals" note; one card size everywhere; green discount badges; shorter
      channel cover; "Like" instead of "0"; title hint.
- [ ] **Arabic / Urdu (RTL)** — needs an i18n library, translated strings (client to supply or approve
      translations) and a language switcher; separate project.
- [ ] Client decision: show "Online" / "ships from" on cards again? (They asked to remove it in testing_V1.)

## 4b. Speed (review of a 31-point checklist, 2026-12-06)

To do, in this order (one commit each):

- [ ] **Measure first** — Lighthouse on a throttled phone (Slow 4G, 4× CPU) for home, deals, deal page, channel;
      record the baseline here. Add Vercel Speed Insights for real-user Core Web Vitals (allow its endpoint in CSP).
- [ ] **Timeouts on outside calls** — only the error webhook has one today. Add timeouts to R2 (S3 client request
      handler), Resend, Upstash and Google sign-in calls so a slow service can't hang a page or action.
- [ ] **Search suggestions** — debounced autocomplete under the header search (deal titles, shops, categories) with
      abort of stale requests, like the city picker already does.
- [ ] **Query audit** — log queries on the key pages to catch N+1 loops and slow queries; add any missing index to
      `schema.prisma` (+ migration).
- [ ] **Remove unused dependencies** — run `knip` / `depcheck`, drop what nothing imports.
- [ ] **React Compiler** — turn on `reactCompiler` (automatic memoisation, fewer re-renders); check forms and pickers.
- [ ] Later, with real traffic: OpenTelemetry tracing (`@vercel/otel`) for slow requests.

Already in place (no work needed): skeleton screens (`DealGridSkeleton`, Suspense fallbacks) · WebP image variants ·
stale picker requests aborted, events deduped · debounced pickers · paginated lists (24 per page) · Vercel CDN for
static files, Brotli/Gzip automatic · optimistic Save / Follow / Like · lazy images (first row `priority`) · parallel
queries (`Promise.all`) · declared indexes · server in `iad1` next to Neon `us-east-1` · server rendering with Partial
Prerendering + `"use cache"` · no third-party scripts · per-page JS split, Leaflet loaded on demand · card queries
select only needed columns · Neon connection pooler · immutable cache headers on images and static files · Vercel load
balancing · self-hosted variable font, Latin only.

Not needed here: streaming AI tokens (no AI), virtualised lists (pages hold 24 items), Redis cache for hot data (the
Next.js data cache already does it), and a queue (listed under Scaling).

## 5. Scaling (when traffic grows)

- [ ] **Background queue** (Upstash QStash) for follower fan-out, emails and search alerts — retries and large
      follower counts without long cron runs.
- [ ] **Read replica** (Neon) for analytics reports and admin pages.
- [ ] **Dedicated search** (Meilisearch / Typesense) once deals reach the hundreds of thousands — typo tolerance and
      faster filters; Postgres full-text search is fine until then.
- [ ] **Partition `AnalyticsEvent` by month** at high volume (already pruned to 90 days).
- [ ] **Load test** key pages and `/go/[shortId]` before a marketing push.
