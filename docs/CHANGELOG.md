# Changelog

## [Unreleased]

### Mandatory end dates, place-aware search (2026-12-14)

- **Every deal has an end date.** The editor's "Ends" field is required to publish (drafts may leave it empty) and is
  date-only: deals end at **11:59 PM Eastern Time** on that date (EST/EDT handled). The server snaps any submitted time to
  that moment, renew needs a date, and resume refuses a deal without one. The database now rejects a live, paused or
  in-review deal without an end date. Listings, search and categories hide a deal the moment it ends (no waiting for
  the daily job, which now runs just after 11:59 PM ET).
- **Existing deals without an end date** were given one: 11:59 PM ET, 30 days after the release (or after their
  scheduled start). They are never treated as running forever; sellers can change the date.
- Deal pages show the exact end in Eastern Time ("Ends in 6 days · Dec 20, 2026, 11:59 PM ET").
- **Search** also matches categories, brands and shop names, tolerates typos, and understands places: "pizza in
  Austin", "oil change 78704", "tacos san antonio tx" or "deals in Texas". Deals near the place come first, then the
  surrounding area; results say which place was used, with a "Search everywhere" link. Saved-search alerts use the
  same search. New trigram index on brand names.

### Deal page layout (2026-12-13)

- The seller card (name, handle, followers) is the first thing on the page, above the photo; the review sign-in prompt
  stacks in narrow columns.
- Calmer title (semibold, 20 px), long descriptions fold after 8 lines with "Show more".
- Phones show photo → price and actions → description → seller → reviews (the seller box used to come before the
  description). On desktop the right column is no longer sticky, so its lower part is never hidden on short screens.
- The seller card no longer repeats "on Outlert since" (the trust panel shows it); deals without photos get a short
  tile instead of a large empty box; the review sign-in prompt spans the width.

### Deal page sizing (2026-12-13)

- The deal page uses standard sizes again: content capped at 1200 px, title 24 px, price 28 px, default-height
  buttons, smaller section headings and a 4:3 photo on large screens.

### Improvements, round 1 (2026-12-13)

- Resuming a paused deal or renewing an ended one now checks the minimum discount, like publishing does (both paths
  used to put deals under the minimum back on the site).
- Buyers see "Shops" everywhere (menu, shop directory); admin keeps "Channels".
- Slimmer side menu: the repeated category list is gone (category chips and Categories cover it); a small
  "Own a shop? Post your deals free" link sits under the menu.
- "Ending soon" quick filter on deal lists.
- Sitemaps scale past 50,000 deals: the main sitemap lists pages, categories and shops; live deals are in
  /deals/sitemap/<n>.xml (40,000 each), all listed in robots.txt.

### Wide screens (2026-12-11)

- The site is no longer a fixed 1600 px box in the middle of large monitors: the header, side menu and footer span the
  full width (menu on the left edge, account actions on the right), and page content is centred up to 1760 px.
- Six cards per row from 1792 px. The side menu has a thin scrollbar that only shows on hover.

### Redesign phase 7 — polish (2026-12-09)

- Deal page keeps a single column up to 1280 px (with the side menu, two columns were cramped on laptops); the sticky
  "Get deal" bar now covers that range too.
- Checked: axe (WCAG 2.1 AA) finds no violations on home, deals, deal page, search, channels, a channel, categories, a
  category, trending, contact, sign-in and sign-up, on desktop (light) and phone (dark). No horizontal overflow or
  page errors at 390, 768, 1024 and 1440 px.

### Redesign phase 6 — seller experience (2026-12-09)

- "Your channel" no longer says publishing opens "in the next release" (it's live); it now offers "View channel" and
  "Post a deal" straight away.
- Seller deal list: grey photo tiles like the public cards, row hover.
- One panel style across the whole site (seller, account, admin, legal): border, 16 px corners, no shadow. Hover
  borders are neutral grey instead of teal; `Card` uses the panel corners.

### Redesign phase 5 — buyer journey (2026-12-09)

- Channel page header without the box: grey cover band (short when there's no cover photo), avatar over its edge,
  description as plain text under the name.
- Channel directory: borderless-feeling cards with a grey cover strip and a neutral "Follow" button (`FollowButton
  quiet`), so a page of shops is no longer a wall of green buttons.
- Last gradient panels (account overview, seller setup) replaced with the neutral tile surface.

### Redesign phase 4 — deal discovery (2026-12-09)

- Deal page: photo and details on the left; on desktop the buy panel on the right stays in view while you scroll
  (title, rating, price block, deadline and place, actions, seller, trust notes). On phones it goes photo → buy panel
  → details, with a full-width photo. Photos show whole products on the grey tile. Terms and address sit side by side.
  "Show contact details" is an outline button when "Get directions" is the main action.
- Grids: five cards per row on wide screens (four on laptops), more space between rows, gentle photo zoom on hover.
- Deals page gets a one-line description; page spacing is wider on desktop (main and footer padding match).

### Redesign phase 3 — homepage (2026-12-08)

- Search-led hero (tablet and up): headline, one big search field, and live counts of deals and shops read from the
  database. Phones go straight to the category chips and deals.
- Category chips (with icons) replace the category grid at the bottom of the page.
- Slimmer "See deals near you" prompt.
- Rails no longer repeat each other: each rail skips deals already shown above it. New "Ending soon" rail (deals ending
  within a week). "Ending soon" and "Just added" only appear when they have at least 4 deals of their own.
- New shops rail: "Shops near you" (nearest shops with live deals) or "Popular shops".
- "How Outlert works" (three steps, including "we never take payments") next to a free "Post your deals" invitation
  for shops.
- Rails get previous/next arrows on desktop (`RailScroller`), so you don't need a trackpad.
- Full footer: Discover, Sell, and Help & legal columns, plus the "connector, not a shop" note.

### Redesign phase 2 — design system (2026-12-08)

- New identity: teal brand (`#0f766e` / dark `#2dd4bf`), red stays for deals; new mark (an "O" with a red alert dot)
  in `LogoMark`, app icons regenerated from it (`scripts/brand/icons.mjs`).
- Type: Inter for text (self-hosted), Rethink Sans for headings; named scale (`text-display`, `text-title`,
  `text-heading`, `text-subheading`, `text-price`). Page titles and section headings moved onto it.
- One corner scale (controls `rounded-lg`, panels `rounded-xl`, pills `rounded-full`); buttons semibold with press
  feedback and a new neutral `secondary` variant; form fields match buttons.
- One discount label everywhere (`DiscountBadge`, "38% off") on cards, the deal page, share images and the seller's
  deal list.
- Sign-in/up brand panel: solid deep teal, no gradient blobs.
- Fixed "1 deals" / "1 followers" on channel cards. Contrast tests cover links, deal text and grey-on-grey.
- Reference: `docs/DESIGN_SYSTEM.md`.

### Deal cards, retail style (2026-12-06)

- Cards follow the familiar store layout: no box, square photo tile with nothing on top, red "27% off" pill with the
  deadline beside it, big price with a small currency prefix and "List:" struck price, two-line title, star rating
  with review count (new `DealCard.rating`), place for local deals, and a blue "Shop _channel_ deals" link.
- Discount colour (`--deal`) is now red (light `#cc0c39`, dark `#ff5c77`).
- Save moved off the cards (it stays on the deal page); the Saved page shows a "Saved" toggle under each card.
- More space between grid rows.

### Security (2026-12-06)

- `cross-spawn` pinned to `^7.1.2` (pnpm override): new high/critical Windows command-injection advisories reached
  it through Prisma's dev tooling (`prisma > @prisma/dev > foreground-child`) and failed the CI dependency audit.
- Schema drift check: `Deal.searchVector` now declares its generated expression with `@default(dbgenerated(...))`
  (text exactly as Postgres reports it), so `pnpm db:check-drift` matches the hand-written migration. No database
  change.
- Shell scripts (`scripts/verify-migrations.sh`, `scripts/ops/*.sh`) are executable in git (CI failed with exit 126);
  `.gitattributes` keeps `*.sh` on LF line endings when checked out on Windows.
- CI seeds the city fixture (`geo:import-cities --fixture`) so City pickers work in e2e; job timeout 25 → 40 min.
  Playwright ignores the manual dot-file specs unless `E2E_INCLUDE_DOTFILES=1`.

### Look and feel (2026-12-05)

- **No broken images**: `FallbackImage` swaps a failed picture for initials (avatars), the gradient (covers) or the
  no-photo tile (deals).
- **Deal page**: price and the main action come first; the seller box moved below the action panel. Phones and
  tablets get a sticky bar (price + Get deal / Directions / Contact seller) while the action panel is off-screen.
  Save, Share and Collect share one row.
- **Phones**: shorter header (location chip shows the city only, smaller search), Deals filters on one scrolling
  row (sort moved into the Filters sheet), no home banner (deals start at the top).
- **Home**: "No local deals near X" is a one-line note instead of a large card.
- **Cards**: one size everywhere (2 / 3 / 4 / 5 per row by screen, rails and grids alike); time left sits on the
  photo; location only for local deals.
- **Colour**: neutral white/grey surfaces (near-black in dark mode) with blue only for actions, links, focus and the
  selected item — the way YouTube uses its red. Discounts are green (`--deal`); red stays for errors and deals ending
  within 48 hours. No-photo tiles are neutral grey.
- Channel cover is shorter on wide screens; the like button says "Like" instead of "0"; the deal editor's title hint
  says not to repeat the price.

### Robustness round (2026-12-05)

- **Moderator alerts**: owners and admins with `DEALS_MODERATE` get a `MODERATION_QUEUE` notification (in-app +
  email, at most one a day) when a deal enters review, and a daily reminder (`/api/cron/review-reminders`, 06:00 UTC)
  while any deal has waited over 12 hours. The setting shows only for moderators in Settings → Notifications.
- **Sellers see why a deal is pending**: the Deals page explains the review rule — "Your first 3 deals are checked by
  our team · 1 of 3 approved so far", restricted channels, or "Some deals get a quick check".
- **Take a photo**: on phones and tablets the deal photos field has a "Take a photo" button that opens the camera.
- **Lookup caching**: `/api/geo/cities` and `/api/geo/places` cache empty results for 5 minutes instead of a day
  (an empty answer from before a city import stayed cached until a manual CDN purge).
- `pnpm geo:backfill-cities [--apply]` links older addresses to their GeoNames city (canonical names, e.g.
  "karachi" → "Karachi").
- Removed the temporary `e2e/.overflow-check.spec.ts`; `e2e/.prod-check.spec.ts` is kept as the live-site smoke check.

### Client fixes — testing_V1 round

- **Uploads (issues 6, 10)**: without R2 on Vercel/production, `/api/uploads/sign` answers 503 "Image uploads are
  temporarily unavailable." (the local-disk fallback can't work there). The uploader shows the real reason (size,
  type, CORS block, offline, server fault); sign/complete failures are reported with their step. Large or HEIC
  phone photos are resized and re-encoded in the browser first.
- **Cities (issues 4, 7, 12)**: new `City` table from GeoNames (every country), `pnpm geo:import-cities`, `GET
  /api/geo/cities`. Channel setup/settings and deal addresses pick Country → City (region filled in); postal codes
  only where countries use them. `Address.cityId`, `User.cityId`. Replaces `geo:import --places`.
- **Pin your location (issue 7)**: Channel settings → Location has a map (Leaflet + OpenStreetMap tiles by default,
  `NEXT_PUBLIC_MAP_TILE_URL`): drag the pin, arrow keys, "Use my current location", "Reset to city centre".
  Coordinates: pin → city centre → postal code. The setup checklist links straight to it.
- **Place labels**: "Abu Dhabi, UAE", "Karachi, Pakistan", "Austin, TX" everywhere (no more "Abu Dhabi, AZ").
- **Searchable dropdowns (issue 3)**: one accessible `Combobox` for long lists (country, city, category, time
  zone, currency, audit area filter); short lists stay native selects.
- **Time zone (issue 2)**: "(GMT+04:00) Dubai", grouped by offset, searchable by city, country or abbreviation,
  suggested from the country or home city, "Detected from your browser". Profile gets an optional home city.
- **Date pickers (issue 11)**: Starts/Ends open from anywhere in the field: calendar + 15-minute time in the seller's
  time zone, Clear, quick picks for Ends, impossible days disabled.
- **Minimum discount (issue 9)**: `deals.minDiscountPercent` (default 10%, owner setting in /admin/settings).
  Price-drop and percent-off deals below it can be saved as drafts but not published; the editor shows the
  buyer-facing percentage and the deal price needed. Percent-off deals now take the percentage itself.
- **Channel description (issue 8)**: two lines in the header with "…more" to the About tab; line breaks kept,
  links and emails clickable (nofollow ugc); live preview in Channel settings.
- **Seller rules link (issue 5)**: opens one tab and never toggles the checkbox (links moved out of labels, plain
  anchors); Terms has a `#seller-rules` section.
- **Welcome notification (issue 1)**: links to /channels. Report updates link to the reported item (or nowhere
  when it was removed) instead of the inbox.
- Currency defaults to the channel country's (AED, PKR, SAR, INR, GBP, EUR, else USD); more currencies.

### Added

- **Deal reviews**: signed-in, verified members rate a deal 1–5 stars with optional text (one review each, editable,
  deletable). Reviews show immediately; the deal page shows the average, a breakdown and the list. The channel owner
  can post one public reply per review and can't review their own deal. Members can flag a review; moderators
  (`DEALS_MODERATE`) remove it or clear its flags at `/admin/reviews` (audited). New `NEW_REVIEW` notification.
  Models `DealReview`, `ReviewFlag`; `Deal.reviewCount` / `ratingSum` (visible reviews only).
- **Channel likes**: a public thumbs-up with a count on the channel page, separate from Follow (no notifications).
  Model `ChannelLike`; `Channel.likeCount`.

### Changed

- Desktop side rail can be collapsed to a compact icon rail with a header menu button (choice remembered per browser).
  The phone/tablet slide-in menu now lists the primary links as well as categories.
- Removed the "Online" / "Online deal" / "Online store" labels from deal cards, the deal page, channel cards and the
  deal share image. Local deals still show their city; the "Online" filter chip is unchanged.
- Only one sidebar per page: account, business and admin areas show their own section menu and hide the global
  rail and its toggle (`hasSectionSidebar` in `src/config/nav.ts`).
- Location picker has a country dropdown (United States, Pakistan, Saudi Arabia; `src/config/countries.ts`).
  US searches cities and ZIP codes; Pakistan and Saudi Arabia search cities.
- `geo:import` writes in bulk (`INSERT … ON CONFLICT`); the old per-row upserts timed out on Neon, which left the
  place table empty. New `--places CC` mode imports GeoNames populated places (≥ 1,000 people or admin seats) for
  countries without usable postal data.
- Header CTA "Join free" replaced by "Add deal" (`/business/deals/new`). Signed-out visitors go to
  `/login?next=/business/deals/new`; members without a channel are sent to `/business/upgrade` by the page guard.
- Header hides while scrolling down and reappears on scroll up (stays visible near the top and while focused);
  the side rail moves up into the freed space.
- Deal page: the seller card now sits directly under the breadcrumb.
- The theme now defaults to light instead of following the device setting. Visitors can still switch to dark or system.
- `vercel.json` crons run daily so the project deploys on the Vercel Hobby plan.

## [1.0.0-rc.1] — 2026-11-22 — Phase 10: Production readiness

### Added

- Content-Security-Policy and `/api/csp-report`; `src/instrumentation.ts` error reporting; structured logs; `ERROR_WEBHOOK_URL`.
- `scripts/ops/backup.sh`, `scripts/ops/restore-drill.sh`; `docs/OPERATIONS.md`; `docs/LAUNCH_CHECKLIST.md`.
- Web app manifest and icons; quality E2E sweep (axe, overflow, page errors, headers); Dependabot; CI audit step.
- Index `AnalyticsEvent(userId, createdAt)`.

### Changed

- Report queue queries use tagged SQL; `effect` pinned ≥ 3.22.1; robots excludes personal pages; removed unused boilerplate assets.

## [0.9.0] — 2026-11-22 — Phase 9: Advanced features

### Added

- For you feed with explanations; inferred interests cron.
- Collections (private / shared by link); saved searches with alerts (`SavedSearch` model, `search-alerts` cron).
- Business verification requests with private documents and encrypted registration numbers; staff review queue.
- Trust panel; generated Open Graph images for deals and channels; category management.
- `DATA_ENCRYPTION_KEY` env var (required in production); crons `infer-interests`, `prune-verification-docs`.

## [0.8.0] — 2026-11-22 — Phase 8: Admin & owner system

### Added

- Report button and dialog on deals and channels; `REPORT_UPDATE` notifications.
- Admin panel: reports, appeals, deals, channels, members, team, settings, audit log; admin home with work counts.
- Enforcement: remove/restore deal, warn, suspend/close/reinstate account, suspend/reinstate channel, trust level, verification.
- Account standing page with appeals; `expire-suspensions` cron; `ModerationAction.metadata`.
- Demo owner login and trust & safety demo data.

## [0.7.0] — 2026-11-21 — Phase 7: Analytics

### Added

- `PlatformDailyStat` rollup and `CHANNEL_VIEW` events; hourly `rollup-stats` and daily `prune-events` crons.
- Business analytics page with ranges, previous-period comparison, trend charts, top deals, breakdowns, CSV.
- Platform analytics page for staff with growth, engagement, categories, channels, geography, devices, CSV.
- Admin home and navigation; `pnpm analytics:backfill`.

## [0.6.0] — 2026-11-21 — Phase 6: Deal management

### Added

- Deal editor with photos, live preview, pricing integrity checks; deals list with status tabs and actions.
- Deal lifecycle (draft, review, live, paused, expired, rejected, archived), renew and duplicate.
- Automated risk checks and trust-based publish decision; moderator review queue with approve/reject.
- Crons: `expire-deals`, `deal-reminders`; follower fan-out on first publish.
- Demo moderator/seller logins and pending demo deals; static review-preview builder.

## [0.5.0] — 2026-11-20 — Phase 5: Business channel system

### Added

- Public channel pages (cover, avatar, verified badge, follow, share, Deals / Ended / About tabs,
  featured deals, contact reveal, JSON-LD) and a channel directory sorted by distance.
- Follow / unfollow, "Following" page, "From channels you follow" home rail, new-follower notifications.
- Business area: setup checklist after creating a channel, overview (followers, impressions, views,
  clicks vs the previous week, top deals, deal counts, recent followers), channel settings (images,
  profile, contact & social links, location with public-address switch, handle change), followers list.
- Image upload pipeline (signed direct upload → magic-byte check → WebP variants, metadata stripped),
  local storage driver for dev/preview, upload clean-up cron.
- Migrations `20261120000000_channel_handles`, `20261120000100_channel_handles_constraints`.

### Changed

- Creating a channel now lands on `/business/setup`; the account menu shows "Business dashboard" for owners.
- Deal pages link the seller card to the channel; sitemap includes channels with deals.

## [0.4.0] — 2026-11-19 — Phase 4: Deal discovery

### Added

- Location-based default: location picker, viewer location resolution, `PostalCode` table + GeoNames
  importer (`pnpm geo:import`), geocoding of channel and profile addresses.
- Home feed sections, `/deals`, `/trending`, `/search`, category listings with filters and pagination.
- Deal detail page with JSON-LD, coupon copy, contact reveal, directions, share, save.
- `/dashboard/saved`, `/dashboard/history`, `/affiliate-disclosure`.
- `/go/[shortId]` outbound redirect, `POST /api/events`, `GET /api/geo/places`, `/api/cron/[job]`
  (trending, prune-notifications), `vercel.json` crons.
- Demo data seeder (`pnpm db:seed:demo`). Migration `20261119100000_postal_codes`.

### Security

- Private channel addresses stripped and coordinates blurred; contact details revealed on request
  and rate-limited; outbound redirect uses stored URLs only and re-validates them.

## [0.3.0] — 2026-11-19 — Phase 3: Authentication & user management

### Added

- Outlert brand; login, sign-up, two-step verification, email verification, password reset, OAuth error pages.
- Sign in with Google (safe linking), Cloudflare Turnstile, two-factor authentication (TOTP + backup codes).
- Account dashboard, notifications inbox, settings (profile, interests, notification preferences), security
  (password, 2FA, sessions, connected accounts, export, deletion).
- Security notifications, automatic first-owner bootstrap, upgrade to channel.
- Terms, Privacy, Contact pages. Migration `20261119000000_two_factor`. `scripts/verify-migrations.sh`.
- docs/SECURITY.md.

### Changed

- Protected pages read sessions without the cookie cache (instant revocation).
- Loading skeletons expose `role="status"` (accessibility).

## [0.2.0] — 2026-11-18 — Phase 2: Foundation

### Added

- Project scaffold (Next.js 16.4, React 19.3, TypeScript strict, Tailwind 4, radix-ui, Lucide).
- Prisma 7.10 schema and migrations for all 30 models; DB constraints and triggers; seed data.
- Better Auth 1.7 integration, Resend email, Cloudflare R2 client, Upstash rate limiting.
- In-app notifications service, API and header bell.
- RBAC rules, guards, audit logging, env validation, health endpoint, security headers.
- Public pages: home, categories, category detail; robots.txt; sitemap.xml.
- Unit, integration and E2E test suites; GitHub Actions CI; docs and ADRs 0001–0005.

## [0.1.0] — 2026-11-17 — Phase 1: Architecture

- Architecture document approved.
