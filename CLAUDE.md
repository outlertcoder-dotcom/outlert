# CLAUDE.md — Outlert project guide for Claude Code

This file is loaded automatically by Claude Code. Read it fully before changing anything.
The source of truth for product and architecture decisions is the **Phase 1 Architecture doc**
(summarized in `docs/ARCHITECTURE.md`). Progress lives in `docs/DEVELOPMENT_PROGRESS.md`.

## 1. What this is

Outlert is a **deal discovery and connection platform** (YouTube-style channels + OLX simplicity +
deal engine). We **never** process payments, hold funds, run checkout or manage orders. Buyers leave
the platform to buy. "Conversions" are **outbound clicks**, never sales.

US launch (USD, en-US, US addresses/phones) on an **international-ready** model: never hardcode
USD, US phone formats or US address shapes. Money = `Decimal(14,4)` + ISO currency column.
All timestamps are `timestamptz`, stored UTC, shown in the viewer's IANA time zone.

## 2. Working agreement (from the product owner)

- Build **one phase at a time**. Never start the next phase without explicit approval.
- Before a phase: explain what you'll build. After a phase: summary, files changed, decisions,
  tests run + results, limitations, what to review, what's next.
- No placeholder buttons, no dead links, no TODOs for critical functionality. Navigation only shows
  surfaces that exist (`src/config/features.ts`).
- A feature is done only when UI + server + DB + authorization + validation + error handling + tests
  all work together.
- Update `docs/` (especially `DEVELOPMENT_PROGRESS.md` and `CHANGELOG.md`) in the same change.

## 2b. UI/UX redesign program (owner brief, 2026-12-08)

Work as senior product designer + principal frontend engineer. Goal: a premium, trustworthy, conversion-focused
marketplace with its own identity — **not** a generic AI/template look and not default shadcn styling everywhere.

- **Phases, one at a time, owner approval between each:** 1 UI/UX audit + plan → 2 design system (colour, type scale,
  spacing, radius/shadow, buttons, fields + validation, cards, nav, loading/empty/success/error states) → 3 homepage →
  4 deal discovery (cards, search, filters, sort, deal page) → 5 buyer journey → 6 seller experience (onboarding,
  profile, dashboard, add/edit deals, images, listing status) → 7 final polish (responsive, a11y, motion, consistency).
- **After each phase:** what changed, pages/components affected, issues/limitations, checks run, screenshots.
- **Visual QA is mandatory:** build, open every changed page in a real browser (Playwright), desktop **and** phone, light
  and dark, check console errors, iterate until it looks professional. Never claim visual verification you didn't do.
- **Constraints:** keep the stack and architecture; don't break routes/auth; no schema change without a stated reason;
  don't remove working features; no fake buttons; reuse components; Lucide icons only; accessible; no needless
  dependencies; subtle purposeful motion only. Connector, not a shop: no checkout/payments.
- **Mobile is designed, not shrunk:** own navigation, layouts, cards and forms for phones.

## 3. Stack (pinned on purpose)

| Layer       | Choice                                                                                   | Notes                                                                                                                                                                                 |
| ----------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework   | Next.js **16.4** App Router, React 19.3, TypeScript strict                               | **Cache Components + Partial Prefetching are ON.** Read `node_modules/next/dist/docs/` before using an API you haven't verified — this Next version differs from older training data. |
| DB          | Neon Postgres via **Prisma ORM 7.10**                                                    | **Do not upgrade to Prisma 8**: Better Auth's Prisma adapter needs Prisma Client, which Prisma 8 removes. `prisma`, `@prisma/client`, `@prisma/adapter-*` stay on `^7`.               |
| Auth        | Better Auth **1.7** (email/password, verification, reset)                                | Users/sessions in Postgres via `better-auth/adapters/prisma`.                                                                                                                         |
| Email       | Resend + React Email                                                                     | `src/server/mail`. Without `RESEND_API_KEY` (dev/test) emails print to the server console.                                                                                            |
| Storage     | Cloudflare R2 via AWS SDK v3                                                             | `src/server/storage/r2.ts`. Upload processing lands in Phase 6.                                                                                                                       |
| Rate limits | Upstash Redis (atomic Lua consume)                                                       | In-memory fallback outside production. Shared by Better Auth `customStorage`.                                                                                                         |
| UI          | Tailwind 4, shadcn/ui-style components on `radix-ui`, Lucide, Rethink Sans (self-hosted) | Tokens in `src/app/globals.css`; contrast is unit-tested.                                                                                                                             |
| Tests       | Vitest (unit + integration on real Postgres), Playwright (+ axe)                         |                                                                                                                                                                                       |

## 4. Commands

```bash
pnpm install                 # also runs `prisma generate`
docker compose up -d         # local Postgres 17 (dev, test, shadow DBs)
cp .env.example .env.local   # then fill values (see docs/ENVIRONMENT_VARIABLES.md)
pnpm db:deploy               # apply migrations
pnpm db:seed                 # categories + platform settings (+ owner bootstrap)
pnpm geo:import --fixture    # US ZIP fixture (prod: pnpm geo:import US)
pnpm geo:import-cities --fixture  # city fixture (prod: pnpm geo:import-cities ALL)
pnpm dev                     # http://localhost:3000

pnpm verify                  # lint + typecheck + unit tests
pnpm test:integration        # needs TEST_DATABASE_URL (default: local outlert_test)
pnpm build && pnpm test:e2e  # Playwright against the production build
pnpm db:check-drift          # migrations == schema.prisma (needs SHADOW_DATABASE_URL)
scripts/verify-migrations.sh # same check, engine-free (needs psql)
pnpm db:migrate --name xyz   # create a new migration (dev only)
```

## 5. Architecture rules (enforced)

- **Layers:** `app/` (routes) → `server/modules/*` (services/queries: business rules, authz,
  transactions) → Prisma. Pages/layouts/components **must not** import `@/server/db/*` or the
  Prisma client (ESLint `no-restricted-imports` enforces this).
- **Authorization is server-side only.** `src/proxy.ts` is an optimistic cookie redirect, not
  security. Every protected page/action/route calls a guard from `src/server/auth/guards.ts`
  (`requireUser`, `requireChannelOwner`, `requirePermission`, `requireOwner`). Privileged checks
  re-read role/status/grants from the DB (`loadActor`). RBAC rules are pure functions in
  `src/server/auth/permissions.ts` with unit tests — change the rules there, then the tests.
- **Ownership by query:** business reads/writes filter by `ownerId = viewer` in the `where` clause;
  foreign IDs return NOT_FOUND (don't reveal existence).
- **Errors:** throw `AppError(code)` from `src/lib/errors.ts`. Server Actions return
  `ActionResult`; never leak stack traces or raw DB messages.
- **Audit:** sensitive mutations call `writeAudit(entry, tx)` **inside the same transaction**.
  The table is append-only at the DB level (trigger).
- **Notifications:** call `notify()` from `src/server/modules/notifications/service.ts` _after_
  commit (or pass `tx`; email is skipped inside transactions — call `deliverEmail(id)` after).
  In-app is mandatory for every user-facing event. Use `dedupeKey` for anything a cron may repeat.
- **Rate limits:** `enforceRateLimit(name, id)`; add names to `LIMITS` in `src/server/ratelimit.ts`.
- **Cache Components:** anything reading cookies/headers/session must render inside `<Suspense>`.
  Shared data uses `"use cache"` + `cacheLife` + `cacheTag`; invalidate with `revalidateTag`.
  Error boundaries receive `{ error, retry }` (not `reset`). `generateStaticParams` must return
  ≥1 entry. A `notFound()` after the shell streams returns 200 + `noindex` (framework behavior,
  see ADR 0003).
- **URLs from users:** `validateOutboundUrl()`; redirects only via `safeInternalPath()`.
- **Money:** `src/lib/money.ts` (bigint minor units). Discount % is computed server-side only.

## 6. Database

- Schema: `prisma/schema.prisma` (39 models). Migrations: `prisma/migrations/`.
  - `20261118000000_init` — tables, enums, indexes, FKs (generated from the schema; see note below).
  - `20261118000100_constraints_and_search` — hand-written CHECKs, generated tsvector column,
    triggers (last-owner protection, append-only audit, report dedupe, category depth).
  - `20261119000000_two_factor` — 2FA columns/table.
- `scripts/verify-migrations.sh` proves migrations == schema without Prisma's engine (run it after
  writing any migration by hand).
- Prisma ignores CHECKs/triggers/functions, so they cause no drift. Indexes **must** be declared in
  `schema.prisma` (GIN + `ops: raw("gin_trgm_ops")` are supported) or `migrate dev` will drop them.
- **Pooled vs direct:** runtime uses `DATABASE_URL` (Neon `-pooler` host, PgBouncer transaction
  mode) through `@prisma/adapter-neon`; the CLI uses `DATABASE_URL_UNPOOLED` via `prisma.config.ts`.
  Local/Docker Postgres uses `@prisma/adapter-pg` (auto-detected; override with `DATABASE_DRIVER`).
- **Note on 0001_init:** it was produced by `scripts/generate-init-sql.mjs` (Prisma DMMF → SQL with
  Prisma's exact naming) because the build sandbox could not download Prisma's schema engine. It was
  verified by applying it to Postgres 16 and round-tripping all 30 models through the Prisma client
  (`tests/integration/schema.test.ts`). **First thing on a normal machine:** run
  `pnpm db:check-drift`. If it reports a difference, run `pnpm prisma migrate dev --name align`
  and commit the generated migration. Never edit an applied migration.

## 6b. Auth & account rules (Phase 3)

- Security posture is documented in `docs/SECURITY.md`; keep it in sync with `src/server/auth/auth.ts`.
- Forms: React Hook Form + Zod schemas from `src/lib/validation/*` (shared by client and server).
  Server Actions always re-validate with the same schema via `runAction()` in `src/server/actions.ts`.
- Pages that need a signed-in user call `requireUserPage(path)` inside `<Suspense>`; it redirects
  instead of throwing. Actions/handlers call `requireUser()`.
- Use `useWatch` (not `form.watch`) in components: the React Compiler lint flags `watch`.
- Never put `aria-label` on a plain `<div>`: use `role="status"` for loading regions.
- E2E: tests read emails from `MAIL_DEV_DIR` and run with `DISABLE_RATE_LIMITS=1`; both are rejected
  when `APP_ENV=production`. Wait for hydration (`networkidle`) before typing into RHF forms, and wait
  for a visible confirmation (toast) before reloading after a Server Action (actions are queued).
- Owner: `OWNER_EMAIL` (sohailahmedsw@gmail.com) is auto-promoted when verified, only if no owner exists.

## 6c. Discovery & location rules (Phase 4)

- **Location precedence** (`src/server/modules/geo/viewer-location.ts`): cookie `outlert_loc`
  (picked city or "everywhere") → profile home city, else profile postal code → Vercel IP headers → none.
  Never guess silently beyond that; with no location the home page asks.
- **"Near" scope** = all online deals (`EXTERNAL_LINK`, `AFFILIATE_LINK`) **+** local deals
  (`CONTACT_SELLER`, `IN_STORE`) inside the radius (default 50 mi; home "Near you" rail widens
  25 → 50 → 100 mi). Deal address first, else channel address; un-geocoded addresses match by city.
- **Privacy**: a channel address is public only when `showAddress` is true. Otherwise line1/postal
  code are stripped and coordinates are rounded to 2 decimals before leaving the server (prevents
  distance triangulation). Contact details load via `revealContactAction`, never in HTML.
- **Cities / postal codes**: `City` (GeoNames cities5000, every country) powers all city pickers and the buyer
  location search; `PostalCode` (GeoNames ZIPs) only adds ZIP search for `POSTAL_SEARCH_COUNTRIES` (US). Prod:
  `pnpm geo:import-cities ALL` and `pnpm geo:import US`. Dev/CI: the `--fixture` variants. See section 6k.
- **Demo data**: `pnpm db:seed:demo` (refuses to run in production; `--remove` deletes it). E2E
  depends on it.
- **Analytics**: views are recorded server-side in `after()` (read `headers()` BEFORE `after()`),
  outbound clicks in `/go/[shortId]` (redirects only to the URL stored on the deal — never a
  query param), impressions/shares/coupon copies via `POST /api/events` (same-origin, rate-limited,
  bots dropped, deduped by `dedupeKey`). Visitor ids are HMACs; raw IPs are never stored.
- **Trending** is recomputed by `/api/cron/trending` every 15 min (Vercel Cron, `CRON_SECRET`).
- Listing state lives in the URL (`src/lib/deals/filters.ts`); invalid params fall back to defaults.
- **Search** is Postgres only (`src/server/modules/deals/search.ts`): full-text `searchVector` (title/brand/description) +
  pg_trgm `word_similarity` on title, brand (`itemName`, GIN trigram index), category, parent category and shop name; live deals only.
  A place in the query (`src/lib/search/query-place.ts`: ZIP, "in/near <city>", "<city> <state>", or a city of 50k+ at the end) is
  resolved against `City` / `PostalCode` by `resolveQueryPlace` and replaces the viewer's area for that search (100 mi, ranked by
  distance; "Search everywhere" keeps the ranking). A state alone ranks that state's local deals first. `planSearch` is shared by
  the listing and saved-search alerts. No PostGIS: bounding box + haversine in SQL is enough at our scale.
- Deal pages are cached per deal (`getDealForPage`, tag `deal:<shortId>`): call
  `revalidateTag` on every deal edit (Phase 5/6).

## 6d. Channels, uploads & caching rules (Phase 5)

- **Uploads**: always `POST /api/uploads/sign` → PUT → `/api/uploads/:id/complete` → attach with a
  feature action that calls `claimAsset(ownerId, assetId, purpose)`. Never serve or store client
  bytes directly; `src/server/modules/media/image.ts` defines sizes per purpose. Storage goes through
  `src/server/storage/index.ts` (R2 or local driver) — don't import `r2.ts` from features.
- **Channel edits** call `invalidate()` in `channels/manage.ts` (uses `updateTag` inside Server
  Actions so owners see their change immediately). Cached readers: `getPublicChannel` (tag
  `channel:<handle>`), `getDealForPage` (tag `deal:<shortId>`, plus `deals`).
- **Handles**: renames create `ChannelHandleAlias`; `checkHandle`/`createChannel` treat aliases as taken.
- **Section ids vs field ids**: `<Section id>` and `<Field id>` share the DOM id space; don't reuse a
  field id (e.g. `handle`) as a section id.
- **Hand-written SQL** goes in a migration folder containing `constraints` (see DATABASE_SCHEMA.md).
- Business pages use `requireChannelOwnerPage()` (redirects to `/business/upgrade` without a channel).

## 6e. Deal lifecycle & moderation rules (Phase 6)

- **State machine** lives in `src/lib/deals/lifecycle.ts` (pure). Every status change goes through
  `deals/manage.ts` (`saveDeal`, `changeDealStatus`) or `moderation/service.ts` (approve/reject);
  never update `Deal.status` elsewhere. Each change: audit row + `syncActiveDealCount` + `invalidateDeal`.
- **Validation**: `src/lib/validation/deal.ts` — `draftDealSchema` (lenient) vs `publishDealSchema`
  (complete). The server re-parses raw form input; discount is always computed (`computeDiscount`).
- **Hybrid moderation**: `decidePublish()` in `src/lib/deals/risk.ts` (trust level + risk signals).
  Settings: `moderation.newChannelApprovalsRequired`, `risk.*DiscountPercent`. NEW channels graduate to
  STANDARD automatically after N approvals. Material edits of live deals are re-checked.
- **Jobs**: `/api/cron/expire-deals` (daily 05:05 UTC, just after 11:59 PM ET; listings already hide ended deals by time), `/api/cron/deal-reminders`, `prune-uploads`.
- **End dates are mandatory** (owner rule 2026-12-14): every deal ends at **11:59 PM Eastern** (`America/New_York`) on the date the
  seller picks — `src/lib/deals/expiry.ts` (`dealEndOn`, `dealEndOnDate`, `formatDealEnd`). The schema snaps any submitted instant to
  that time; `publishDealSchema` requires it (drafts may omit it); renew requires it; resume refuses a deal without one. DB check
  `Deal_live_needs_end_date_check`: PUBLISHED / PAUSED / PENDING_REVIEW need `expiresAt`. `publicDealWhere` requires `expiresAt > now`
  (a missing date is never "runs forever"). Migration `20261214000000` gave existing undated deals 11:59 PM ET, 30 days out.
- **Fan-out** to followers happens once, on first publish (`deals/fanout.ts`, batched, idempotent).
- **Review queue**: `/admin/moderation` (permission `DEALS_MODERATE`; 404 for everyone else).
  Moderators are alerted by `moderation/alerts.ts` (`MODERATION_QUEUE`, audience `staff`): `alertDealSubmitted` runs
  in `after()` whenever a deal newly enters PENDING_REVIEW (deduped per day), `review-reminders` cron daily for deals
  waiting > 12 h. Sellers see why deals wait via `reviewNote()` (`src/lib/deals/review-note.ts`, mirrors
  `decidePublish` — change both together; a unit test checks they agree).
- **Demo logins** (local/preview only, created by `pnpm db:seed:demo`): `moderator@demo.outlert.test`
  and `austin.bikeworks@demo.outlert.test`, password `Outlert-demo-mod-2026`.
- **Review preview**: `node scripts/preview/build-preview.mjs --out <new folder> --phase N` crawls the
  running app into a static, linked snapshot (published as an artifact each phase).

## 6f. Analytics rules (Phase 7)

- **Pipeline**: raw `AnalyticsEvent` (deduped by `dedupeKey`, bots dropped, visitor = HMAC, no raw IPs)
  → hourly `/api/cron/rollup-stats` (`rollupRecent()` = yesterday + today, idempotent upserts) into
  `DealDailyStat`, `ChannelDailyStat`, `PlatformDailyStat` → reports read rollups only.
- Raw events are kept `analytics.rawRetentionDays` (90) and pruned daily (`/api/cron/prune-events`);
  source/device/geo breakdowns are therefore limited to that window (pages say so).
- **Reports**: `src/server/modules/analytics/reports.ts` — `channelReport` (always scoped by the owner's
  channel id from the session, never from the URL) and `platformReport`. Ranges: `src/lib/analytics/range.ts`
  (presets 7/28/90/365 days, custom ≤ 400 days, UTC days, previous period of equal length).
- **Pages**: `/business/analytics` (channel owner), `/admin/analytics` (`ANALYTICS_VIEW`).
  **CSV**: `/business/analytics/export`, `/admin/analytics/export` (`ANALYTICS_EXPORT`, audited),
  rate-limited `analytics.export`, cells formula-neutralised (`csvCell`).
- **Charts**: `TrendChart` (Recharts) — current period in brand colour, previous period dashed neutral,
  legend + "Show table" on every chart. Never present clicks as sales.
- After seeding demo data locally: `pnpm analytics:backfill --days 31`.
- **Admin shell**: `/admin` layout + nav (`src/config/admin-nav.ts`, items filtered by permission).
  Every admin page still checks its own permission (`requirePermissionPage` / `requireStaffPage`).

## 6g. Trust & safety / admin rules (Phase 8)

- **Enforcement** lives in `src/server/modules/trust/` — `enforcement.ts` (remove/restore deal, warn,
  suspend/reinstate user & channel, trust level, verification), `reports.ts`, `appeals.ts`. Every action:
  permission + hierarchy check (`canActOnUser`), conditional write, `ModerationAction` (member-visible,
  appealable, `metadata` holds prior state for reversal), audit row, notification, cache invalidation.
- **Reports**: one target per row (DB check) — deal reports have `dealId` only, the channel comes via the
  deal. One open report per member per target. Auto-hide only for NEW/RESTRICTED channels at
  `moderation.autoHideReportThreshold` distinct reporters. Reporters get a `REPORT_UPDATE` notification.
- **Appeals**: once per action, within `appeals.windowDays`; decided by someone other than the original
  actor (`canDecideAppeal`). Overturn reverses removals, channel suspensions, restrictions, verification.
  Members see everything on `/dashboard/standing`. Suspended accounts can't sign in (email tells them how to appeal).
- **Suspensions**: sessions deleted immediately; optional channel suspension restored on reinstatement;
  timed suspensions end at `suspendedUntil` (actor load treats them as active; hourly `expire-suspensions` tidies).
- **Admin panel** `/admin/*`: nav from `src/config/admin-nav.ts`; pages guard themselves with
  `requirePermissionPage` / `requireOwnerPage` (404 otherwise). Team and Settings are owner-only;
  settings are an allow-list with bounds in `src/lib/settings-registry.ts`.
- Don't import non-component values from `"use client"` files into server components (they become
  client references). Shared vocabularies live in `src/lib/moderation/policy.ts`.
- Demo (local/preview only): `owner@demo.outlert.test` (OWNER), `moderator@demo.outlert.test` (Trust &
  Safety Lead + analytics), password `Outlert-demo-mod-2026`. The demo owner is kept if it's the only owner.

## 6h. Personalisation, collections, verification (Phase 9)

- **For you**: ranking is pure in `src/lib/discovery/score.ts` (weights from `ranking.weights`, per-channel cap
  `ranking.maxPerChannelPerPage`, exploration `ranking.explorationShare`, deterministic daily seed); data in
  `src/server/modules/discovery/recommend.ts`. Every pick carries a one-line reason (`DealCard.why`).
  Inferred interests are refreshed daily (`/api/cron/infer-interests`); explicit choices are never overwritten.
- **Saved searches** (`SavedSearch`): normalised query string is the dedupe key; hourly `search-alerts` cron sends
  at most one `INTEREST_MATCH` notification per search per day. Location snapshot taken when saved.
- **Collections** (`DealCollection`): private by default; shared = anyone with the link (noindex). Removed or
  hidden deals disappear from shared views.
- **Verification**: `src/server/modules/trust/verification.ts`. Documents go to the private bucket
  (`verification/<assetId>.<ext>`, PDFs signature-checked, photos re-encoded); registration numbers are
  AES-256-GCM encrypted (`src/server/crypto.ts`, `DATA_ENCRYPTION_KEY`). Reviewers view docs via
  `/admin/verifications/{id}/doc/{i}` (no-store, sandboxed CSP, audited). Docs deleted 90 days after decision.
- **Trust panel** (`trustSignals`, cached 10 min) shows only positive facts — never a moderation record.
- **Share images**: `opengraph-image.tsx` for deals and channels (`src/server/og/card.tsx`; WebP → JPEG via sharp).
- **Categories admin** (`CATEGORIES_MANAGE`): rename, icon, reorder, hide (never delete; slugs fixed).
- Local workflow: reseed **before** `pnpm build` — the build prerenders cached data, so reseeding after a build
  shows stale lists until caches expire.

## 6i. Production rules (Phase 10)

- **Security headers** live in `next.config.ts` (CSP + friends). If you add a third-party script, image host or
  API, add its origin to the matching CSP directive and watch `/api/csp-report` logs after deploy.
- **Errors**: `src/instrumentation.ts` → `src/server/observability.ts` (`reportError`, `logEvent`). Log JSON, never PII.
  Optional `ERROR_WEBHOOK_URL` posts short alerts.
- **Ops**: `docs/OPERATIONS.md` (monitoring, crons, incidents, secret rotation, backups),
  `docs/LAUNCH_CHECKLIST.md` (go-live), `scripts/ops/backup.sh` and `scripts/ops/restore-drill.sh`.
- **Quality gate**: `e2e/quality.spec.ts` runs axe, no-horizontal-overflow and no-page-error checks on key pages
  on desktop and phone, plus a security-header check. Keep it green.
- **Installable**: `src/app/manifest.ts` + icons in `public/` and `src/app/apple-icon.png`.

## 6j. Likes & reviews

- **Channel likes** (`ChannelLike`, `Channel.likeCount`): `setLike` in `channels/public.ts`, mirrors `setFollow`
  (idempotent, counter changes only when a row changes). Owners can't like their own channel. No notification.
- **Deal reviews** (`DealReview`, `ReviewFlag`): all rules in `src/server/modules/reviews/service.ts`. One review per
  member per deal; the deal's channel owner can't review but can reply once. `Deal.reviewCount`/`ratingSum` are
  recomputed from visible reviews inside the same transaction (`syncTotals`) — never update them elsewhere.
  Moderator removal sets `hiddenAt` (audited `review.remove`); "Keep" clears flags (`review.keep`). Reviews render
  per viewer inside `<Suspense>` on the deal page (not part of the cached deal).

## 6k. Location, pickers & pricing (client round testing_V1)

- **Places**: one label helper, `formatPlace()` in `src/lib/geo.ts`: US → "Austin, TX" (state code), elsewhere →
  "Abu Dhabi, UAE" / "Karachi, Pakistan" (country, never a region code). Use it for every place shown to people.
  Country names: `countryName(cc, { short })`; `usesPostalCode(cc)` hides postal fields (AE…); `regionLabel(cc)`.
- **Addresses** are built by `addressFromInput()` (`src/server/modules/geo/address.ts`): a chosen `cityId` gives
  the canonical name/region/centre; typed cities only where a country has no city list. Coordinates: map pin →
  city centre → postal code → none (`resolveCoordinates`); pins must be ≤ ~100 km from the city. Deal addresses
  must be in the channel's country (server-checked).
- **Pickers**: lists over ~10 items use `Combobox` (`src/components/ui/combobox.tsx`; `FormCombobox` for GET forms;
  `CountryCombobox`, `CityCombobox` in `src/components/location/`). Short fixed lists stay native `<Select>`.
  Dates use `DateTimePicker` (`src/components/ui/date-time-picker.tsx`, ISO values edited in the seller's zone via
  `zonedTimeToUtc`). Both use `PickerPanel` (popover on desktop, bottom sheet on phones). In e2e use `pickOption()`.
- **Time zones**: `timeZoneOptions()` / `soleZoneForCountry()` in `src/lib/timezones.ts` (labels "(GMT+04:00) Dubai").
- **Map pin**: `LocationPinMap` (Leaflet, client-only). Tiles from `NEXT_PUBLIC_MAP_TILE_URL` (host added to CSP
  `img-src` in `next.config.ts`).
- **Minimum discount**: setting `deals.minDiscountPercent` (default 10, 0–90, owner-editable). Applies to PRICE_DROP
  and PERCENT_OFF when publishing (`publishDealSchemaFor(min)` in `saveDeal`), never to drafts, BOGO, FREEBIE, OTHER.
  PERCENT_OFF stores the advertised percentage in `discountPercent` (prices cleared). Currency defaults by country
  (`currencyForCountry`).
- **Uploads**: on Vercel or in production without R2, `/api/uploads/sign` returns 503 ("Image uploads are
  temporarily unavailable."). The browser resizes large/HEIC photos (`prepareImage`) and shows the failing step's
  reason (`src/lib/media/upload-errors.ts`).
- **Images from storage** go through `FallbackImage` (`src/components/ui/fallback-image.tsx`) with a fallback
  (initials, gradient or the no-photo tile), never a bare `next/image`, so a missing file never shows a broken icon.
- **Deal cards**: one grid spec in `deal-grid.tsx` (`GRID` / `RAIL_ITEM`) for every list and rail. Retail layout, no
  box: square photo tile (nothing on it), red `% off` pill + deadline, price with small currency prefix
  (`moneyParts`) and `List:` struck price, 2-line title, rating (`DealCard.rating`), place, blue "Shop X deals" link
  (above the stretched title link). Save sits on the card only on the Saved page (`showSave`). `--deal` is the
  discount colour (red); urgency uses `destructive`. Surfaces, borders and hovers are neutral grey; teal (`primary`,
  `primary-soft`) is only for actions, links, focus and the selected item — never tint surfaces. Design system: `docs/DESIGN_SYSTEM.md`.
- **Home** (`src/app/(site)/page.tsx`, parts in `src/components/home/`): hero → category chips → near-you →
  rails. Rails are deduplicated top-down (`distinct()`); core rails (Trending, Biggest discounts) fall back to their full
  list when too short, optional ones (Ending soon, Just added) hide. Hero counts come from `getLiveCounts()` — never
  invent numbers. Horizontal rails use `RailScroller` (arrows on fine pointers only). e2e relies on the near headings,
  "Biggest discounts", "Trending near …" and the `browse-heading` region.
- **Sitemaps**: `src/app/sitemap.ts` (pages, categories, shops) + `src/app/(site)/deals/sitemap.ts` (`generateSitemaps`,
  40,000 live deals per file, ordered by id); `robots.ts` lists every file. Going live again (resume/renew) re-checks
  the minimum discount (`assertMinDiscount` in `deals/manage.ts`).
- **Deal page**: the main action panel has `id="get-deal"`; `StickyDealBar` (below `xl`) shows while it's off-screen; from `xl` the buy box and seller sit in a 380 px right column (not sticky). The seller card is first, above the photo, on every screen. On phones the order is seller card → photo → buy box → description (`DealDescription`, "Show more" past 8 lines) → seller trust panel → reviews (the two columns are `display: contents` below `xl`).
- **Links**: never put a link inside a checkbox `<label>`; new-tab links are plain `<a target="_blank" rel="noopener
  noreferrer">`. User text with links renders through `LinkifiedText` (no HTML).
- Scripts that load `.env` must do it inside `main()` (tests import their helpers).
- Public lookup APIs set `Cache-Control` with `lookupCacheControl(count)` (`src/lib/cache-control.ts`): a day for
  results, 5 minutes for empty ones. After importing geo data, empty answers clear themselves within minutes.
- Old addresses: `pnpm geo:backfill-cities` (dry run) / `--apply` links them to a City by exact unique name match.

## 7. Phase status

| Phase          | Status                                                                                               |
| -------------- | ---------------------------------------------------------------------------------------------------- |
| 1 Architecture | ✅ approved                                                                                          |
| 2 Foundation   | ✅ built                                                                                             |
| 3 Auth & users | ✅ built (Google sign-in, 2FA, security notifications)                                               |
| 4 Discovery    | ✅ built                                                                                             |
| 5 Channels     | ✅ built                                                                                             |
| 6 Deals mgmt   | ✅ built                                                                                             |
| 7 Analytics    | ✅ built                                                                                             |
| 8 Admin        | ✅ built                                                                                             |
| 9 Advanced     | ✅ built                                                                                             |
| 10 Production  | ✅ built — CSP, observability, backups & restore drill, ops runbook, launch checklist, quality sweep |

The build is feature-complete for v1. Next step is a real deployment (section 8).

## 8. Moving from the cloud build to a real deployment

Follow `docs/DEPLOYMENT_GUIDE.md`. Short version for Claude Code:

1. `pnpm install` (downloads Prisma's schema engine normally), `docker compose up -d`.
2. Fill `.env.local` from `.env.example`; set `SHADOW_DATABASE_URL`, then `pnpm db:deploy &&
pnpm db:check-drift && pnpm db:seed`.
3. `pnpm verify && pnpm test:integration && pnpm build && pnpm test:e2e` — all must pass.
4. Create Neon project (prod + `dev` branch), R2 buckets + token, Resend domain, Upstash DB,
   Vercel project with the Neon integration; set env vars per `docs/ENVIRONMENT_VARIABLES.md`
   (`APP_ENV=production` on Production makes missing integrations a hard error).
5. Push to GitHub → CI green → Vercel deploys; `vercel.json` runs `prisma migrate deploy` before build.
6. Sign up with `OWNER_EMAIL`, verify, run `pnpm db:seed` against prod to grant OWNER.
   Run `pnpm geo:import-cities ALL` and `pnpm geo:import US` against prod once (cities + US ZIPs for "near you").
7. Check `GET /api/health` → `{"status":"ok"}` with `rateLimitStore: "redis"`.
8. Work through `docs/LAUNCH_CHECKLIST.md` line by line (DNS, OAuth redirect URI, Resend DNS, private R2 bucket,
   `DATA_ENCRYPTION_KEY`, uptime monitor, first backup + restore drill, smoke test).
9. Vercel **Pro** plan is needed for the 13 cron jobs in `vercel.json` (Hobby allows only daily crons).

## 9. Things not to do

- Don't add payment/checkout/order code. Don't call outbound clicks "sales".
- Don't bypass guards "just for admins", don't trust client-sent roles/IDs, don't put secrets in
  `NEXT_PUBLIC_*`.
- Don't upgrade Prisma to 8 or Better Auth across a minor without reading its upgrade guide.
- Don't add `runtime` exports (Cache Components requires Node.js runtime).
- Don't link to routes that don't exist; flip a feature flag when the route ships.
