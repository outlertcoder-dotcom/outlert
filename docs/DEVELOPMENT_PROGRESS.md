# Development progress

## Status

| Phase | Scope                               | Status                 |
| ----- | ----------------------------------- | ---------------------- |
| 1     | Product planning & architecture     | ✅ Approved 2026-11-18 |
| 2     | Project foundation                  | ✅ Built 2026-11-18    |
| 3     | Authentication & user management    | ✅ Built 2026-11-19    |
| 4     | Deal discovery (+ near-you default) | ✅ Built 2026-11-19    |
| 5     | Business channel system             | ✅ Built 2026-11-20    |
| 6     | Deal management (+ moderation core) | ✅ Built 2026-11-21    |
| 7     | Analytics                           | ✅ Built 2026-11-21    |
| 8     | Admin & owner system                | ✅ Built 2026-11-22    |
| 9     | Advanced features                   | ✅ Built 2026-11-22    |
| 10    | Production readiness                | ✅ Built 2026-11-22    |
| —     | Client fix round testing_V1 (12)    | ✅ Built 2026-11-29    |
| —     | Robustness round (TODO.md)          | ✅ Built 2026-12-05    |

## Robustness round — 2026-12-05

From the live-site review (`TODO.md`). Moderator alerts (`MODERATION_QUEUE`, daily `review-reminders` cron), seller
explanation of pending reviews, "Take a photo" on phones, short CDN cache for empty geo lookups,
`geo:backfill-cities` script. Lint, typecheck and unit tests pass locally; the new integration test
(`tests/integration/moderation-alerts.test.ts`) and the migration check run in CI (no local Postgres on the dev
machine this round).

## Client fix round testing_V1 — delivered 2026-11-29

Four groups, each committed separately after lint, typecheck and tests:

- **A. Uploads**: clear 503 without storage on Vercel/production, real failure reasons in the uploader, server-side
  reporting per step, browser-side resize for large/HEIC photos.
- **B. Location foundation**: `City` table (GeoNames, every country) + importer + `/api/geo/cities`; city
  references on addresses and profiles; one country-aware place label; channel setup/settings city pickers;
  map pin with keyboard and device location; coordinates precedence pin → city → postal code.
- **C. Forms**: accessible `Combobox` for long lists; profile time-zone picker and home city; deal-address city
  picker in the channel's country; `DateTimePicker`; minimum discount setting; percent-off percentage; currency by
  country.
- **D. UI fixes**: channel description clamp + About; new-tab links outside labels + `#seller-rules`; welcome and
  report-update notification links.

Tests: unit (geo labels, cities import, uploads messages, pricing/time, linkify), integration (city search,
coordinates precedence, Karachi seller near a Karachi buyer, minimum discount, percent-off, deal address country),
E2E `client-fixes.spec.ts` (new-tab links, map pinning, minimum discount, date presets, description clamp) and the
quality sweep now also covers sign-up, privacy, profile, channel settings and the deal editor.

Known limitations: OpenStreetMap's public tiles are for light use (set `NEXT_PUBLIC_MAP_TILE_URL` to a keyed
provider before launch); typed (non-list) cities remain only for countries without GeoNames cities; existing
addresses aren't backfilled with `cityId` (pre-selected when edited).

## Phase 10 — delivered

- Security: Content-Security-Policy with violation reporting, full header set, raw-SQL hardening, dependency audit
  clean (and in CI), Dependabot, written security review (`docs/SECURITY.md`).
- Observability: `onRequestError` instrumentation, structured JSON logs, optional error webhook, boot-time config check.
- Reliability: backup and restore-drill scripts (tested locally), operations runbook with monitoring, cron table,
  incident steps and secret rotation (`docs/OPERATIONS.md`).
- Performance: index for per-member activity (inferred interests job); heavy chart code only on analytics pages.
- Quality: accessibility / layout / page-error sweep on desktop and phone (`e2e/quality.spec.ts`); installable
  web app manifest and icons; personal pages excluded from robots.
- Launch: step-by-step `docs/LAUNCH_CHECKLIST.md`; CI now backfills analytics before E2E.

### What's left for launch (needs the owner's accounts)

- Create the Vercel, Neon, R2, Resend, Upstash, Google OAuth and Turnstile accounts and fill in production env vars.
- DNS for www.outlert.com and Resend; submit the sitemap to Google Search Console.
- Legal review of Terms / Privacy / Affiliate disclosure for the launch markets.

## Phase 9 — delivered

- "For you" feed (`/for-you`, home rail): explicit + inferred interests, follows, distance, freshness,
  engagement and discount; per-channel cap; 15% exploration; each card says why it was picked.
- Collections: add any deal from its page, private or shared by link, manage in `/dashboard/collections`.
- Saved searches with hourly alerts (max one per search per day), managed in `/dashboard/searches`.
- Business verification: seller request with legal name, encrypted registration number and private documents
  (`/business/verification`); staff queue with audited document and number viewing (`/admin/verifications`).
- Trust panel on deals and channel About tabs; generated share images for deals and channels.
- Category management for staff (`/admin/categories`).
- Tests: unit (ranking, exploration, inferred interests, encryption), integration (collections privacy, for-you
  order and reasons, inferred interests, saved-search alerts, verification end to end), E2E (for you, collections,
  saved search, verification review, categories, share images, axe).

### Known limitations (Phase 9)

- Search alerts are in-app (and email if the member turns it on); no push notifications yet.
- Verification expiry/renewal reminders are stored (1 year) but no reminder is sent yet.
- Recommendations are rule-based; there's no learned model.

## Phase 8 — delivered

- Member reports on deals and channels (reason + details, deduplicated, sign-in required, rate-limited);
  reporters are told the outcome. Auto-hide for new/restricted channels after several reporters.
- Reports queue (`/admin/reports`) grouped by target with channel history; actions: no violation, warn,
  remove deal, suspend channel — each closes the reports.
- Deal removal/restore (`/admin/deals`), member search and profiles with history (`/admin/users`), warn /
  suspend (1, 3, 7, 30 days, indefinite, close account) / reinstate with optional channel suspension.
- Channels (`/admin/channels`): trust level, verified badge, suspend/reinstate, recent deals and history.
- Appeals: members appeal from `/dashboard/standing`; `/admin/appeals` lets a different admin uphold or
  overturn (overturning reverses the action).
- Team (`/admin/team`, owner): add admins by email with permission presets, edit access, promote/demote,
  last-owner protection. Settings (`/admin/settings`, owner): bounded moderation and retention settings.
- Audit log (`/admin/audit`): filter by area, staff email or item; before/after values.
- Tests: unit (policy, settings validation), integration (reports, auto-hide, removal → appeal → restore,
  restriction appeal, suspensions and sessions, hierarchy, team, settings), E2E (report dialog, reports
  queue, access control, team/settings/audit, appeal decision, axe).

### Known limitations (Phase 8)

- Suspended members can't sign in to appeal; they reply to the suspension email (support inbox).
- Business verification is decided directly by staff; the seller-side request flow with documents is Phase 9.
- Category management (`CATEGORIES_MANAGE`) UI is not built yet; categories are seeded.

## Phase 7 — delivered

- Daily rollups (deal, channel, platform) from deduplicated, bot-filtered events; hourly cron, idempotent;
  backfill script; raw events pruned after 90 days.
- Business analytics (`/business/analytics`): 7/28/90/365-day and custom ranges, comparison with the previous
  period, impressions, views, unique viewers, view rate, clicks, CTR, saves, followers; trend chart with
  metric tabs and table view; top deals; where impressions happen, where views come from, devices; CSV export.
- Platform analytics (`/admin/analytics`, `ANALYTICS_VIEW`): members, channels, live/pending/expired deals,
  new members, active members and visitors per day, publishing, engagement trends, popular categories and
  channels, top deals, countries, US states, devices; audited CSV export (`ANALYTICS_EXPORT`).
- Admin shell: `/admin` home with role-aware sections and pending-review badge.
- Tests: unit (ranges, CSV injection), integration (rollup correctness, idempotency, channel scoping,
  pruning), E2E (seller analytics + export, staff access, 404/403 for members, axe).

### Known limitations (Phase 7)

- Days are UTC; a seller in California sees "today" roll over at 4–5 pm local time.
- Breakdowns (sources, devices, geography) only cover the last 90 days (raw retention).
- Demo traffic starts when demo deals were published (last ~8 days), so long ranges look like a launch ramp.

## Phase 6 — delivered

- Deal editor (`/business/deals/new`, `/business/deals/:id/edit`): type, category, description,
  offer kind (price drop, % off, BOGO, free, other), prices with automatic discount and a warning for
  suspicious discounts, coupon code, how to get it (website link, affiliate link, contact, in store)
  with channel or custom location, up to 10 photos (reorder, cover, descriptions), start/end dates in
  the seller's time zone, stock, terms; live card preview; save draft; unsaved-changes guard.
- Deals list (`/business/deals`) with status tabs and counts, search, per-deal stats, and actions:
  edit, publish, pause/resume, renew, withdraw, archive/restore, duplicate, delete.
- Lifecycle: Draft → In review / Live → Paused / Expired → Renewed; Rejected → resubmit; Archived.
- Hybrid moderation: automated risk checks (discount size, off-platform payment, pressure language,
  duplicates, posting velocity, links to sites with removed deals) + trust level decide publish vs
  review. NEW channels are reviewed until 3 approvals, then graduate automatically.
- Review queue (`/admin/moderation`) for moderators: riskiest first, signals in plain words, approve or
  reject with a reason the seller reads; seller notifications; audit + moderation history.
- Jobs: automatic expiry (10 min), "saved deal ending soon" reminders (hourly), follower notifications
  on first publish (batched).
- Demo: a new channel with two deals waiting for review, a demo moderator and demo seller login.
- Tests: 125 unit, 104 integration, 77 E2E.

## Known limitations (Phase 6)

- User reports, removals, appeals and the full admin panel are Phase 8 (the lifecycle already supports them).
- Edits to a live deal that need re-review hide it until approved (no "live old version + pending new
  version" yet).
- Analytics over time come in Phase 7; per-deal totals are shown now.

## Phase 5 — delivered

- Channel directory (`/channels`) with nearest-first sorting, search, category and verified filters.
- YouTube-style channel page: cover, avatar, verified badge, follower count, follow, share, tabs for
  live deals (with "Featured"), ended deals and About (business info, socials, map link, contact reveal).
  Old handles redirect. LocalBusiness/Organization JSON-LD; thin channels are noindex.
- Follow system: optimistic follow button, sign-in prompt for visitors, `/dashboard/following`,
  home "From channels you follow", NEW_FOLLOWER notifications (once per follower).
- Business area (`/business/*`): setup checklist after channel creation, overview with week-over-week
  impressions / views / clicks / followers (clicks explicitly not sales), top deals with CTR, deal
  counts by status, recent followers; channel settings for images, profile, contact & social links,
  location (public address switch), handle change (30-day cooldown); followers list (names only).
- Upload pipeline: signed direct upload, server-side magic-byte check, sharp re-encode to WebP sizes
  with EXIF/GPS removed; local-disk driver for dev/preview; nightly clean-up of unused uploads.
- Demo data now has generated covers/avatars and 40 demo shoppers following channels.
- Tests: 118 unit, 89 integration, 74 E2E (desktop + mobile; axe on channel pages).

## Known limitations (Phase 5)

- Channel deal counts on directory cards use a counter that Phase 6 keeps in sync on publish/expire.
- The "Create deal" flow and deal management arrive in Phase 6; the dashboard shows read-only counts.
- Business verification requests (documents, review) are Phase 8; the badge is admin-set until then.
- Analytics charts over time are Phase 7; the overview shows 7-day totals.

## Phase 4 — delivered

- **Location-first discovery**: viewer location from picked city → profile ZIP → edge IP geo;
  header location picker (search city/ZIP, use device location, everywhere, automatic).
  `PostalCode` table (GeoNames) + importer, dev fixture of 28 US ZIPs; channel/profile addresses
  geocoded on save.
- Home: "Near <city>" rail (closest first, radius widens 25→50→100 mi), trending, biggest discounts,
  just added, recently viewed, categories. Clear prompts when location is unknown or nothing is local.
- `/deals`, `/trending`, `/search` (noindex) and category pages share one listing: near/everywhere,
  local/online, filter sheet (category, type, distance, price, discount, posted), sort, crawlable pagination.
- Full-text + typo-tolerant search (tsvector + pg_trgm word similarity + seller name/handle).
- Deal page: canonical `slug-shortId` URL (redirects), price/discount/offer, expiry in the viewer's
  time zone, coupon copy, CTA per redemption method (outbound `/go`, contact reveal, directions),
  affiliate labelling + disclosure page, save/share, seller card, safety note, similar + more-from-seller,
  schema.org JSON-LD, noindex when expired.
- Save/unsave (optimistic, sign-in prompt for visitors), `/dashboard/saved`, `/dashboard/history`
  with clear.
- Analytics capture: server-side views (deduped daily), outbound/affiliate/directions/contact clicks,
  batched impressions/shares/coupon copies; bot filtering, HMAC visitor ids, no raw IPs.
  Trending score cron (`vercel.json`), notification pruning cron.
- Private seller addresses never leave the server; coordinates blurred to ~1 km.
- Dev/preview demo data (20 channels, 46 deals) via `pnpm db:seed:demo`.
- Sitemap now includes live deals; `/trending` and `/deals` in nav; `features.discovery` on.
- Tests: 118 unit, 75 integration, 59 E2E (desktop + mobile; axe on discovery pages).

## Known limitations (Phase 4)

- Deal photos come with Phase 6 (uploads); cards use a branded category tile until then.
- Wrong-slug redirects and unknown deals are streamed (status 200 + client redirect / noindex
  not-found), the same framework trade-off as ADR 0003; canonical tags keep SEO correct.
- GeoNames download is blocked in the build sandbox: run `pnpm geo:import US` once in prod.
- Edge IP location only exists on Vercel; locally "automatic" means "unknown".
- Search history and "For you" personalization are Phase 9.

## Phase 3 — delivered

- Rebrand to **Outlert** (name, emails, cookie prefix `outlert.`, buckets, databases).
- Auth pages: login (remember me, last-used method, unverified handling), two-step verification
  (TOTP / backup code / trust device), sign-up (strength meter, terms consent), check-inbox with
  resend cooldown, email-confirmed landing, forgot/reset password, OAuth error page.
- Google sign-in with safe account linking; Cloudflare Turnstile (env-gated); breached-password check.
- Enumeration-safe sign-up with "you already have an account" email.
- Header account menu; feature flag `auth` on.
- Dashboard: overview (stats, recent notifications, channel CTA), full notifications inbox (filter,
  mark read, pagination), settings (profile/location/time zone, interests, notification preferences
  with instant save), security (change/add password, 2FA with QR + backup codes, sessions with remote
  sign-out, Google connect/disconnect, data export, account deletion).
- Security notifications: new device, password changed/reset/added, 2FA on/off, owner granted.
- Automatic first-owner bootstrap for `OWNER_EMAIL` (sohailahmedsw@gmail.com).
- Upgrade to channel: explainer + form with live handle availability, one channel per user.
- Terms, Privacy (drafts for legal review) and Contact pages; footer links.
- Migration 3 (two-factor), verified with `scripts/verify-migrations.sh`.
- Tests: 106 unit, 58 integration, 39 E2E (+ axe on auth pages in light/dark, desktop/mobile).

## Phase 2 — delivered

- Next.js 16.4 (App Router, Cache Components, Partial Prefetching), TypeScript strict
  (`noUncheckedIndexedAccess`), Tailwind 4, shadcn-style UI kit on `radix-ui`, Lucide, Rethink Sans.
- Design tokens (light/dark/system), WCAG AA contrast tests, responsive chrome (header, desktop rail,
  mobile menu sheet, bottom tab bar), empty/error/loading states, not-found and global error pages.
- Prisma 7.10 schema (30 models) + two migrations (tables/indexes/FKs; CHECKs, generated FTS
  column, 4 triggers). Neon/pg adapter auto-selection, retry wrapper, visibility filters. Seed:
  69 categories, 12 platform settings, audited owner bootstrap.
- Better Auth 1.7 wired end to end (email/password, verification required, reset, sessions,
  suspended-user block, rate limits on an atomic store).
- Resend mail layer with React Email templates; console fallback in dev.
- **In-app notification system**: service (preferences, locked security types, dedupe, email
  opt-in, pagination, mark read), API, and the header bell (polling, unread badge, mark all read).
- R2 client (presigned uploads with fixed type/length, private reads, health check).
- RBAC rules + guards, audit writer, same-origin check, rate limiter, env validation, health route,
  `proxy.ts` redirect, security headers, robots + sitemap.
- Tests: 92 unit, 37 integration (real Postgres), 18 E2E (desktop + mobile, axe in both themes).
- CI workflow, docker-compose, Vercel config, full docs set, `CLAUDE.md` handoff.

## Known limitations (Phase 3)

- Terms and Privacy are drafts and need legal review before launch.
- Google's official "G" mark must be added manually (docs/SECURITY.md).
- Avatar upload arrives with R2 processing in Phase 6 (Google profile photos are shown already).
- Changing the sign-in email is not self-service yet (support handles it; planned Phase 9).
- The channel exists after upgrade, but its public page and deal tools arrive in Phases 5–6.
- Google sign-in and Turnstile were verified by configuration and unit/integration tests; the live
  Google round trip needs real credentials (do this on staging).

## Known limitations (Phase 2)

- `0001_init` was generated from the DMMF (ADR 0002); run `pnpm db:check-drift` on first setup.
- Unknown category slugs return 200 + `noindex` (ADR 0003).
- Nonce-based CSP, Sentry, nightly `pg_dump` are scheduled for Phase 10.
- Auth UI pages arrive in Phase 3 (`features.auth=false` keeps sign-in links hidden until then).

## Next: Phase 3

Login, signup, verify-email, forgot/reset pages; account settings (profile, time zone, interests);
security page (sessions, password change, account deletion + export); notifications inbox page and
preference toggles; account menu; upgrade-to-channel record creation; welcome + security-alert
notifications; tests for every flow.
