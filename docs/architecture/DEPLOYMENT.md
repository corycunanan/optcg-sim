# Deployment Architecture

## Services

| Service | Platform | URL / Location |
|---------|----------|---------------|
| Next.js app | Vercel | https://optcg-sim.vercel.app |
| Image CDN Worker | Cloudflare Workers | `workers/images/` |
| Game Server Worker | Cloudflare Workers | `workers/game/` (M3) |
| Database | Neon PostgreSQL | via `DATABASE_URL` / `DIRECT_DATABASE_URL` env vars |

## How services interact

```
Browser
  │
  ├── HTTPS → Vercel (Next.js)
  │     • All pages
  │     • All REST API routes (/api/*)
  │     • Auth (NextAuth)
  │
  ├── HTTPS → Cloudflare Workers (images)
  │     • Card image CDN
  │     • workers/images/
  │
  └── WebSocket → Cloudflare Workers (game server, M3+)
        • One Durable Object per active game session
        • workers/game/
        • Direct browser → DO connection (no Vercel hop)
```

## Lobby → Game handoff (M3)

```
1. Players ready in lobby
2. POST /api/lobbies/:id/start  (Vercel)
   → Creates game_session row in DB
   → POST https://<game-worker>/game/:gameId/init  (Vercel → Cloudflare)
   → Returns { gameId, workerUrl } to both clients
3. Both clients open WebSocket to wss://<game-worker>/game/:gameId/ws?token=<jwt>
4. Game runs entirely on the Durable Object
5. On game end: DO writes result back to PostgreSQL
```

## Database: Neon branches for dev and prod

Dev and prod target **separate Neon branches**. Destructive migrations or a bad `prisma migrate reset` from a dev workstation cannot touch prod data.

| Env | Neon branch | Where `DATABASE_URL` / `DIRECT_DATABASE_URL` live | Who consumes |
|-----|------------|----------------------------------------------------|--------------|
| Local dev | `dev` (Neon branch, separate from `main`) | `.env` on disk | `next dev`, `pipeline/*.ts`, `prisma migrate dev`, `db:seed`, `db:promote-admin` |
| Production | `main` (Neon default branch) | Vercel → Project Settings → Environment Variables → Production. `.env.production` on disk is a **reference copy only** and is not read by Vercel. | Vercel production build + runtime |

Workers (`workers/game/` and `workers/images/`) do not talk to Postgres, so they are unaffected by this split.

### Both URLs are required

`prisma/schema.prisma` declares both `url` and `directUrl`:

```prisma
datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")          // pooled (pgbouncer)
  directUrl = env("DIRECT_DATABASE_URL")   // direct connection for migrations
}
```

Forgetting `DIRECT_DATABASE_URL` breaks `prisma migrate deploy`. Both must be set in both places (local `.env` and Vercel Production env).

### `connection_limit` by environment

The pooled `DATABASE_URL` needs different `connection_limit` query params depending on the runtime:

| Runtime | `connection_limit` | Why |
|--------|--------------------|-----|
| Local dev (`.env`) | `5` | Long-lived Node process; a few in-flight queries at a time is fine. |
| Vercel serverless (Production + Preview) | `1` | Each function invocation gets its own Prisma client. Without a cap, Prisma defaults to `num_cpus*2 + 1` connections *per instance* — Vercel scales instances horizontally, and the Neon pooler runs out of slots under load. Force each instance to take one slot; pgbouncer handles the real multiplexing. |

`DIRECT_DATABASE_URL` doesn't take `connection_limit` — it's only used by `prisma migrate` during builds, which runs one operation at a time.

### Applying migrations

| Context | Command | Targets |
|--------|---------|---------|
| Local, authoring a migration | `pnpm db:migrate` (= `prisma migrate dev`) | Dev Neon branch |
| Local, applying committed migrations (CI-style) | `pnpm db:migrate:deploy` (= `prisma migrate deploy`) | Dev Neon branch |
| Production | `prisma migrate deploy` runs on every production Vercel build (see `vercel.json`), which starts only after CI passes | Prod Neon branch |

The Vercel build command is `prisma migrate deploy && next build`. This closes the gap that let migration `20260419120000_add_user_is_admin` sit unapplied for 3 days — every production deploy now applies all pending migrations before the app is built.

### Production deploys wait for green CI (OPT-1062)

`vercel.json` sets `git.deploymentEnabled.main: false`, so Vercel's Git integration no longer builds `main`. Preview deploys for other branches are unchanged. Production goes through `.github/workflows/deploy-app.yml`:

1. `CI` runs `pnpm verify` on the pushed commit.
2. When CI succeeds for a push to `main`, `deploy-app.yml` checks out the tested commit and runs `vercel deploy --prod`. Vercel builds it remotely with the build command above, so migrations apply exactly as before, only after CI.
3. A red CI run deploys nothing and applies no migration.
4. If a newer CI run on `main` has already succeeded, the older run skips, so production never rolls back to an older build after a newer migration.

The workflow needs three repository secrets: `VERCEL_TOKEN` (a Vercel access token scoped to the team), plus `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` (from `.vercel/project.json` after `vercel link`, or Project Settings → General). A missing secret fails the run instead of skipping it.

Manual escape hatch: run `Deploy app to Vercel` from the Actions tab (`workflow_dispatch`). It deploys the tip of `main` without waiting for CI.

### Seeding the dev branch

A fresh Neon dev branch starts empty. Card data is ~all of the volume; users/accounts/sessions/decks/friendships/lobbies/game_sessions should stay empty so dev starts clean.

**One-time seed (card data only, from prod):**

```bash
# From any machine with access to DIRECT_DATABASE_URL for both branches.
PROD_DIRECT=<prod DIRECT_DATABASE_URL>
DEV_DIRECT=<dev DIRECT_DATABASE_URL>

# Dump only card-data tables from prod. No user / session / deck / friendship / lobby / game data.
pg_dump \
  --dbname="$PROD_DIRECT" \
  --data-only \
  --no-owner \
  --no-acl \
  -t '"Card"' \
  -t '"ArtVariant"' \
  -t '"CardSet"' \
  -t '"Errata"' \
  > /tmp/optcg-card-data.sql

# Restore into the dev branch.
psql "$DEV_DIRECT" < /tmp/optcg-card-data.sql
```

Before dumping, run `pnpm db:migrate:deploy` against the dev branch so the schema matches.

**Alternative:** re-run the pipeline against dev (`pnpm pipeline:import`). Slower and re-downloads images unless they're already on R2, but reproducible from vegapull source.

### Resetting the dev branch

Destructive, only affects dev. Three flavors:

| Want | Command | Effect |
|------|---------|--------|
| Drop all data, keep schema | `pnpm prisma migrate reset` | Runs migrations from scratch + re-seeds via `prisma/seed.ts` |
| Wipe Neon branch entirely | Neon console → Branches → delete dev branch → create new branch from `main` | Starts from prod's current schema + data |
| Partial wipe (e.g. game sessions) | `psql "$DIRECT_DATABASE_URL"` + manual `DELETE` | Targeted |

`prisma migrate reset` checks `DATABASE_URL` and refuses to run against what it thinks is prod, but don't rely on that — always confirm `.env` points at the dev branch before running reset.

### Promoting card data from dev → prod

Card data updates (new set drops, errata patches, pipeline re-runs) land on dev first, get inspected, then get promoted to prod. Don't run `pnpm pipeline:import` against prod.

```bash
DEV_DIRECT='<dev DIRECT_DATABASE_URL>'
PROD_DIRECT='<prod DIRECT_DATABASE_URL>'
PROD_ENDPOINT_HINT='ep-your-production-endpoint'

# Depending on how Vercel stored or returned each secret, the URL may end with
# a real newline or the escaped characters "\\n". Either form breaks parsing
# of the channel_binding query parameter, so strip both from both URLs.
DEV_DIRECT="${DEV_DIRECT%$'\n'}"
DEV_DIRECT="${DEV_DIRECT%\\n}"
PROD_DIRECT="${PROD_DIRECT%$'\n'}"
PROD_DIRECT="${PROD_DIRECT%\\n}"

# 1. Make sure schema is in sync on both branches (prod deploys apply migrations automatically;
#    dev should already be caught up from local `pnpm db:migrate`).

# 2. Dump prod's card-data tables before changing them. Keep this custom-format
#    archive as the rollback source; pg_restore, not psql, reads this format.
pg_dump \
  --dbname="$PROD_DIRECT" \
  --data-only \
  --no-owner \
  --no-acl \
  --format=custom \
  --table=public.cards \
  --table=public.art_variants \
  --table=public.card_sets \
  --table=public.errata \
  --file=/tmp/optcg-prod-card-data.dump

# 3. Promote with two direct database connections. The required endpoint hint
#    makes the script fail closed unless PROD_URL names the expected prod host.
DEV_URL="$DEV_DIRECT" \
PROD_URL="$PROD_DIRECT" \
PROD_ENDPOINT_HINT="$PROD_ENDPOINT_HINT" \
npx tsx scripts/promote-card-data.ts
```

The script upserts `Card` by `id`, `CardSet` by `(cardId, packId)`, and `ArtVariant` by `variantId`. It runs in batches, reports before/after counts, never deletes rows, and never copies dev UUIDs into existing prod rows.

`Errata` has no natural unique key, so the script skips every errata row with a runtime warning. Promote errata separately only after adding and deploying a schema-backed natural key.

Do not restore a `pg_dump --data-only` file directly into non-empty prod tables. Its `COPY` statements stop at duplicate primary keys. Do not use `TRUNCATE ... CASCADE` as a workaround because it can cascade into `deck_cards` and destroy user deck contents.

#### Rolling back a promotion

Restore the custom-format archive into an empty temporary database or empty Neon branch with the same schema. Do not restore it directly into prod.

```bash
ROLLBACK_DIRECT='<empty temporary DIRECT_DATABASE_URL>'

# Apply the production schema to the empty rollback database, then restore data.
DATABASE_URL="$ROLLBACK_DIRECT" \
DIRECT_DATABASE_URL="$ROLLBACK_DIRECT" \
npx prisma migrate deploy

pg_restore \
  --dbname="$ROLLBACK_DIRECT" \
  --data-only \
  --no-owner \
  --no-acl \
  --exit-on-error \
  /tmp/optcg-prod-card-data.dump

# Reapply the pre-promotion values from the rollback database to prod.
DEV_URL="$ROLLBACK_DIRECT" \
PROD_URL="$PROD_DIRECT" \
PROD_ENDPOINT_HINT="$PROD_ENDPOINT_HINT" \
npx tsx scripts/promote-card-data.ts
```

This rollback reapplies every pre-promotion `Card`, `CardSet`, and `ArtVariant` value, while `Errata` remains unchanged because promotion skips it. The script deliberately leaves keys created by the promotion in prod; an exact rollback requires a DBA to delete only keys absent from the rollback database after checking `decks` and `deck_cards` references.

## Cloudflare Workers: deploying on merge

Both workers (`workers/game/` and `workers/images/`) are deployed by GitHub Actions after a green CI run on `main`, when their respective directories changed — see `.github/workflows/deploy-workers.yml`. This closes the same class of gap that OPT-278 closed for Prisma migrations: worker code merged to `main` now lands on Cloudflare automatically instead of relying on someone to remember to run `wrangler deploy`.

### Deploys wait for green CI (OPT-1062)

`deploy-workers.yml` triggers on `workflow_run` of the `CI` workflow, not on `push`. The order for each push to `main` is:

1. `CI` (`.github/workflows/ci.yml`) runs `pnpm verify` on the pushed commit.
2. When CI completes, the deploy workflow starts. Its `changes` job runs only if that CI run succeeded for a push to this repository's `main`. A red CI run deploys nothing and does not sync effect schemas.
3. `.github/scripts/worker-deploy-changes.sh` picks what to ship:
   * If a newer CI run on `main` has already succeeded, this run deploys nothing. Shipping the older commit would roll the worker back; the newer run ships both commits.
   * Otherwise it diffs the tested commit against the commit of the newest successful deploy run (each green-main deploy run is named `Deploy workers for <sha>`). A failed or cancelled deploy never becomes that base, so its changes ship with the next green run. With no earlier deploy run it diffs against the parent commit.
   * `workers/game/**` deploys the game worker, `workers/images/**` deploys the images worker, and the schema paths (`workers/game/src/engine/schemas/**`, `schema-registry.ts`, `src/lib/deck-builder/validation.ts`, `pipeline/sync-effect-schemas.ts`) sync effect schemas to both Neon branches before the game worker deploys.
4. Every job checks out the commit CI tested (`workflow_run.head_sha`), never the newer tip of `main`.

`workflow_dispatch` still runs only the schema sync, from the tip of `main`.

The worker rollback floor rules still apply. A green CI run does not make an older commit a safe rollback target: before redeploying or reverting the game worker to an earlier commit, check that it is at or above the current rollback floor in `docs/game-engine/SAVED-STATE-COMPATIBILITY.md` (as of OPT-1080, `8922396` or newer; before it, OPT-958 cost mode 9 set `c3a4907`). OPT-1080 (#897) added `costDeclineAbandonsEffect` to the strict saved-state schema in the same PR that writes it, so a worker older than `8922396` rejects any game saved while an optional effect waits on its cost pick. The "newer green run supersedes" rule above exists so the automatic path never rolls back on its own.

| Context | Command | Targets |
|--------|---------|---------|
| Local, iterating on a worker | `pnpm --filter optcg-game dev` / `pnpm --filter optcg-images-worker dev` | Local miniflare |
| Manual deploy (game worker) | `pnpm worker:deploy:game` | Cloudflare |
| Manual deploy (images worker) | `pnpm worker:deploy` | Cloudflare |
| CI/CD | Green CI run on a push to `main` with changes under `workers/game/**` or `workers/images/**` | Cloudflare (auto) |

### Required GitHub secret

The workflow authenticates with Cloudflare via `CLOUDFLARE_API_TOKEN` (repo secret). The token needs **Account → Workers Scripts → Edit** and **Account → Account Settings → Read**. Create one at https://dash.cloudflare.com/profile/api-tokens using the "Edit Cloudflare Workers" template.

If the secret is missing, the workflow will fail loudly rather than silently skipping — that's intentional, because a silent skip is what let OPT-279 happen.

### Why both a script and CI

The `worker:deploy:game` script stays around for manual hotfixes and for local `wrangler tail` debugging sessions. CI is the primary path, but a dev with `wrangler` auth can always push a fix without waiting for `main`.

### History

Before OPT-279, only the images worker had a deploy script (`worker:deploy` in `package.json`) and neither worker had CI coverage. The game worker had not been deployed since commit `74635d8` (2026-03-21), so every engine improvement between then and 2026-04-22 — the M3.5–M4 effect engine, OPT-100, OPT-119, OPT-122, OPT-124, OPT-132, OPT-160, OPT-187, OPT-190, OPT-191, OPT-204, OPT-253, OPT-259, OPT-260, and more — was invisible in production. Games on `optcg-sim.vercel.app` failed to load because `/cards` and `/notify-end` were missing from the deployed worker.

## Shared Secrets

| Secret | Consumers | Storage |
|--------|-----------|---------|
| `GAME_WORKER_SECRET` | Next.js API (`/api/game/*`), Cloudflare Game Worker (`workers/game/`) | Vercel env var, `wrangler secret` |
| `CRON_SECRET` | Vercel Cron, Next.js scheduled maintenance routes | Vercel Production env var |
| `AUTH_SECRET` | Next.js (NextAuth) | Vercel env var |
| `DATABASE_URL` / `DIRECT_DATABASE_URL` | Next.js (Prisma), `pipeline/` scripts | `.env` (dev Neon branch), Vercel Production env (prod Neon branch) |

## Scheduled lobby retention

`vercel.json` invokes `GET /api/cron/lobby-retention` daily at `04:00` UTC. Vercel sends the Production `CRON_SECRET` value as `Authorization: Bearer <secret>`; the route fails closed when the secret is missing or does not match.

The retention policy is intentionally narrow:

- keep every `WAITING`, `READY`, and `IN_GAME` lobby;
- treat `updatedAt` as the closure clock because normal API soft-close paths update the row and `CLOSED` is terminal in the API;
- keep `CLOSED` lobbies updated within the last 30 days;
- keep every lobby linked to a `GameSession`, regardless of age;
- select and delete at most 500 eligible lobby IDs per invocation;
- re-check status, cutoff, and missing game relation in the delete query so a stale selection cannot broaden the deletion;
- allow `LobbyGuest` and `LobbyInvite` rows to cascade only after their eligible parent lobby is deleted.

The job logs and returns `eligible`, `selected`, `deleted`, `errors`, and `durationMs`. It is idempotent and safe to invoke again after a partial backlog; Vercel does not retry failed cron invocations automatically, so inspect the function logs and rerun the authenticated endpoint manually when needed.

### Production enablement and dry-run

1. Generate a dedicated secret of at least 16 random characters and set `CRON_SECRET` in the Vercel Production environment. Do not reuse `GAME_WORKER_SECRET`.
2. Deploy the release. Vercel registers the schedule from `vercel.json` only for the production deployment.
3. Before the first scheduled invocation, count eligible rows without deleting anything:

   ```bash
   curl \
     -H "Authorization: Bearer $CRON_SECRET" \
     "https://optcg-sim.vercel.app/api/cron/lobby-retention?dryRun=true"
   ```

4. Confirm the returned cutoff, `eligible` count, and zero `selected`/`deleted` values. Review the matching structured function log.
5. Invoke the endpoint without `dryRun=true` only if an immediate manual sweep is desired; otherwise let the next daily run process the first bounded batch.

To pause deletion without a code deploy, disable the cron in Vercel's Cron Jobs settings. Keep `CRON_SECRET` configured so manual dry-runs remain authenticated.

### Rotating `GAME_WORKER_SECRET`

The worker uses this secret for three things: (a) Bearer auth on API callbacks (`POST /api/game/result`), (b) Bearer auth on worker admin routes (init, notify-end), (c) HS256 signing/verification for WebSocket connect tokens. Every Next.js → Worker call and every client → Worker WebSocket must agree on the value, so cutovers need both sides updated in quick succession.

1. Generate a new value: `openssl rand -hex 32`.
2. Set it on the worker first (worker accepts new requests before the API starts sending the new value):
   - Production: `cd workers/game && npx wrangler secret put GAME_WORKER_SECRET`
   - Paste the new value at the prompt.
3. Roll a dual-accept window on the worker if zero-downtime matters (optional): temporarily add a `GAME_WORKER_SECRET_PREVIOUS` secret and update `workers/game/src/util/auth.ts` to accept either, deploy, then proceed.
4. Update Vercel: Project → Settings → Environment Variables → edit `GAME_WORKER_SECRET` for Production (and Preview if used) → redeploy the current production build.
5. Update local dev copies: `.env` and `workers/game/.dev.vars`.
6. Verify: create a lobby, start a game, concede. Confirm `GameSession.status` flips to `FINISHED` in the DB (callback path exercised).
7. If a dual-accept window was opened in step 3, remove the old secret and redeploy the worker.

**When to rotate:** suspected leak (log exposure, accidental commit, contractor offboarding), at least annually, and any time the secret is known to have been on a developer machine that was lost or decommissioned.

_Last updated: 2026-04-22_

## Error reporting and usage counters (OPT-1063)

**Error reporting.** Both runtimes send errors through one provider-agnostic
hook. `shared/error-report.ts` builds the report and redacts emails, bearer and
basic credentials, JWTs, `token=`/`password=`/cookie values and URL
credentials. The only identity a report may carry is an opaque `userId` that a
caller passes explicitly.

| Runtime | Hook | Wired into | Default sink |
|---------|------|------------|--------------|
| Next.js server | `src/lib/error-reporting.ts` | `onRequestError` in `src/instrumentation.ts` | `[ERROR_REPORT]` line in Vercel runtime logs |
| Browser | `src/lib/error-reporting.ts` | `src/instrumentation-client.ts` (`error`, `unhandledrejection`) and the `error.tsx` boundaries | `[ERROR_REPORT]` console line |
| Game worker | `workers/game/src/lib/error-reporting.ts` | Worker entry `fetch`, and `GameSession` `fetch`/`webSocketMessage`/`alarm` through `ReportingGameSession` (`workers/game/src/session/error-boundary.ts`) | `error.reported` structured log (`wrangler tail`, `LOG_URL`) |

A tracking provider plugs in by calling `setErrorReporter()` once at startup;
no call site changes. Errors are reported and then rethrown, so runtime
behavior is unchanged. Errors a Durable Object already reported reach the
Worker entry marked `remote` and are not reported twice.

**Sentry.** Every report is also sent to Sentry when a DSN is configured; with
no DSN, Sentry stays off and nothing changes. App: `register()` in
`src/instrumentation.ts` (server and edge, `SENTRY_DSN`) and
`src/instrumentation-client.ts` (browser, `NEXT_PUBLIC_SENTRY_DSN`, loaded as a
separate chunk with Sentry's own global handlers off). Worker:
`Sentry.withSentry` on the entry handler and
`instrumentDurableObjectWithSentry` on `GameSession` (`workers/game/src/index.ts`,
options in `workers/game/src/lib/sentry.ts`). Every Sentry event and breadcrumb
passes `scrubProviderEvent()` (request cookies, headers, body and query string
dropped; user reduced to `id`; strings scrubbed), and `sendDefaultPii` is off.

| Where | Variable | How to set |
|-------|----------|-----------|
| Vercel (Production, Preview) | `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | Project Settings → Environment Variables, then redeploy (the public one is inlined at build time) |
| Game worker | `SENTRY_DSN` | `cd workers/game && npx wrangler secret put SENTRY_DSN` |
| Game worker (optional) | `SENTRY_ENVIRONMENT` | `[vars]` in `wrangler.toml`; defaults to `production` |

Browser stack traces are minified until source maps are uploaded, which needs
`withSentryConfig` and a `SENTRY_AUTH_TOKEN`; that is not set up yet.

**Usage counters.** `/admin/usage` shows the last 30 UTC days of games
started, finished and abandoned, distinct active players per day, end reasons
and lobby modes. The numbers are aggregates over `game_sessions`
(`src/lib/metrics/usage.ts`): the lobby start route writes the row and
`finalizeGameResult` stamps the outcome, so the game path needs no extra
writes. A start that fails worker init deletes its session and is not counted.
