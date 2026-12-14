# Operations runbook

How to run Outlert in production: monitoring, incidents, backups, key rotation and routine jobs.
Pair with `DEPLOYMENT_GUIDE.md` (first deploy) and `LAUNCH_CHECKLIST.md` (go-live).

## 1. Monitoring

| What           | How                                                                                                                                                                             | Alert when                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Uptime         | External monitor (Better Stack, UptimeRobot…) on `GET /api/health` every minute                                                                                                 | non-200 twice in a row                                                            |
| Health detail  | `/api/health` returns `{ status, checks: { database, storage, email, rateLimitStore }, latencyMs }`                                                                             | `database` or `storage` is `error`, or `rateLimitStore` is `memory` in production |
| Server errors  | `src/instrumentation.ts` → `reportError()` logs one-line JSON (`event: "app.error"`) and, if `ERROR_WEBHOOK_URL` is set, posts a short message (rate-limited per error, no PII) | any                                                                               |
| CSP violations | `/api/csp-report` logs `event: "csp.violation"`                                                                                                                                 | sudden spike (possible injection attempt or a new third-party script)             |
| Logs           | Vercel → Integrations → a log drain (Axiom / Datadog / Better Stack). Logs are JSON: filter on `event`                                                                          | —                                                                                 |
| Crons          | Vercel → Cron Jobs shows last run and status                                                                                                                                    | a job failing two runs in a row                                                   |
| Database       | Neon console: CPU, connections, storage; enable Neon alerts                                                                                                                     | CPU > 80% for 10 min, storage > 80%                                               |
| Email          | Resend dashboard: bounces and complaints                                                                                                                                        | bounce rate > 4% or any complaint spike                                           |

Useful log queries: `event:"app.error"` (grouped by `message`), `event:"csp.violation"` (grouped by `directive`),
`level:"error" AND routePath:"/api/cron/*"`.

## 2. Scheduled jobs

All are `GET /api/cron/{job}` with `Authorization: Bearer $CRON_SECRET`, idempotent and safe to re-run by hand:

| Job                       | Schedule     | Purpose                                                      |
| ------------------------- | ------------ | ------------------------------------------------------------ |
| `trending`                | every 15 min | recompute trending scores                                    |
| `expire-deals`            | daily 05:05 UTC (just after 11:59 PM ET) | move ended deals to Expired (listings already hide them on time) |
| `deal-reminders`          | hourly       | "saved deal ends tomorrow" notifications                     |
| `rollup-stats`            | hourly       | analytics daily rollups (yesterday + today)                  |
| `search-alerts`           | hourly       | saved-search alerts                                          |
| `expire-suspensions`      | hourly       | tidy finished timed suspensions                              |
| `prune-uploads`           | hourly       | delete abandoned uploads                                     |
| `review-reminders`        | daily 06:00  | remind moderators while deals wait > 12 h in review          |
| `infer-interests`         | daily        | refresh inferred interests for active members                |
| `prune-notifications`     | daily        | delete old notifications (`notifications.retentionDays`)     |
| `prune-events`            | daily        | delete raw analytics older than `analytics.rawRetentionDays` |
| `prune-verification-docs` | daily        | delete verification documents 90 days after a decision       |

Manual run: `curl -H "Authorization: Bearer $CRON_SECRET" https://www.outlert.com/api/cron/rollup-stats`.
Backfill analytics after an outage: `pnpm analytics:backfill --days 7` (with production env).

## 3. Backups and recovery

- **Primary:** Neon point-in-time restore (keep the history window at 7 days or more on the paid plan). To recover,
  create a branch at the timestamp before the incident, verify it, then point `DATABASE_URL` at it or restore into main.
- **Secondary (weekly):** `scripts/ops/backup.sh` → encrypted, off-platform storage. Keep 8 weekly + 12 monthly copies.
- **Restore drill (monthly):** `scripts/ops/restore-drill.sh` into a scratch database; compare counts with production.
  Record the date and result in the team log. A backup that has never been restored doesn't count.
- **Media:** enable R2 object versioning on the public bucket; the private documents bucket is short-lived by design.
- **Secrets:** `BETTER_AUTH_SECRET`, `DATA_ENCRYPTION_KEY`, `CRON_SECRET`, `ANALYTICS_HMAC_SECRET` live in Vercel and in
  the team password manager. Losing `DATA_ENCRYPTION_KEY` makes stored registration numbers unreadable.

## 4. Incidents

1. **Acknowledge** in the team channel; one person leads.
2. **Assess:** `/api/health`, Vercel deployment status, Neon status, error logs.
3. **Mitigate fast:** roll back in Vercel (Deployments → previous → Promote) — migrations are additive, so the previous
   build runs against the new schema. Rate-limit or block abusive traffic in the Vercel firewall.
4. **Abuse spike** (spam or scam deals): raise review thresholds in `/admin/settings` (e.g. set "Reviewed deals for new
   channels" higher), restrict the offending channels, and remove deals from `/admin/reports`.
5. **Data exposure suspected:** rotate the relevant secrets (below), revoke sessions (`DELETE FROM "Session"` signs
   everyone out), preserve logs, and follow your legal notification duties.
6. **Write up** what happened, impact, root cause and follow-ups within 5 working days.

## 5. Rotating secrets

| Secret                    | Effect of rotating                                                           | Steps                                                                                                 |
| ------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`      | everyone is signed out; pending email links stop working                     | set new value, redeploy                                                                               |
| `CRON_SECRET`             | none if updated in Vercel first                                              | update env, redeploy                                                                                  |
| `ANALYTICS_HMAC_SECRET`   | visitor counts restart (unique visitors aren't comparable across the change) | update, redeploy                                                                                      |
| `DATA_ENCRYPTION_KEY`     | stored registration numbers must be re-encrypted                             | write a one-off script: decrypt with old, encrypt with new, in one transaction; then swap the env var |
| R2 / Resend / Google keys | none if done in order                                                        | create new key, update env, redeploy, revoke old key                                                  |

## 6. Routine admin

- Check `/admin` daily: review queue, reports, appeals and verification requests show counts.
- Review `/admin/team` monthly: remove people who no longer need access; everyone should have two-step on.
- Skim `/admin/audit` weekly for unexpected `admin.*`, `settings.*` or `verification.view_*` entries.

## 7. Database changes

- Migrations are hand-written, additive and applied by `vercel.json` (`pnpm db:deploy`) before each build.
- For large tables, create indexes `CONCURRENTLY` in a separate migration (Prisma runs migrations in a transaction, so
  run that statement manually with `psql`, then mark the migration applied with `prisma migrate resolve --applied`).
- Never edit an applied migration. Run `scripts/verify-migrations.sh` in CI to catch drift.
