# Architecture

Full rationale: the Phase 1 Architecture document. This file records what is **implemented**.

## System

```
Browser ──RSC/HTML──▶ Next.js 16 (Vercel, Node runtime)
   │                   ├─ app/ (routes, Server Components, Route Handlers)
   │                   ├─ server/modules/* (services: rules, authz, transactions)
   │                   └─ Prisma 7 ──adapter-neon (WebSocket, pooled)──▶ Neon Postgres
   ├─presigned PUT──▶ Cloudflare R2 (incoming) ─▶ processed variants (public bucket + CDN)
   └─images─────────▶ media.<domain>
Next.js ──▶ Resend (email) · Upstash Redis (rate limits) · Vercel Cron (jobs, Phase 6+)
CI (GitHub Actions) ──prisma migrate deploy (direct URL)──▶ Neon
```

## Layers and boundaries

| Layer              | Location                                                        | May import                                                           |
| ------------------ | --------------------------------------------------------------- | -------------------------------------------------------------------- |
| Routes / UI        | `src/app`, `src/components`                                     | services/queries, `lib`, `config` — **not** Prisma (ESLint-enforced) |
| Services / queries | `src/server/modules/*`                                          | `server/db`, `server/auth`, `lib`                                    |
| Infrastructure     | `src/server/{db,auth,mail,storage,ratelimit,audit,http,env}.ts` | external SDKs                                                        |
| Shared pure code   | `src/lib`                                                       | nothing server-only (safe in client bundles)                         |

## Rendering (Cache Components)

- Cache Components + Partial Prefetching are enabled. Pages prerender a static shell; anything
  request-specific streams inside `<Suspense>`.
- Session-dependent UI in the global chrome (notification bell, account menu) is a **Client
  Component** using the Better Auth client, so the header stays static and never blocks on a
  session lookup.
- Shared reads use `"use cache"` with `cacheLife` + `cacheTag` (e.g. `categories`), invalidated
  with `revalidateTag` when admins change data.
- Protected areas use guards inside Suspense boundaries; `proxy.ts` only redirects cookie-less
  visitors to `/login?next=…`.
- `notFound()` after streaming starts yields HTTP 200 + `noindex` (ADR 0003).

## Security (implemented in Phase 2)

- Server-side guards + pure RBAC rules (`src/server/auth/permissions.ts`, unit-tested).
- Better Auth: verified email required to sign in, 10–128 char passwords, breached-password check in
  production, sessions revoked on password reset, suspended/banned accounts refused a session,
  rate-limited auth endpoints (atomic Redis store).
- CSRF: Server Actions (Next origin check), Route Handlers (`assertSameOrigin`), SameSite cookies.
- Headers: nosniff, frame DENY, strict referrer, permissions policy, COOP, HSTS in production,
  no `x-powered-by`. Nonce-based CSP is scheduled for Phase 10.
- DB-level integrity: CHECK constraints, last-owner trigger, append-only audit log.
- Secrets only in server env, validated by Zod; `server-only` import guard on all server modules.

## Design system

Full reference: `docs/DESIGN_SYSTEM.md`. Tokens in `src/app/globals.css` (light + dark; teal brand, red deals),
Inter (text) + Rethink Sans (headings) self-hosted (`src/fonts`), components
in `src/components/ui` (shadcn/ui conventions on `radix-ui`). WCAG AA contrast is unit-tested;
axe runs in E2E for both themes and both viewports.

## Responsive navigation

Desktop: top bar + left rail (primary nav + category list). Tablet/phone: top bar with a slide-in
category menu; phones add a bottom tab bar (safe-area aware). Navigation items are filtered by
`src/config/features.ts` so no link points to an unbuilt page.

## Decisions log

See `docs/adr/`.
