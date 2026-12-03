# opencv

opencv helps Vietnamese students and new graduates get a job. The plan is in `docs/rebuild` on the docs branch.

## Run it

Needs Node 26.13.1 (`.nvmrc`) and pnpm 12.23.0 (`packageManager`).

```sh
pnpm install
pnpm dev
```

With no `.env`, `pnpm dev` runs on PGlite in `.data/pglite` and serves on port 8080. Set `DATABASE_URL` in `.env` to use Postgres. Use Neon's direct connection string, not the pooled one, because migrations take a session-level advisory lock.

## Commands

| Command                  | What it does                                                        |
| ------------------------ | ------------------------------------------------------------------- |
| `pnpm lint`              | oxlint, type-aware                                                  |
| `pnpm format:check`      | Biome format check (`pnpm format` writes)                           |
| `pnpm typecheck`         | `tsc --noEmit`                                                      |
| `pnpm test`              | Vitest on PGlite                                                    |
| `pnpm build`             | Vite build into `dist/web`                                          |
| `pnpm test:e2e`          | Playwright against `E2E_BASE_URL` (default `http://localhost:8080`) |
| `pnpm db:generate`       | drizzle-kit migration generation                                    |
| `pnpm dev-login <email>` | Logs an email in through a real code and prints the session cookie  |

## Logging in locally

With `MAIL_TRANSPORT=log` (the default) the server prints each email it would send. Locally and on previews (`DEPLOY_ENV=local` or `preview`) it also keeps them at `/api/dev/outbox`; staging and production never mount `/api/dev/*`, and staging accepts `log` mail only with `ALLOW_LOG_MAIL=true`. `pnpm dev-login linh@example.test` reads the code from there. `MOCK_OIDC=true` puts a mock OIDC provider behind "Continue with Google", because Google allows no wildcard redirect URIs on previews. `DEPLOY_ENV=production` refuses to start with either switch on.

## End to end

```sh
docker compose -f tests/e2e/compose.yml up --build --detach --wait
pnpm test:e2e
docker compose -f tests/e2e/compose.yml down --volumes
```

This builds the Dockerfile and runs it against Postgres 17, the same shape CI uses.

## Deploy

Railway ignores `railway.json`, so the Dockerfile build and the `/health` check live in each service's settings (see `docs/runbook.md`). Staging deploys every merge to `main`. Production deploys from the `production` branch, which `.github/workflows/release.yml` moves when a `v*` tag on `main` is pushed.

## Credits

- `src/web/ui/photos/working-kounotori-unsplash.jpg` is a placeholder: "Man working on laptop in a cafe setting" by Shixart1985, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/), from [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Man_working_on_laptop_in_a_cafe_setting.jpg). The W1 boards use "photo: Kounotori, Unsplash", which replaces it under the same file name.
- Inter is under the SIL Open Font License (`src/web/ui/fonts/OFL.txt`).
