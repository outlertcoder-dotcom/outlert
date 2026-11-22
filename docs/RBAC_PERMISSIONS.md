# RBAC & permissions

Code: `src/server/auth/permissions.ts` (pure rules, unit-tested) and `src/server/auth/guards.ts`
(load actor fresh from the DB and enforce). UI hiding is never authorization.

## Roles

- `USER` (default). Becoming a channel owner is **ownership of a Channel row**, not a role.
- `ADMIN`: holds explicit `AdminGrant` permissions.
- `OWNER`: implicitly holds every permission.

## Permissions (`AdminPermission`)

`REPORTS_REVIEW`, `DEALS_MODERATE`, `DEALS_REMOVE`, `USERS_VIEW`, `USERS_SUSPEND`, `CHANNELS_REVIEW`,
`CHANNELS_SUSPEND`, `VERIFICATIONS_DECIDE`, `APPEALS_DECIDE`, `CATEGORIES_MANAGE`, `ANALYTICS_VIEW`,
`ANALYTICS_EXPORT`, `AUDIT_VIEW`. Presets: Moderator, Trust & Safety Lead, Analyst.

## Invariants (tested)

1. Hierarchy: act only on targets with a strictly lower role; owners may act on owners.
2. Last owner can't be demoted, suspended or deleted (service check + DB trigger).
3. No self-escalation; no acting on yourself through admin tools.
4. Admin/owner checks re-read role, status and grants from the DB on every request.
5. Ownership enforced in queries; foreign IDs → NOT_FOUND.
6. Every admin/owner mutation writes an AuditLog row in the same transaction.
7. Appeals decided by someone other than the original actor.
8. Suspended/banned/deactivated accounts cannot obtain a session.

## Guards

| Guard                      | Requirement                            |
| -------------------------- | -------------------------------------- |
| `getViewer()`              | session or null (cookie cache allowed) |
| `requireUser()`            | session + ACTIVE + email verified      |
| `requireStaff()`           | ADMIN or OWNER                         |
| `requirePermission(p)`     | OWNER, or ADMIN with grant `p`         |
| `requireOwner()`           | OWNER                                  |
| `requireChannelOwner(id?)` | owns an ACTIVE, non-deleted channel    |

The full role × action matrix is in the Phase 1 Architecture doc, section 8.

## Admin panel map (Phase 8)

| Page                             | Needs                                                                                     |
| -------------------------------- | ----------------------------------------------------------------------------------------- |
| `/admin`                         | any staff (shows only allowed sections)                                                   |
| `/admin/moderation`              | `DEALS_MODERATE`                                                                          |
| `/admin/reports`                 | `REPORTS_REVIEW` (remove / suspend buttons also need `DEALS_REMOVE` / `CHANNELS_SUSPEND`) |
| `/admin/appeals`                 | `APPEALS_DECIDE`                                                                          |
| `/admin/deals`                   | `DEALS_REMOVE`                                                                            |
| `/admin/channels`                | `CHANNELS_REVIEW` (suspend: `CHANNELS_SUSPEND`, badge: `VERIFICATIONS_DECIDE`)            |
| `/admin/users`                   | `USERS_VIEW` (suspend: `USERS_SUSPEND`)                                                   |
| `/admin/analytics`               | `ANALYTICS_VIEW` (export: `ANALYTICS_EXPORT`)                                             |
| `/admin/audit`                   | `AUDIT_VIEW`                                                                              |
| `/admin/team`, `/admin/settings` | OWNER                                                                                     |

Page guards: `requirePermissionPage`, `requireStaffPage`, `requireOwnerPage` (404 for everyone else).
Exporting analytics implies viewing (granted together).
