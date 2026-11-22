# Security

How Outlert protects accounts and data. Code references are authoritative; update this file with them.

## Authentication (Better Auth 1.7, `src/server/auth/auth.ts`)

| Control             | Setting                                                                                                                                                                                                                                                                            |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Password policy     | 10–128 chars; strength meter in UI; breached-password check (HIBP k-anonymity) when `APP_ENV=production`                                                                                                                                                                           |
| Password storage    | Better Auth scrypt hashes in `Account.password`; never exported or logged                                                                                                                                                                                                          |
| Email verification  | Required before password sign-in; link expires in 1 h; re-sent on sign-in attempts                                                                                                                                                                                                 |
| Account enumeration | Sign-up returns the same response for new and existing emails (synthetic user); the real owner gets a "you already have an account" email. Forgot-password always shows the same message. Login errors are generic.                                                                |
| Google sign-in      | Only when `GOOGLE_CLIENT_ID/SECRET` are set. Implicit linking to an existing account requires that account's email to be verified locally (`requireLocalEmailVerified`), which blocks pre-registration takeover. Different-email linking disabled. OAuth tokens encrypted at rest. |
| Two-factor          | TOTP (RFC 6238, 6 digits/30 s) + 10 single-use backup codes; enabling/disabling/regenerating requires the password; "trust this device" for 30 days; verify endpoints rate-limited (10 per 5 min, backup codes 5 per 5 min).                                                       |
| Sessions            | 30-day sliding sessions, HttpOnly + SameSite=Lax cookies, `Secure` whenever the app URL is https, prefix `outlert.`. Protected pages bypass the 5-minute cookie cache (`requireUser` → `disableCookieCache`) so revoked sessions stop working on the next request.                 |
| Suspension          | Suspended/banned/deactivated users are refused new sessions (database hook).                                                                                                                                                                                                       |
| Bot protection      | Cloudflare Turnstile on sign-up, sign-in and password reset when configured (required in production).                                                                                                                                                                              |
| Rate limits         | Atomic Redis counters (Upstash) shared by Better Auth and app actions: sign-in 5/min, sign-up 5/h, reset 5/h, verification resend 5/h, change password 10/h, account security actions 20/h, export 5/h, channel creation 5/h, handle checks 40/min.                                |

## Re-authentication for sensitive actions

| Action                                | Requirement                                                                   |
| ------------------------------------- | ----------------------------------------------------------------------------- |
| Change password                       | Current password (optionally signs out other devices)                         |
| Add a password (Google-only accounts) | Sign-in within the last 10 minutes                                            |
| Enable/disable 2FA, new backup codes  | Password                                                                      |
| Delete account                        | Type the account email + password, or (Google-only) sign-in within 10 minutes |
| Sign out other devices                | Live session                                                                  |

## Security notifications (in-app, always on; email by default)

New sign-in from an unrecognized browser/OS · password changed / reset / added · 2FA turned on/off ·
owner role granted. Users can't disable these in-app (`lockedInApp`).

## Owner bootstrap

`OWNER_EMAIL` is promoted to OWNER automatically the moment that address is verified (email link or
Google), **only if the platform has no active owner**. Serialized with an advisory lock, audited
(`owner.bootstrap`), and notified. After the first owner exists, owners are managed only from the
owner console (Phase 8).

## Account deletion and export

Deletion soft-deletes and anonymizes the user (email freed, name/location removed), deletes sessions,
credentials, OAuth links, 2FA secrets and personal lists, deactivates their channel, keeps audit and
moderation history, and emails a confirmation. The last active owner can't delete themselves.
Export (`GET /api/account/export`) returns personal data without hashes, tokens or secrets.

## Request integrity

- Server Actions: Next.js origin check; every action authenticates from the session (never trusts
  client IDs), validates with Zod, and returns safe errors only.
- Route Handlers: `assertSameOrigin` for cookie-authenticated POSTs; `connection()` for per-request handlers.
- Redirect targets (`next`, OAuth callbacks, notification links) pass `safeInternalPath`.

## Test-only switches

`MAIL_DEV_DIR` (capture emails to files) and `DISABLE_RATE_LIMITS=1` exist for automated tests. Env
validation **rejects both when `APP_ENV=production`**.

## Uploads (Phase 5)

- Browsers upload straight to storage with a signed PUT that is locked to the declared type and exact
  size and expires in 5 minutes (R2 presigned URL; the dev/preview local driver uses an HMAC-signed
  URL with the same rules and refuses to run in production).
- Nothing uploaded is ever served as-is. `completeUpload` sniffs magic bytes (JPEG/PNG/WebP/AVIF only;
  SVG/HTML rejected), decodes with sharp under a 40-megapixel cap, auto-rotates, and re-encodes to fixed
  WebP sizes. EXIF/GPS and all other metadata are dropped. Originals are deleted.
- Storage keys are generated server-side; client filenames are discarded; local paths are confined to
  `STORAGE_LOCAL_DIR` (no `..`). Assets belong to their uploader and can only be attached to a feature of
  the same purpose by that user. At most 20 unfinished uploads per user; `upload.sign` 60/h.
- Unused uploads are deleted after 24 h (`/api/cron/prune-uploads`); replaced avatars/covers are deleted.

## Seller privacy (Phases 4–5)

- A channel's street address and postal code are public only if the owner turns on "Show street address
  publicly". Otherwise only the city is shown and coordinates are rounded to ~1 km before leaving the
  server, so distances can't be used to locate someone's home.
- Phone, WhatsApp and email are never in page HTML; they're revealed on request (rate-limited).
- Channel owners see followers' display names and follow dates only — never emails, ids or locations.

## Google branding

Google's guidelines require their official "G" mark on sign-in buttons. Download it from
https://developers.google.com/identity/branding-guidelines, save as `public/brand/google-g.svg`, and
set `NEXT_PUBLIC_GOOGLE_MARK=1`. Until then the button is text-only.

## Scheduled for later phases

Nonce-based CSP and Sentry (Phase 10); mandatory 2FA for admins/owners (Phase 8); hard-erasure job for
deleted accounts after 30 days (Phase 10); email change with dual confirmation (Phase 9).

## Phase 9 additions

- Verification documents: never public; stored under server-generated keys in a private bucket; PDF signature
  check, photos re-encoded (metadata stripped); served only to `VERIFICATIONS_DECIDE` staff with `no-store`,
  `nosniff` and a sandboxed CSP; every view audited; deleted 90 days after a decision.
- Registration numbers: AES-256-GCM field encryption with `DATA_ENCRYPTION_KEY`; masked in lists, full value on
  explicit reveal (audited).
- Shared collections expose only the owner's first name and only publicly visible deals; they're `noindex`.
- Trust panel shows positive facts only; no moderation history is ever public.

## Phase 10 security review (2026-11-22)

Checked against OWASP ASVS L2 themes. Result: no open high or critical findings.

| Area             | Status                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication   | Better Auth sessions (HTTP-only, Secure, SameSite=Lax cookies), email verification, TOTP 2FA, Google OAuth, Turnstile on sign-up/sign-in/reset in production, suspended accounts can't get a session.                                                                                                                                                                                                                         |
| Authorization    | Every page/action/route re-checks role and grants from the DB (`guards.ts`); admin pages 404 for others; hierarchy and last-owner rules enforced in code and by DB trigger; ownership enforced in queries. Covered by integration tests.                                                                                                                                                                                      |
| Input handling   | Zod on every action and route; Prisma parameterised queries everywhere (the last two `$queryRawUnsafe` calls were replaced with tagged `$queryRaw`); JSON-LD escapes `<`; CSV cells formula-neutralised.                                                                                                                                                                                                                      |
| Output / browser | CSP (no plugins, no framing, `base-uri`/`form-action` self, connect-src limited to self + R2 + Turnstile, violations reported), HSTS preload, nosniff, `X-Frame-Options: DENY`, strict referrer, `poweredByHeader` off. Nonce-based script CSP was considered and rejected because it would disable partial prerendering; inline-script risk is mitigated by React escaping and no `dangerouslySetInnerHTML` on user content. |
| Files            | Signed, size/type-locked uploads; magic-byte sniffing; images re-encoded (metadata stripped); server-generated keys; private documents isolated with audited, no-store, sandboxed delivery.                                                                                                                                                                                                                                   |
| Abuse            | Named rate limits (Upstash in production) on auth, reports, appeals, uploads, deals, follows, searches, exports and admin writes; report deduplication; auto-hide limited to untrusted channels.                                                                                                                                                                                                                              |
| Privacy          | No raw IPs stored (HMAC visitor ids, hashed audit IPs); coarse location only; private seller addresses rounded; registration numbers encrypted; data export and account deletion for members.                                                                                                                                                                                                                                 |
| Secrets & config | Production refuses to boot without required secrets; test-only switches rejected in production; no secrets in `NEXT_PUBLIC_*`.                                                                                                                                                                                                                                                                                                |
| Dependencies     | `pnpm audit --prod` clean (transitive `effect` pinned ≥ 3.22.1 via `pnpm.overrides`). Re-run in CI and on Dependabot PRs.                                                                                                                                                                                                                                                                                                     |
| Logging          | Structured JSON logs, `onRequestError` reporting with optional webhook; no request bodies, cookies or PII logged.                                                                                                                                                                                                                                                                                                             |

Residual risks to track: rate limits fall back to in-memory if Upstash is down (health check flags it); moderation
quality depends on staffing; email deliverability depends on DNS setup (see the launch checklist).
