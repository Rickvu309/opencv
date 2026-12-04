# Runbook

How opencv is deployed, rolled back, backed up and restored. The app runs on Railway from the repo's `Dockerfile` with Railway Postgres 17.

## Services

Railway ignores `railway.json`, so these live in each app service's settings.

| Setting             | Value                         |
| ------------------- | ----------------------------- |
| Builder             | Dockerfile, path `Dockerfile` |
| Healthcheck path    | `/health`                     |
| Healthcheck timeout | 60 s                          |
| Restart policy      | On failure, 5 retries         |
| Replicas            | 2                             |

Rate limits (log-in codes, capture, Coach sends) are counted in each replica's memory, so with 2 replicas a person or address can reach up to twice each limit. A restart or deploy resets them.

Variables each app service needs, besides `PORT` (Railway sets it):

| Variable                                                                  | Staging                                            | Production                 |
| ------------------------------------------------------------------------- | -------------------------------------------------- | -------------------------- |
| `DEPLOY_ENV`                                                              | `staging`                                          | `production`               |
| `DATABASE_URL`                                                            | `${{Postgres.DATABASE_URL}}` (private, non-pooled) | same                       |
| `APP_URL`                                                                 | the staging origin                                 | `https://opencv.me`        |
| `AUTH_SECRET`                                                             | 32+ random bytes                                   | different 32+ random bytes |
| `TRUST_PROXY`                                                             | `railway` (see below)                              | same                       |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                | the Google OAuth client                            | its own client             |
| `MAIL_TRANSPORT`                                                          | `log` with `ALLOW_LOG_MAIL=true`, or `resend`      | `resend`                   |
| `RESEND_API_KEY`, `MAIL_FROM`                                             | when `resend`                                      | required                   |
| `ANTHROPIC_API_KEY`                                                       | the key, or `COACH_RUNTIME=fake`                   | required                   |
| `R2_*`                                                                    | four values, or unset for local files              | required                   |
| `SENTRY_DSN`, `POSTHOG_KEY`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` | optional                                           | optional                   |

`TRUST_PROXY` picks the header the per-address limits read. `railway` reads the leftmost `X-Forwarded-For` entry, which Railway's edge sets to the client with or without its CDN in the path. Use `cloudflare` (`CF-Connecting-IP`) only when the Railway origin accepts traffic from Cloudflare alone, for example through a Cloudflare Tunnel with no public Railway domain. Otherwise anyone can send that header straight to the origin and pick their own address, which resets the log-in limits. With Cloudflare in front and the origin still public, keep `railway`.

Never set `VITE_DEV_KIT` or `MOCK_OIDC` on Railway. The image build fails if `VITE_DEV_KIT` reaches it there, and the server refuses to start with `MOCK_OIDC` on staging or production.

## Deploy

- Staging deploys every merge to `main`.
- Production deploys from the `production` branch. Push a `v*` tag on a commit on `main`, and `.github/workflows/release.yml` moves `production` to it. The workflow refuses a tag that is behind `production`; go backwards with a rollback, never a tag.
- Migrations run on boot under a Postgres advisory lock, so two replicas never run them twice.
- After a deploy, open `/health` (it reads `ok`) and log in once.

## Roll back

Target: the previous image serves within 5 minutes.

1. Railway, the app service, **Deployments**.
2. On the last good deployment, open its menu and choose **Rollback**. Railway redeploys that exact image; nothing rebuilds.
3. Watch the new deployment turn **Active**, then open `/health` and log in.
4. The old code now runs on the schema the bad deploy migrated to. That is safe when every migration between the two releases only expands: new tables, new indexes, and new columns that are nullable or have a default. From `0013_login_codes` on, `src/server/db/rollback-safe.test.ts` fails CI on anything else, so a rollback to any release from OC-17 on is safe. Two cases need care:
   - A migration listed in that test's `CONTRACTS` (a drop, a rename, or `NOT NULL` on an existing column) runs only once the oldest release named there is the oldest you would roll back to. To go further back, restore the database to before that migration first (below).
   - Rolling back past `0014_reset_cv_papers` (v1.2.0) is not safe for CVs: the older code reads a CV only in the old form (`header section*`), so every CV written since then fails to open. Restore the database first.
   - Rolling back past `0013_login_codes` to a release before OC-17 is safe too: `login_sends.code_hash` is nullable, so the old code's sends insert, and they never verify on the new code. Make it `NOT NULL` in a contract migration once no release before OC-17 can run.
5. Leave `production` pointing at the bad commit until a fixed tag moves it forward.

## Back up

Railway Postgres keeps volume backups. In the Postgres service, **Backups**, keep the daily schedule on and take a manual backup before any risky change.

A logical backup is the portable copy, and the one the restore below uses:

```sh
# Postgres 17 client tools. DATABASE_PUBLIC_URL is on the Postgres service's Variables tab.
pg_dump --format=custom --no-owner --no-privileges \
  --file "opencv-$(date -u +%Y%m%dT%H%MZ).dump" "$DATABASE_PUBLIC_URL"
```

Record the row counts at the backup point right away, with the query in the next section, and keep them with the dump.

## Restore into a new environment

Adapted from the plan's "Neon point-in-time restore": the database is Railway Postgres 17, which has no branches, so a restore goes into a fresh environment and is checked by row counts. Never restore over a live database.

1. In the Railway project, **New environment**, duplicating the one you restore. Its Postgres starts empty and gets its own `DATABASE_PUBLIC_URL`. Keep its app service at 0 replicas until step 4.
2. Restore the dump into it:

   ```sh
   pg_restore --no-owner --no-privileges --exit-on-error \
     --dbname "$NEW_DATABASE_PUBLIC_URL" opencv-<stamp>.dump
   ```

3. Count rows in every table on both sides and compare with the counts recorded at the backup point:

   ```sh
   psql "$NEW_DATABASE_PUBLIC_URL" -Atc "
     select format('select %L as t, count(*) from %I.%I', table_name, table_schema, table_name)
     from information_schema.tables
     where table_schema in ('public', 'drizzle') and table_type = 'BASE TABLE'
     order by 1" | sed 's/$/ union all/' | sed '$ s/ union all$//' | psql "$NEW_DATABASE_PUBLIC_URL" -At | sort
   ```

   Every count must match. A mismatch means the dump is from another moment or the restore stopped early; take a new dump.
4. Scale the new environment's app to 1, open `/health`, log in with a known account and open the board.
5. To make the restore live, point the real environment's `DATABASE_URL` at the restored database, or restore the same dump into it during a maintenance window. Delete the drill environment when done.

## Drill log

| Date       | Where                                                                  | Result                                                                                                                                                                |
| ---------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-03 | Local Postgres 17 containers, adapted: no Railway project was touched  | 6.1 MB custom dump restored into a fresh container; all 24 tables matched (papers 4200, jobs 3000, job_steps 12000, receipts 7200, user_clock 1200)                   |
| 2026-12-04 | Rollback, local compose stack, adapted: no Railway project was touched | The OC-16 image on the database OC-17 migrated (14 migrations): `/health` in 3.3 s, log-in code send, verify and `/api/me` all 200; roll forward in 3.9 s, log-in 200 |
