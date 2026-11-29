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

| Command             | What it does                                                        |
| ------------------- | ------------------------------------------------------------------- |
| `pnpm lint`         | oxlint, type-aware                                                  |
| `pnpm format:check` | Biome format check (`pnpm format` writes)                           |
| `pnpm typecheck`    | `tsc --noEmit`                                                      |
| `pnpm test`         | Vitest on PGlite                                                    |
| `pnpm build`        | Vite build into `dist/web`                                          |
| `pnpm test:e2e`     | Playwright against `E2E_BASE_URL` (default `http://localhost:8080`) |
| `pnpm db:generate`  | drizzle-kit migration generation                                    |

## End to end

```sh
docker compose -f tests/e2e/compose.yml up --build --detach --wait
pnpm test:e2e
docker compose -f tests/e2e/compose.yml down --volumes
```

This builds the Dockerfile and runs it against Postgres 17, the same shape CI uses.

## Deploy

`railway.json` sets the Dockerfile build and the `/health` check. Staging deploys every merge to `main`. Production deploys from the `production` branch, which `.github/workflows/release.yml` moves when a `v*` tag on `main` is pushed.
