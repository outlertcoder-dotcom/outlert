# ADR 0003: Soft 404 + noindex for request-time notFound()

**Status:** accepted (Phase 2). **Date:** 2026-11-18.

With Cache Components, a page's static shell is sent before request-time code runs, which fixes the
status at 200. A later `notFound()` renders the not-found UI and Next.js injects
`<meta name="robots" content="noindex">` (documented framework behavior).

**Decision:** accept soft 404s for unknown dynamic slugs (categories now; deals/channels later).
Search engines don't index them. Known slugs are prerendered via `generateStaticParams`.

**Revisit when:** analytics or compliance needs a hard 404 status. Option: a fast existence check
in `proxy.ts` against a cached slug set, returning a real 404 before rendering.
