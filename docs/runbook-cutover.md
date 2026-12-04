# Cutover runbook: archive/v1 to the new opencv

Production `opencv.me` serves `archive/v1` today. This runbook moves its people, jobs and Papers into the new app and moves the domain. Moving DNS is irreversible for the people who use the site, so **only the operator runs any step of this runbook.** Agents built the scripts and dry-ran them against a synthetic `archive/v1` database on a local machine (see [Dry run](#dry-run-synthetic-data-only)); no agent connects to the live `archive/v1` database, the live Railway project `opencv`, production, or DNS.

Every step has a **Command** and a **Check**. Do not start a step until the previous step's check passes.

## What the scripts do

| Script                               | Reads                                                       | Writes                                                                                                                                                                                                 |
| ------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `scripts/cutover/count.mjs`          | the old database, in read-only transactions                 | the counts, as JSON and into the block below                                                                                                                                                           |
| `scripts/cutover/export-v1.mjs`      | the old database, in one read-only repeatable-read snapshot | NDJSON files and a hashed `manifest.json`. With `--freeze` it first makes the old database refuse writes (see step 3)                                                                                  |
| `scripts/cutover/convert-papers.mjs` | an export                                                   | nothing; `--check` reports what conversion drops and any Paper whose text would change                                                                                                                 |
| `scripts/cutover/import-v1.mjs`      | an export                                                   | the new database: one account per email, Papers, jobs, checklist steps, interview rounds, Favorites. A second run adds no row. Papers it cannot replay go to `replay-failed.json` in the export folder |

Mapping, so nobody is surprised afterwards:

- **Accounts** by email, in NFC, trimmed and lowercased, the way the new log-in reads an address (`scripts/cutover/common.mjs`, which `count.mjs` uses too). Accounts whose emails differ only in case, surrounding whitespace or Unicode form merge into one. The new log-in refuses addresses that are not ASCII, so such a person logs in with Google. Name, time zone (an invalid one becomes `Asia/Ho_Chi_Minh`), start page (`inbox` becomes Apply), notification choices and Google avatar carry over; plan is `free`. Google log-in links to the account by its verified email, so no OAuth tokens are copied. Sessions are not copied, so everyone logs in once.
- **Jobs**: `saved` lands in **Maybe?**; `applied`, `interview`, `offer` and `closed` keep their stage. Applied jobs get `applied on` = their last update and a follow-up 7 days later; closed jobs get `closed on` = their last update. Role, company, deadline, link, CV, checklist (as steps), interview time (as round 1) and the star (as a Favorite) carry over. Location and recruiter go into the note. The posting text and the letter link are not carried. Each job's last activity is the import, so the quiet sweep does not move old jobs to Not now on the first visit.
- **Papers** are the old app's head: the stored snapshot with the change log replayed. The converter keeps every character in order, as NFC: a leading title becomes the CV's name, the next block the contact line, each heading a section, each subheading an entry ("Company⇥2022 - 2024" becomes title and date), lists stay lists. Tables become one paragraph per row, cells separated by a tab. Images, dividers, page breaks and color, font and size marks have no place in the new schema and are dropped; `convert-papers --check` counts them. A Paper the structured mapping cannot express becomes plain paragraphs. The old app keeps the originals at `old.opencv.me` for 30 days.

## Counts

`count.mjs` writes the counts here (step 1). The operator decides from them whether to migrate; the default is to migrate.

<!-- v1-counts:start -->

Not counted yet. Run step 1.

<!-- v1-counts:end -->

## Before the day

**0. Tools.** On the operator's machine: Node 26.13.1, `corepack`, Postgres 17 client tools, the Railway CLI logged in, and access to Cloudflare DNS and the Google Cloud console.

- Command:

  ```sh
  git clone https://github.com/Rickvu309/opencv && cd opencv && git checkout <release tag>
  corepack pnpm install --frozen-lockfile
  export V1_DATABASE_URL='<live project opencv, Postgres, Variables, DATABASE_PUBLIC_URL>?sslmode=require'
  export DATABASE_URL='<new production Postgres, Variables, DATABASE_PUBLIC_URL>?sslmode=require'
  mkdir -p ~/opencv-cutover && chmod 700 ~/opencv-cutover
  ```

  **TLS is required.** These URLs carry the database password and every person's data across the internet. The scripts refuse any host other than `localhost`, `127.0.0.1`, `::1` or a Docker service name unless the URL has `sslmode=require`, `verify-ca` or `verify-full`, and say so before they connect. `require` encrypts without checking the certificate, which is what Railway's self-signed Postgres certificate allows; if you have the CA, use `sslmode=verify-full&sslrootcert=<file>`. The modes mean what they mean in `psql`, so the same URL works in both. If a URL already has a `?`, append with `&`.

- Check: `node --version` prints `v26.13.1`; `psql "$V1_DATABASE_URL" -Atc 'select ssl from pg_stat_ssl where pid = pg_backend_pid()'` and the same for `"$DATABASE_URL"` both print `t`; and `node scripts/cutover/count.mjs --db "${V1_DATABASE_URL%%\?*}"` (the URL without `sslmode`) stops with "refusing to connect ... without TLS".

The export holds real people's data. Keep it in `~/opencv-cutover` only, never in the repo, a chat or a log, and delete it when the 30 days end (step 10).

**1. Count.**

- Command: `node scripts/cutover/count.mjs --db "$V1_DATABASE_URL" --runbook docs/runbook-cutover.md`
- Check: the [Counts](#counts) block shows the numbers and the JSON line's `ms` is printed. "Papers and jobs with no account" should be 0 and 0; any others are not imported. Do not commit the filled block: it holds production numbers.

**2. Rehearse and time it.** This applies the perf rule to the real counts. The write freeze lasts from step 3 until DNS serves the new app in step 8, and it covers two import runs (step 5), so it must stay under 30 minutes.

The rehearsal runs in its own **empty** Railway environment in `opencv-v2`, with its own test keys. Never duplicate production (or any environment with real keys) for it: duplicating copies every variable, so the throwaway app would hold the live Resend, Anthropic, Google and R2 keys and could mail or bill real people.

- Command:

  ```sh
  # An empty environment: no --duplicate, so no variable is copied.
  railway environment new cutover-rehearsal
  railway environment cutover-rehearsal
  railway add --database postgres
  railway add --service rehearsal-web --repo Rickvu309/opencv --branch production \
    --variables "DEPLOY_ENV=staging" --variables 'DATABASE_URL=${{Postgres.DATABASE_URL}}' \
    --variables "AUTH_SECRET=$(openssl rand -base64 32)" --variables "COACH_RUNTIME=fake" \
    --variables "MAIL_TRANSPORT=log" --variables "ALLOW_LOG_MAIL=true" --variables "TRUST_PROXY=railway"
  railway domain --service rehearsal-web    # the rehearsal domain for the health check
  # Wait for the deployment to turn Active, so the migrations ran, then:
  export REHEARSAL_DATABASE_URL='<cutover-rehearsal Postgres, Variables, DATABASE_PUBLIC_URL>?sslmode=require'

  node scripts/cutover/export-v1.mjs --db "$V1_DATABASE_URL" --out ~/opencv-cutover/rehearsal
  node scripts/cutover/convert-papers.mjs --check ~/opencv-cutover/rehearsal
  node scripts/cutover/import-v1.mjs --in ~/opencv-cutover/rehearsal --db "$REHEARSAL_DATABASE_URL"
  ```

- Check, before the import: `railway variables --kv --environment cutover-rehearsal --service rehearsal-web | cut -d= -f1 | sort` lists exactly `ALLOW_LOG_MAIL AUTH_SECRET COACH_RUNTIME DATABASE_URL DEPLOY_ENV MAIL_TRANSPORT TRUST_PROXY` (plus Railway's own `RAILWAY_*`), with `COACH_RUNTIME=fake` and `MAIL_TRANSPORT=log`, and **none** of `ANTHROPIC_API_KEY`, `RESEND_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `R2_*`, `SENTRY_DSN`, `POSTHOG_*`, `LANGFUSE_*`. Its `AUTH_SECRET` is not production's or staging's. `curl -fsS https://<rehearsal railway domain>/health` prints `ok`. If any production secret shows up, delete the environment and start again.
- Check, after: export without `--freeze` is read-only and prints `"frozen":false`. `--check` prints `"replayFailed":0,"textLost":0` and exits 0. The import prints `replayFailed: []`, exits 0, and its `people`, `papers` and `jobs` equal the counts (less any orphans). Its `freeze` field is the projected write freeze: export `ms` (from `manifest.json`) + **2 ×** the import `ms` (step 5 runs it twice) + 20 minutes for steps 4 and 6 to 8, DNS propagation included. **Stop if `freeze.overLimit` is `true`** (over 30 minutes): rerun the import with `--concurrency 8`, or from a machine closer to Singapore, and time it again. Each person costs about 14 round trips, so one import run is about `people × 14 × RTT / concurrency` plus `rows / 2,300` per second. Then delete the environment (`railway environment delete cutover-rehearsal`) and `~/opencv-cutover/rehearsal`.

**3a. The production service.** Production runs in Railway project `opencv-v2`, environment `production`, service `web`, deploying the `production` branch that `.github/workflows/release.yml` moves on a `v*` tag. Service settings as in [runbook.md](runbook.md#services). Variables:

| Variable                                                                                                   | Value                                                                                    |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `DEPLOY_ENV`                                                                                               | `production`                                                                             |
| `DATABASE_URL`                                                                                             | `${{Postgres.DATABASE_URL}}`                                                             |
| `APP_URL`                                                                                                  | `https://opencv.me`                                                                      |
| `AUTH_SECRET`                                                                                              | 32+ random bytes, not staging's                                                          |
| `TRUST_PROXY`                                                                                              | `railway` (see [runbook.md](runbook.md#services) before choosing `cloudflare`)           |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                                                 | the production Google OAuth client                                                       |
| `MAIL_TRANSPORT`, `RESEND_API_KEY`, `MAIL_FROM`                                                            | `resend`, the Resend key with `mail.opencv.me` verified, `opencv <login@mail.opencv.me>` |
| `ANTHROPIC_API_KEY`                                                                                        | the production key; leave `COACH_RUNTIME` unset so it resolves to `anthropic`            |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`                                   | the production bucket                                                                    |
| `SENTRY_DSN`, `POSTHOG_KEY`, `POSTHOG_HOST`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_HOST` | the observability keys                                                                   |
| `ALLOW_LOG_MAIL`, `MOCK_OIDC`, `VITE_DEV_KIT`                                                              | **unset**                                                                                |

- Command: `railway variable set --environment production --service web KEY=VALUE ...` for each row, then `git tag v<version> <main sha> && git push origin v<version>`.
- Check: `railway variables --kv --environment production --service web | cut -d= -f1 | sort` lists every variable above and none of `ALLOW_LOG_MAIL`, `MOCK_OIDC`, `VITE_DEV_KIT`; the release workflow is green; `curl -fsS https://<production railway domain>/health` prints `ok`. The server refuses to start in production without Resend, with the fake Coach, or with a non-https `APP_URL`, so a healthy deploy has those right.

**3b. The live project's GitHub source.** On 2026-11-30 the GitHub source of `api` and `web` in the live project `opencv` was disconnected, so landing the new stack on `main` cannot deploy over `opencv.me`. The recorded reconnect command is:

```sh
railway service source connect --repo Rickvu309/opencv --branch main --service <api|web>
```

Do **not** run it with `--branch main` now: `main` is the new app, and it would build over the old services. Step 8 reconnects `web` to `legacy/v1` once and disconnects it again.

- Check: `railway service status --service web` and `--service api` in the live project show the `7d440f55` deployments still active.

**3c. DNS TTL.** A day ahead, in Cloudflare, write down the current targets of `opencv.me`, `app.opencv.me` and `api.opencv.me` (they are the rollback), and set unproxied records to a 60 s TTL.

- Command: `dig +short opencv.me app.opencv.me api.opencv.me` and a screenshot of the Cloudflare DNS page into `~/opencv-cutover/dns-before.png`.
- Check: the saved values exist; `dig opencv.me` shows TTL 60 (or Cloudflare proxied, which switches within seconds).

## The window

**3. Freeze writes on archive/v1, and export.** From here the old app refuses every write except log-in (`session`, `verification`, `account`, `auth_limit_counters`), with "opencv moved to https://opencv.me. This copy is read-only." Note the time: the freeze window starts.

- Command: `node scripts/cutover/export-v1.mjs --db "$V1_DATABASE_URL" --out ~/opencv-cutover/export --freeze`
- Check: it prints `"frozen":true`, and `psql "$V1_DATABASE_URL" -c "update opencv_app.jobs set title = title where false"` fails with "This copy is read-only" (the statement touches no row either way).

**4. Check the export.**

- Command: `node scripts/cutover/convert-papers.mjs --check ~/opencv-cutover/export`
- Check: `"replayFailed":0,"textLost":0`, exit 0, and `manifest.json`'s `users`, `papers` and `jobs` equal the [Counts](#counts).
- If `textLost` is above 0: stop. The import refuses a Paper whose text would change and stops there. Lift the freeze (Rollback, step 3) and fix the converter before another window.
- If `replayFailed` is above 0 and `textLost` is 0: go on. The import brings in everyone and everything else, and lists those Papers in `~/opencv-cutover/export/replay-failed.json`. Their owners still read them at `old.opencv.me`. Bring them in after the window with [step 5b](#5b-papers-the-import-could-not-replay).

**5. Import into production.** The production app has booted once on its database (step 3a), so the schema exists.

- Command:

  ```sh
  node scripts/cutover/import-v1.mjs --in ~/opencv-cutover/export --db "$DATABASE_URL"
  node scripts/cutover/import-v1.mjs --in ~/opencv-cutover/export --db "$DATABASE_URL"
  ```

- Check: the first run exits 0 with `replayFailed: []`, and its `people`, `papers` and `jobs` equal the counts (less orphans). The second prints `"changedRows":0`. If step 4 allowed `replayFailed` above 0, both runs exit 1, list the same Paper ids in `~/opencv-cutover/export/replay-failed.json`, and `papers` is short by that many; everything else must match. Then compare both sides:

  ```sh
  psql "$DATABASE_URL" -Atc "select count(*) from \"user\"; select count(*) from papers; select stage, count(*) from jobs group by 1 order by 1"
  ```

  Users equal "People", papers equal "Papers", `maybe` equals the old `saved`, and each other stage equals its old count.

**5b. Papers the import could not replay.** Only when `replay-failed.json` is not `[]`. Do it after the window; the freeze does not wait for it.

- Command, once a converter fix has merged and you have checked out its release tag:

  ```sh
  cat ~/opencv-cutover/export/replay-failed.json          # the Paper ids, old owners and errors
  node scripts/cutover/convert-papers.mjs --check ~/opencv-cutover/export
  node scripts/cutover/import-v1.mjs --in ~/opencv-cutover/export --db "$DATABASE_URL" \
    --only ~/opencv-cutover/export/replay-failed.json
  ```

  `--only` imports just the listed Papers, from the same export, into their owners' existing accounts, makes them the CV of the jobs that pointed at them (where the job has no CV yet) and adds their Favorites. It creates no account and touches no job, step or other Paper, so nothing people did on the new app since the cutover changes.
- Check: `--check` prints `"replayFailed":0`; the import exits 0, prints `replayFailed: []` and `inserted.papers` equal to the number of listed Papers, and rewrites `replay-failed.json` to `[]`. Running the same command again prints `"changedRows":0`. `psql "$DATABASE_URL" -Atc "select count(*) from papers where id = any('{<ids>}')"` equals the number of listed Papers.

**6. Smoke-test on the production Railway domain.** The app's log-in is bound to `APP_URL`, so the full log-in test comes after DNS (step 8). Here, check the service and one known account.

- Command: `curl -fsS https://<production railway domain>/health` and

  ```sh
  psql "$DATABASE_URL" -Atc "select u.email, count(distinct p.id), count(distinct j.id) from \"user\" u left join papers p on p.user_id = u.id left join jobs j on j.user_id = u.id where u.email = '<your own email>' group by 1"
  ```

- Check: `ok`, and your own account's Paper and job counts equal what you see in the old app.

**7. Add the Google redirect URI on opencv.me.**

- Command: Google Cloud console, APIs and Services, Credentials, the production OAuth client, Authorized redirect URIs: add `https://opencv.me/api/auth/callback/google`. Keep the old app's URIs until `app.opencv.me` only redirects and the 30 days end.
- Check: the client lists the new URI, and its ID equals `GOOGLE_CLIENT_ID` on the production service.

**8. Move DNS.** The freeze window ends when `opencv.me` serves the new app.

- Command:
  1. `railway domain opencv.me --environment production --service web` in `opencv-v2`, and note the CNAME target it prints.
  2. Cloudflare: point `opencv.me` at that target.
  3. Cloudflare, Rules, Redirect Rules: `app.opencv.me/*` to `https://opencv.me/${1}`, 301, keep the query string.
  4. Leave `api.opencv.me` on the old `api` service; `old.opencv.me` needs it.
- Check:

  ```sh
  curl -s -o /dev/null -w '%{http_code}\n' https://opencv.me/api/papers        # 401: the new app (the old Caddy answers 200)
  curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://app.opencv.me/apply   # 301 https://opencv.me/apply
  ```

  Then log in on `opencv.me` with your email code and with Google. You land on your start page, see your old jobs on the board (old `saved` ones in Maybe?) and your old CVs in the library, and a Vietnamese CV reads the same as it did. If any of this fails, roll back (below).

**9. Keep archive/v1 read-only at old.opencv.me for 30 days.** It stays frozen from step 3. The old web build has its origins baked in, so it is rebuilt once for `old.opencv.me`. Note the web service's current deployment first: it is the rollback image.

- Command, in the live project `opencv`, environment `production`:

  ```sh
  railway variables --kv --service api | grep '^WEB_ORIGINS='    # copy the value
  railway variable set --service api "WEB_ORIGINS=<that value>,https://old.opencv.me"
  railway variable set --service web VITE_PUBLIC_ORIGIN=https://old.opencv.me VITE_APP_ORIGIN=https://old.opencv.me
  railway service source connect --repo Rickvu309/opencv --branch legacy/v1 --service web
  # wait for the deployment to turn Active, then
  railway service source disconnect --service web
  railway domain old.opencv.me --service web
  ```

  In Cloudflare, add `old` as a CNAME to the target `railway domain` printed.

- Check: `curl -fsS https://old.opencv.me/health` prints `ok`; logging in on `old.opencv.me` works and shows the old data; any edit there fails with the read-only message; `railway service status --service web` shows no GitHub source.

**10. When the 30 days end.** Take a final `pg_dump` of the old database (as in [runbook.md](runbook.md#back-up)) into private storage, remove `old.opencv.me`, the old app's redirect URIs in Google and the live project's services, and delete `~/opencv-cutover`.

- Check: `old.opencv.me` no longer resolves, and the dump restores (runbook.md, "Restore into a new environment").

## Rollback

Until step 10, rolling back means pointing DNS back at the old Caddy service, which stays up the whole 30 days.

1. Cloudflare: point `opencv.me` back to the target saved in step 3c, and turn off the `app.opencv.me` redirect rule so `app.opencv.me` serves its old record again.
   - Check: `curl -s -o /dev/null -w '%{http_code}\n' https://opencv.me/api/papers` prints `200` (the old SPA) and `curl -s -o /dev/null -w '%{http_code}\n' https://opencv.me/version.txt` prints `200` (only the old Caddy serves that file), within the TTL.
2. If step 9 ran: live project, `web`, Deployments, **Rollback** on the deployment noted in step 9 (built for `opencv.me` and `app.opencv.me`), and set `VITE_PUBLIC_ORIGIN` and `VITE_APP_ORIGIN` back to their old values.
   - Check: `https://app.opencv.me` loads and logs in.
3. Lift the freeze: `node scripts/cutover/export-v1.mjs --db "$V1_DATABASE_URL" --unfreeze`
   - Check: `psql "$V1_DATABASE_URL" -c "update opencv_app.jobs set title = title where false"` prints `UPDATE 0`, and an edit in the old app saves.

Anything people did on the new app between steps 8 and the rollback stays only in the new database. Note the time of the rollback, so a later cutover can tell them.

## Dry run (synthetic data only)

This is the only part an agent may run. It never touches a real database: `seed-v1.mjs` refuses any database that is not on this machine.

```sh
# A Postgres 17 container for the synthetic old database, on 127.0.0.1:22192.
node scripts/cutover/seed-v1.mjs --db postgres://v1:v1@127.0.0.1:22192/opencv_v1 --people 2000
# The new app: tests/e2e/compose.yml with its Postgres port published, then
node scripts/cutover/count.mjs --db "$OLD"
node scripts/cutover/export-v1.mjs --db "$OLD" --out ~/tmp/oc19-export --freeze
node scripts/cutover/convert-papers.mjs --check ~/tmp/oc19-export
node scripts/cutover/import-v1.mjs --in ~/tmp/oc19-export --db "$NEW"   # twice; local URLs need no sslmode
pnpm dev-login person-00000@example.test --url http://localhost:$PORT
```

The seed makes fake people at `@example.test` (one pair differing only in case, one with no name), jobs in every old stage, and Papers built from archive/v1's Paper corpus (`scripts/cutover/fixtures/paper-corpus`), a fifth of them stored as NFD and many with a change log after their snapshot.

Measured on 2026-12-04 (local Postgres 17 containers on an 8-core arm64 machine, no network latency), 1,999 people, 3,022 Papers, 7,907 jobs, 7,870 checklist items:

| Run | `count.mjs` | Freeze and export | Import (rows written) | Second import | Freeze window, both imports | Import's `freeze` projection |
| --- | ----------- | ----------------- | --------------------- | ------------- | --------------------------- | ---------------------------- |
| A   | 73 ms       | 0.64 s            | 11.1 s (26,170)       | 7.5 s, 0 rows | 19.3 s                      | 20.4 min, not over the limit |
| B   | 68 ms       | 0.66 s            | 11.6 s (26,170)       | 7.7 s, 0 rows | 20.0 s                      | 20.4 min, not over the limit |

About 2,300 rows a second per import, and about 1,050 source rows a second across the whole window with both imports. The projection reserves 20 minutes for the steps done by hand, which leaves 10 minutes of machine time: about 600,000 source rows at this rate. Over a real network the round trips dominate, which step 2 measures.
