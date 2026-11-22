# API documentation

Most mutations are Server Actions (added per phase). Route Handlers exist where HTTP semantics or
external callers need them. All JSON errors: `{ "error": "<CODE>", "message"?: "<safe text>" }`.

## `GET /api/health`

Public. `200 {"status":"ok","checks":{"database":"ok","storage":"ok|not_configured|error","email":"configured|not_configured","rateLimitStore":"redis|memory"},"latencyMs":n}`;
`503` with `status: "degraded"` when the database is unreachable. Never cached.

## `GET /api/notifications`

Auth required (`requireUser`). Rate limit `notifications.read` (120/min/user).
Query: `limit` 1–50 (default 10), `cursor` (notification id), `unread=1`.
`200 {"items":[{id,type,title,body,href,readAt,createdAt}],"nextCursor":string|null,"unread":n}` ·
`401 UNAUTHENTICATED` · `403 EMAIL_NOT_VERIFIED|ACCOUNT_SUSPENDED` · `422 VALIDATION` · `429 RATE_LIMITED`.

## `POST /api/notifications`

Auth + same-origin (`Origin` must equal `BETTER_AUTH_URL`).
Body: `{"action":"read","ids":["…"]}` (1–50 ids; only the caller's own are affected) or
`{"action":"read-all"}`. `200 {"updated":n,"unread":n}` · `403 FORBIDDEN` (cross-site).

## `GET /api/account/export`

Auth required. Rate limit 5/hour. Returns `application/json` as an attachment
(`outlert-data-YYYY-MM-DD.json`): profile, linked providers, sessions, channels, follows, saves,
collections, history, searches, interests, notifications, preferences, reports. No password hashes,
tokens, 2FA secrets or backup codes. Audited (`user.export`).

## Server Actions (Phase 3)

All return `ActionResult` (`{ ok: true, data }` or `{ ok: false, code, message, fieldErrors? }`).

| Action                                                          | Module   | Notes                                                                     |
| --------------------------------------------------------------- | -------- | ------------------------------------------------------------------------- |
| `updateProfileAction`                                           | account  | name, country, postal code (country-aware), time zone                     |
| `setInterestsAction`                                            | account  | ≤ 20 active category ids; replaces explicit interests                     |
| `setNotificationPreferenceAction`                               | account  | `{ type, channel: inApp/email, enabled }`; locked types refuse in-app off |
| `markNotificationsReadAction`, `markAllNotificationsReadAction` | account  | own notifications only                                                    |
| `revokeSessionAction`, `revokeOtherSessionsAction`              | account  | own sessions; never the current one; audited                              |
| `setPasswordAction`                                             | account  | Google-only accounts; fresh session required; audited + alert             |
| `deleteAccountAction`                                           | account  | email confirmation + password or fresh session; audited; clears cookies   |
| `checkHandleAction`                                             | channels | availability (case-insensitive, reserved words)                           |
| `createChannelAction`                                           | channels | one per user (advisory lock), verified email, audited, notifies           |

## `/api/auth/*` (Better Auth 1.7)

Used in Phase 2–3: `POST /sign-up/email`, `POST /sign-in/email`, `POST /sign-out`,
`GET /verify-email?token=`, `POST /send-verification-email`, `POST /request-password-reset`,
`POST /reset-password`, `GET /get-session`, `POST /sign-in/social` (Google), `GET /callback/google`,
`POST /change-password`, `POST /two-factor/enable|disable|verify-totp|verify-backup-code|generate-backup-codes`,
`POST /link-social`, `POST /unlink-account`. OAuth errors redirect to `/auth/error?error=<code>`. Rate limits: sign-in 5/min, sign-up 5/h,
reset request 5/h, verification resend 5/h. Unverified sign-in → `403 EMAIL_NOT_VERIFIED`
(and a fresh verification email). Suspended accounts → `403 FORBIDDEN`.

## Phase 4 — discovery

### `GET /api/geo/places?q=<2–60 chars>&country=US`

Public, rate-limited (`geo.lookup`, per IP). City-prefix or ZIP-prefix search for the location
picker. `200 { places: [{ city, region, regionName, countryCode, postalCode, lat, lng, label }] }`.
Invalid input → `200 { places: [] }`. Cached 1 h (browser) / 24 h (CDN).

### `POST /api/events`

Same-origin only (`403` otherwise), rate-limited (`events.ingest`, 120/min per IP).
Body `{ events: [{ type: "IMPRESSION"|"SHARE"|"COUPON_COPY", dealId, surface?, position? }] }`
(1–50). `204` always for valid payloads (bots and non-public deals are silently ignored; a seller's
own deals aren't counted). `422 VALIDATION` for bad payloads. Views and clicks are **not** accepted
here — they're recorded server-side.

### `GET /go/{shortId}[?to=directions][&s=<surface>]`

Records an `OUTBOUND_CLICK` / `AFFILIATE_CLICK` / `DIRECTIONS_CLICK` and `302`s to the URL stored on
the deal (re-validated) or to Google Maps directions. Unknown/hidden/expired deals redirect to
`/deals` (or the deal page). No URL parameter is ever used as a destination. `X-Robots-Tag: noindex`.

### `GET /api/cron/{job}` — `trending` (every 15 min), `prune-notifications` (daily)

Requires `Authorization: Bearer $CRON_SECRET` (`401` otherwise; disabled when unset). Idempotent.
`200 { job, ok, result?, ms }`.

### Server Actions (Phase 4)

| Action                                                                                           | Module | Rules                                                               |
| ------------------------------------------------------------------------------------------------ | ------ | ------------------------------------------------------------------- |
| `setLocationAction`, `setLocationFromCoordsAction`, `setEverywhereAction`, `resetLocationAction` | geo    | httpOnly cookie, 1 year; device coords rounded; rate-limited per IP |
| `setSavedAction`                                                                                 | deals  | signed in; public deals only; idempotent counter; 60/min            |
| `revealContactAction`                                                                            | deals  | public deals; 60/h per user or IP; logs `CONTACT_CLICK`             |
| `clearHistoryAction`, `removeFromHistoryAction`                                                  | deals  | own history only                                                    |

### Pages

`/` · `/deals` · `/trending` · `/search?q=` (noindex) · `/categories/{slug}` · `/deals/{slug}-{shortId}` ·
`/dashboard/saved` · `/dashboard/history` · `/affiliate-disclosure`. Listing query params:
`q, category, type, how=online|local, minPrice, maxPrice, minDiscount, within=24h|7d|30d,
sort=newest|trending|discount|ending|price_asc|relevance, scope=near|everywhere, radius=10|25|50|100, page`.

## Phase 5 — channels & uploads

### `POST /api/uploads/sign`

Signed-in, same-origin, `upload.sign` 60/h. Body `{ purpose: "CHANNEL_AVATAR"|"CHANNEL_COVER"|"DEAL_IMAGE"|"USER_AVATAR", contentType, contentLength }`.
Channel purposes require owning an active channel. `200 { assetId, upload: { url, method: "PUT", headers }, expiresIn: 300 }`.
Errors: `403 FORBIDDEN` (no channel), `413 PAYLOAD_TOO_LARGE`, `415 UNSUPPORTED_MEDIA`, `429` (limit / 20 unfinished uploads).
The browser then `PUT`s the file to `upload.url` with `upload.headers`.

### `POST /api/uploads/{assetId}/complete`

Owner only, same-origin. Validates and processes the uploaded file. `200 { assetId, width, height, urls: { thumb?, card, full } }`.
Idempotent once READY. `415` not an image, `422 VALIDATION` too small, `404` not yours.

### `PUT /api/uploads/local?…` and `GET /media/{key}` (dev/preview only)

Local-disk stand-ins for R2 (404 when R2 is configured). Signed, expiring, type/size-locked, write-once.

### Server Actions (Phase 5)

| Action                                                                                    | Rules                                                                                                 |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `updateChannelProfileAction`, `updateChannelContactAction`, `updateChannelLocationAction` | channel owner, ACTIVE channel; audited; invalidates channel + deal caches                             |
| `setChannelImageAction({ which, assetId \| null })`                                       | owner's READY asset of matching purpose; old image deleted                                            |
| `changeHandleAction`                                                                      | once per 30 days; old handle → alias (redirects, reserved)                                            |
| `setFollowAction({ channelId, follow })`                                                  | signed in; not your own channel; idempotent; `follow.toggle` 60/min; owner notified once per follower |
| `revealChannelContactAction({ handle })`                                                  | public channels; `deal.contact` limit per IP                                                          |

### Pages

`/channels` (directory: nearest / most followed / newest, category, verified, search) ·
`/channels/{handle}` (`?tab=ended|about`) · `/dashboard/following` · `/business/setup` ·
`/business/dashboard` · `/business/channel-settings` · `/business/followers`.

## Phase 6 — deal management

### Server Actions

| Action                                                          | Rules                                                                                                                                |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `saveDealAction({ dealId?, intent: "draft"\|"publish", data })` | channel owner; draft = lenient, publish = full validation; returns `{ dealId, shortId, slug, status, decision }`; `deal.write` 200/h |
| `changeDealStatusAction({ dealId, action, expiresAt? })`        | actions `withdraw, pause, resume, archive, restore, renew, delete` per lifecycle; renew needs a future end date ≤ 1 year             |
| `duplicateDealAction({ dealId })`                               | copies into a new draft (no photos/dates)                                                                                            |
| `approveDealAction({ dealId, note? })`                          | `DEALS_MODERATE`; not your own deal; publishes, notifies, fans out, may graduate channel                                             |
| `rejectDealAction({ dealId, reason, message?, note? })`         | `DEALS_MODERATE`; reason codes in `REJECTION_REASONS`; seller sees reason + message                                                  |

### Cron

`GET /api/cron/expire-deals` (every 10 min) · `GET /api/cron/deal-reminders` (hourly). Bearer `CRON_SECRET`.

### Pages

`/business/deals` (`?tab=live|review|drafts|paused|expired|rejected|archived&q=`) · `/business/deals/new` ·
`/business/deals/{id}/edit` · `/admin/moderation` (404 without `DEALS_MODERATE`).

## Phase 7 — analytics

### CSV exports

- `GET /business/analytics/export?range=7d|28d|90d|365d|custom&from=YYYY-MM-DD&to=YYYY-MM-DD` — the signed-in
  owner's channel, one row per day. 401 signed out, 404 without a channel.
- `GET /admin/analytics/export?range=…` — platform daily rollups. Requires `ANALYTICS_EXPORT`; audited
  (`analytics.export_platform`). 403 otherwise.
- Both: `text/csv`, `Cache-Control: no-store`, rate limit `analytics.export` (30/hour), formula-neutralised cells.

### Cron

`GET /api/cron/rollup-stats` (hourly, yesterday + today) · `GET /api/cron/prune-events` (daily). Bearer `CRON_SECRET`.

### Pages

`/business/analytics?range=…` · `/admin` · `/admin/analytics?range=…` (404 without `ANALYTICS_VIEW`).

## Phase 8 — trust & safety and admin

All are Server Actions in `src/server/modules/trust/actions.ts`, validated with Zod, rate-limited, audited.

| Action                                                                                           | Who                                      | Notes                                                   |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------- | ------------------------------------------------------- |
| `reportAction({ dealId \| channelId, reason, details? })`                                        | signed-in member                         | `report.create` 10/day; returns `{ duplicate, hidden }` |
| `appealAction({ actionId, message })`                                                            | the affected member                      | once per action, within `appeals.windowDays`            |
| `dismissReportsAction({ reportIds, note? })`                                                     | `REPORTS_REVIEW`                         |                                                         |
| `removeDealAction` / `restoreDealAction`                                                         | `DEALS_REMOVE`                           | removal accepts `reportIds` to close                    |
| `warnUserAction`                                                                                 | `USERS_SUSPEND` or `REPORTS_REVIEW`      | hierarchy enforced                                      |
| `suspendUserAction({ days: 1\|3\|7\|30\|null, ban?, suspendChannels? })` / `reinstateUserAction` | `USERS_SUSPEND`                          | ends sessions                                           |
| `suspendChannelAction` / `reinstateChannelAction`                                                | `CHANNELS_SUSPEND`                       |                                                         |
| `trustLevelAction`                                                                               | `CHANNELS_REVIEW`                        |                                                         |
| `verificationAction`                                                                             | `VERIFICATIONS_DECIDE`                   |                                                         |
| `decideAppealAction({ decision: "uphold"\|"overturn", note })`                                   | `APPEALS_DECIDE`, not the original actor | overturn reverses                                       |
| `addAdminAction`, `setPermissionsAction`, `changeRoleAction`, `updateSettingAction`              | owner                                    | last owner protected by DB trigger                      |

Cron: `GET /api/cron/expire-suspensions` (hourly).

Pages: `/dashboard/standing` · `/admin/reports` · `/admin/appeals` · `/admin/deals` · `/admin/channels[/id]` ·
`/admin/users[/id]` · `/admin/team` · `/admin/settings` · `/admin/audit` (each 404 without its permission).

## Phase 9 — personalisation, collections, verification

Server Actions:

- `src/server/modules/collections/actions.ts`: `collectionsForDealAction`, `createCollectionAction`, `updateCollectionAction`,
  `deleteCollectionAction`, `toggleInCollectionAction` (owner only, `collection.write` 60/min).
- `src/server/modules/discovery/actions.ts`: `saveSearchAction({ params })`, `searchAlertsAction`, `deleteSavedSearchAction`
  (`search.save` 30/h, max 25 per member).
- `src/server/modules/trust/actions.ts`: `submitVerificationAction` (channel owner, business channel, `verification.submit` 5/day),
  `decideVerificationAction`, `revealRegistrationAction` (`VERIFICATIONS_DECIDE`, audited), `createCategoryAction`,
  `updateCategoryAction`, `moveCategoryAction` (`CATEGORIES_MANAGE`).

Routes:

- `POST /api/uploads/sign` now accepts `purpose: "VERIFICATION_DOC"` (PDF/JPG/PNG ≤ 10 MB; channel owners).
- `GET /admin/verifications/{requestId}/doc/{index}` — reviewer-only, `Cache-Control: private, no-store`, sandboxed CSP, audited.
- `GET /deals/{slug}/opengraph-image`, `GET /channels/{handle}/opengraph-image` — 1200×630 PNG share cards.

Cron: `search-alerts` (hourly), `infer-interests` (daily), `prune-verification-docs` (daily).

Pages: `/for-you` · `/dashboard/collections` · `/collections/{id}` · `/dashboard/searches` · `/business/verification` ·
`/admin/verifications` · `/admin/categories`.
