# ChessDaily — Application Architecture

**Status:** Approved baseline (Phase 1 – application design), 2026-12-28.
**Scope:** The application and its local Docker environment, and the requirements the application places on AWS. The AWS infrastructure itself (Terraform) is owned by the project owner and is **not** designed here.

Related documents:

| Document | Contents |
|---|---|
| [`api.md`](api.md) | Complete REST API specification |
| [`database.md`](database.md) | PostgreSQL schema, constraints, and DynamoDB Activity Log table |
| [`lichess-integration.md`](lichess-integration.md) | Puzzle database import, daily selection, Lichess daily puzzle |
| [`testing.md`](testing.md) | Testing strategy and tools |
| [`local-development.md`](local-development.md) | Running and troubleshooting the local environment, pinned versions |
| [`auth-entra-setup.md`](auth-entra-setup.md) | Step-by-step Microsoft Entra App Registration setup (done by the project owner) |
| `final-project.docx` | Original assignment (authoritative requirements) |
| `Application_Design_ChessDaily.docx` | Original design v0.1 (Hebrew). **This document supersedes it where they differ** — see §12. |

Further focused documents are created in the implementation step they belong to (so they describe real code, not plans): `logging.md` (Step 3/9), `aws-deployment-requirements.md` (Step 11).

---

## 1. Product rules (agreed)

### Daily puzzles
- Every day all users get the same **3 puzzles per level** — Easy, Medium, Hard — **9 regular puzzles**. The number is configurable (`PUZZLES_PER_LEVEL`).
- In addition, the **Lichess daily puzzle** is shown and is playable (see below). 10 puzzles per day in total.
- The **business day** is defined in the `Asia/Jerusalem` time zone (midnight local time).
- A puzzle is **never used twice** as a regular daily puzzle.
- Levels are defined by Lichess puzzle rating (configurable):

| Level | Rating range |
|---|---|
| Easy | 1000–1399 |
| Medium | 1400–1899 |
| Hard | 1900–2399 |

### Solving
- The board stays hidden (blurred) until the user presses **Start**; the server records the start time at that moment.
- A legal but wrong move counts as a **mistake**; the move is undone and the user keeps trying. Illegal moves are blocked and never count.
- In mate puzzles, **any checkmating move** is accepted (Lichess rule).
- The puzzle is **solved** when all solution moves have been played. **Give up** reveals the solution and counts as failed.
- **One counted attempt** per user per daily puzzle. Reloading/returning resumes the same attempt and the server clock keeps running. After finishing, the user can review the solution; replays never count.
- Time is measured **only by the server** (`finishedAt − startedAt`).
- A puzzle can only be played **on its own business day** (strict; no grace period). An attempt left unfinished on a past day counts as **failed**.
- Solutions, themes and the source game link are revealed only after the user finished the puzzle or after its day ended (themes and the game link give away the solution).

### Lichess daily puzzle
- Fetched by the backend from the Lichess API, stored in PostgreSQL, and served from there.
- Playable with the same server-validated engine, **excluded from personal statistics**, but has **its own leaderboards**.
- Playable while it is the most recent stored Lichess daily puzzle (Lichess rotates on its own schedule, not at our midnight).
- If Lichess is unavailable, the last stored puzzle is shown with its date; if none was ever stored, the card shows "unavailable".

### Leaderboards
Only **solved** attempts on **active** (non-replaced) slots are ranked. Display name = Entra display name.

| Board | "Fewest mistakes" view | "Fastest" view |
|---|---|---|
| Per puzzle (each of the 9 regular + the Lichess daily) | mistakes ↑, time ↑, finished-at ↑ | time ↑, mistakes ↑, finished-at ↑ |
| Overall daily (the 9 regular puzzles; Lichess excluded) | solved count ↓, total mistakes ↑, total time ↑ | solved count ↓, total time ↑, total mistakes ↑ |

Each board returns the top 50 plus the current user's own row.

### Personal statistics
Counted over regular, active slots the user started:
- Attempted, solved, gave up, unfinished-from-past-days (= failed); success rate = solved ÷ (solved + gave up + past unfinished).
- Average mistakes, average time, best time (solved only).
- All of the above per level.
- Current and longest **streak**: consecutive business days with ≥ 1 regular puzzle solved (the current streak survives until today ends).
- Recent history: last 30 days, one row per puzzle.

### Admin
- An Admin can replace one of **today's** regular puzzles **randomly only**: the system picks an unused puzzle from the same level. No reason is required.
- The replaced puzzle **disappears from the site everywhere** (puzzle lists, leaderboards, statistics, history). Its rows remain in the database for audit, and the replacement is written to the Activity Log.
- The Lichess daily puzzle cannot be replaced.
- Replacement is **concurrency-safe**: daily set creation and replacements for a date are serialized by one PostgreSQL advisory lock. Two admins can never put the same puzzle into two slots, or replace the same slot twice. See [`database.md`](database.md#concurrency-model-one-rule-for-everything-that-changes-a-days-set).

### Access
- Only the landing page and `/api/health*` are public. Everything else requires sign-in.
- UI language: English.

---

## 2. High-level architecture

### Local (Docker Compose)

```
 Browser ── http://localhost:8080 ──►┌──────────────────────────── network: edge ─┐
    │                                │  frontend  (Nginx, :8080)                  │
    │  MSAL sign-in (internet)       │   • serves built HTML/CSS/JS               │
    ▼                                │   • /config.json generated from env vars   │
 Microsoft Entra ID                  │   • /api/*  ── reverse proxy ──► backend   │
    ▲                                └───────────────────────────────┬────────────┘
    │ token-signing keys (internet)                                  │
    │                                ┌──────────────────────────── network: data ─┐
    └────────────────────────────────┤  backend  (Node.js/Express, :3000)         │
         lichess.org API (internet) ◄┤   • validates tokens, enforces roles       │
                                     │   • in-process scheduler                   │
                                     │   • Pino → stdout; ActivityLogger → console│
                                     │              │                             │
                                     │  db  (PostgreSQL, :5432, volume: pgdata)   │
                                     └────────────────────────────────────────────┘
 One-off containers (same backend image): migrate (schema migrations), import (puzzle data)
```

- The browser only ever talks to Nginx (one origin → no CORS). Nginx acts as a **reverse proxy**: requests under `/api/` are forwarded to `backend:3000` inside the Docker network and the response is returned to the browser.
- The backend is not published to the host. PostgreSQL is only on the `data` network, so Nginx cannot reach it (the local equivalent of security-group isolation).

### AWS (target direction; the project owner designs and implements it in Terraform)

```
User ─HTTPS─► CloudFront (+WAF) ─VPC origin─► internal ALB
                                               ├─ /api/*  → backend ECS service ─► RDS for PostgreSQL
                                               │                                ├─► DynamoDB (VPC endpoint)
                                               │                                └─► TGW → egress VPC → Entra ID, lichess.org
                                               └─ /*      → frontend ECS service (Nginx; proxy disabled)
```

The **same container images** run locally and in AWS; only environment variables differ. In AWS the ALB does the path routing that Nginx's proxy does locally.

---

## 3. Repository structure

```
Chess-puzzles/
├── README.md                  # overview, quick start, links to all docs
├── CLAUDE.md                  # working rules for the AI assistant
├── .gitignore  .npmrc(s)  .env.example (every variable commented)
├── docker-compose.yml         # db, migrate, backend, frontend (+ "tools" profile: import)
├── docker-compose.dev.yml     # optional override: publishes the db port on 127.0.0.1
├── docs/                      # this document and the focused docs listed above
├── frontend/
│   ├── README.md  Dockerfile  package.json  build.mjs (esbuild)
│   ├── nginx/                 # default.conf; start scripts: /api/ proxy on/off, config.json (Step 3)
│   ├── public/                # index.html, favicon, static assets
│   └── src/
│       ├── main.js  router.js  config.js
│       ├── auth/msal.js       # sign-in, token acquisition, roles
│       ├── api/client.js      # fetch wrapper: adds token, maps errors to ApiError
│       ├── pages/             # landing, today, puzzle, leaderboard, stats, admin, notFound
│       ├── components/        # board (cm-chessboard wrapper), puzzleCard, leaderboardTable,
│       │                      # statTiles, timer, toast, spinner, navbar
│       └── styles/main.css    # CSS variables, light/dark
├── backend/
│   ├── README.md  Dockerfile  package.json  tsconfig(.build).json  vitest.config.ts  eslint.config.js
│   ├── src/
│   │   ├── server.ts          # entry: config → DB → HTTP server → scheduler → graceful shutdown
│   │   ├── app.ts             # builds the Express app (dependencies injected; used by tests)
│   │   ├── config/env.ts      # zod schema; refuses to start on invalid config
│   │   ├── db/                # data-source.ts, migrate.ts (advisory lock), entities/, migrations/
│   │   ├── http/              # errors, errorHandler, validate (parseInput with zod), httpLogger (request IDs)
│   │   ├── auth/              # tokenVerifier, authenticate, requireRole
│   │   ├── logging/logger.ts  # Pino
│   │   ├── activity/          # ActivityLogger interface + Console and DynamoDB implementations
│   │   ├── modules/           # one folder per feature: routes → service → data access
│   │   │   └── users/ daily/ attempts/ leaderboards/ stats/ lichess/ admin/ health/
│   │   ├── domain/            # pure logic: moveChecker, businessDate, difficulty, clock
│   │   ├── jobs/scheduler.ts
│   │   └── cli/               # migrate (Step 2), import-puzzles, select-daily
│   └── test/                  # unit/, integration/, helpers/, fixtures/ (sample puzzle CSV)
└── infra/                     # owned by the project owner (Terraform) — not created by the assistant
```

Design choices:
- **Feature folders** keep everything about one feature together. Inside a feature: *routes* (HTTP only), *service* (business rules), *data access* (TypeORM repositories / query builder). No extra generic repository layer — TypeORM's `Repository<T>` already is one.
- **No shared types package.** The frontend is plain JavaScript; [`api.md`](api.md) is the contract and backend integration tests verify it.
- **Pure domain logic** (`domain/`) has no database or HTTP dependencies, which makes it easy to unit-test.

---

## 4. Frontend architecture

**Stack:** HTML, CSS, vanilla JavaScript (ES modules), one small **esbuild** bundling step inside the frontend Docker build (needed mainly for `@azure/msal-browser`, distributed via npm). Served by Nginx.

**Libraries:**

| Library | Purpose | License | Why |
|---|---|---|---|
| `cm-chessboard` | Board rendering and drag/drop | MIT | Vanilla ES modules, SVG, maintained, markers/arrows |
| `chess.js` | Move legality, SAN conversion, promotion | BSD-2 | De-facto standard; also used by the backend |
| `@azure/msal-browser` | Entra ID sign-in, tokens | MIT | Official Microsoft library |

Rejected: `chessground` (GPL-3.0, usually needs a bundler setup), `chessboard.js` (requires jQuery, unmaintained).

### Pages (History-API routing; Nginx falls back to `index.html`)

| Path | Access | Content |
|---|---|---|
| `/` | public | Landing page + "Sign in with Microsoft"; signed-in users go to `/today` |
| `/today` | User | Easy / Medium / Hard columns (3 cards each) + Lichess daily card; status per card |
| `/puzzle/:dailyPuzzleId` | User | Puzzle player (below) |
| `/puzzle/:dailyPuzzleId/leaderboard` | User | Per-puzzle leaderboard, two tabs, "your rank" |
| `/leaderboard?date=` | User | Overall daily leaderboard, two tabs |
| `/stats` | User | Personal statistics and recent history |
| `/admin` | Admin role | Today's 9 slots, each with "Replace randomly" (with confirmation) |

The Admin nav link is shown only to admins — a convenience only; the backend enforces the role.

### Puzzle player flow
1. Before start: level, rating, side to move; board blurred; **Start** button.
2. Start → `POST /api/daily-puzzles/:id/attempts`. The response contains the position and the opponent's first move, which is animated.
3. Each user move: chess.js blocks illegal moves (promotion picker included) → `POST /api/attempts/:id/moves` → `correct` (animate opponent reply) / `incorrect` (undo, mistakes +1) / `solved` (result panel).
4. The timer is display-only, computed from server `startedAt` and `serverNow` (immune to a wrong client clock).
5. After finishing (or giving up): solution step-through in SAN, themes, link to the original Lichess game.

### Cross-cutting
- **Authentication:** MSAL, Authorization Code flow with PKCE (no client secret), redirect flow, cache in `sessionStorage`. One App Registration serves as both the SPA and the API ([setup guide](auth-entra-setup.md)). Sign-in requests `openid profile api://<clientId>/access_as_user`; the `profile` scope is required for the `name`, `oid` and `tid` claims. `api/client.js` calls `acquireTokenSilent` for scope `api://<clientId>/access_as_user` and sends `Authorization: Bearer`; on interaction-required errors it falls back to a redirect. After sign-in the app calls `POST /api/me/login-event` once.
- **State:** no framework or global store. A small `session` module holds the current user and roles; each page loads its own data.
- **Loading/error states:** every page renders loading → error (with Retry) or content. `ApiError` maps 401 → sign in again, 403 → "Admins only", 409 → refresh the puzzle state, 5xx → toast.
- **Security:** user-provided text (display names) is always inserted with `textContent`, never as HTML (XSS). Nginx sends a strict Content-Security-Policy (own scripts only; Entra login endpoints allowed).
- **Runtime configuration:** at container start, Nginx's entrypoint writes `/config.json` (tenant ID, client ID, API scope — not secrets) from environment variables, so one image works in every environment.

---

## 5. Backend architecture

**Stack:** Node.js (current LTS), TypeScript (strict), Express, TypeORM, PostgreSQL.

**Additional runtime dependencies** (each justified; exact pinned versions are in `backend/package.json`; the ones added so far are listed in [`local-development.md`](local-development.md#versions)):

| Dependency | Why |
|---|---|
| `typeorm` + `pg` | The agreed ORM (1.x) and the PostgreSQL driver it uses |
| `zod` | One simple tool for validating environment configuration and request input |
| `jose` | Access-token (JWT) verification with remote key-set caching; maintained, no transitive deps (`passport-azure-ad` is deprecated) |
| `chess.js` | Move legality and checkmate detection on the server |
| `pino`, `pino-http` | Structured JSON application logs |
| `csv-parse` | Streaming parser for the Lichess CSV import |
| `@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb` | Only inside the DynamoDB `ActivityLogger` adapter |

### Request pipeline
`pino-http` (generates the request ID, returns it as `X-Request-Id`, logs one line per request with the Authorization header redacted) → `express.json` (10 kB limit) → route → `authenticate` → `requireRole('Admin')` (admin routes) → handler, which validates its input with `parseInput(zodSchema, req.body, "body")` → service → database → 404 handler → central error handler.

Input is validated by calling `parseInput` inside the handler rather than by a middleware: in Express 5 `req.query` is read-only, and calling it in the handler gives the parsed value its exact TypeScript type.

### Authentication (who are you?) → 401 on failure
`jose` verifies the access token against the tenant's published signing keys (fetched over the internet and cached). Checks: signature, `exp`/`nbf`, issuer `https://login.microsoftonline.com/<tenantId>/v2.0`, audience = API client ID, `tid` = ClickIDF tenant, scope `access_as_user`. Identity = `oid`; display name = `name`; roles = `roles`.

The token verifier is **injected** into the app: production uses Entra's key set; tests inject a locally generated key. There is no "test mode" switch in production code.

### Authorization (what may you do?) → 403 on failure
- `requireRole('Admin')` on admin routes; the role comes from the Entra App Role `Admin` in the token's `roles` claim.
- Attempt endpoints also enforce **ownership**; another user's attempt returns 404 (does not reveal that it exists).
- Roles are **not stored** in the database — the token is the only source, so removing a role in Entra takes effect at the next token.

### Users
A user row is created/updated (display name, last seen) when the user is first seen and on each login event.

### Gameplay engine (`domain/moveChecker.ts`)
- A move is correct if it equals the expected solution move **or** it delivers checkmate.
- Illegal moves → 422, not counted.
- Double submission protection: the client sends `expectedPly`; the server locks the attempt row (`SELECT … FOR UPDATE`) and returns 409 if it does not match.
- Server timing uses an injectable `Clock` so tests can control time.

### Statistics and leaderboards
Computed on demand with SQL (window function `RANK()`) over `puzzle_attempts`. Data volume (≈10 attempts per user per day) is small; no summary/cache tables.

### Background jobs (`jobs/scheduler.ts`)
A simple in-process timer (every 5 minutes; no cron library):
- `ensureTodaysSet()` — returns immediately if today's set exists; otherwise takes a PostgreSQL **advisory lock** (so only one backend instance works), re-checks, and inserts the set in one transaction. Unique constraints are the safety net. Also called lazily on the first `/today` request of the day.
- `ensureLichessDaily()` — at most hourly, fetches the Lichess daily puzzle if a new one is not stored yet. It runs under its own advisory lock, so only one instance calls Lichess at a time, as the Lichess API rules require.

Safe with multiple backend instances; no EventBridge or extra AWS resources required.

### Activity logging
`ActivityLogger` interface with one method `log(event)`; `ConsoleActivityLogger` (local) and `DynamoDbActivityLogger` (AWS), selected by `ACTIVITY_LOGGER`. Writes are fire-and-forget: a failure is logged by Pino but never fails the user's request (PostgreSQL is the source of truth). Events and table design: [`database.md`](database.md#dynamodb-activity-log).

### Errors
One response shape for all errors: `{ "error": { "code", "message", "details?", "requestId" } }`. Unexpected errors → 500 with no stack trace in the response (details go to Pino).

### Shutdown
On `SIGTERM` (sent by Docker/ECS): stop the scheduler, stop accepting connections, finish in-flight requests, close the database pool.

---

## 6. API

See [`api.md`](api.md).

## 7. Data model

See [`database.md`](database.md).

## 8. Lichess integration

See [`lichess-integration.md`](lichess-integration.md).

---

## 9. Docker and Docker Compose

### Services

| Service | Image / build | Networks | Published ports | Health check | Depends on |
|---|---|---|---|---|---|
| `db` | PostgreSQL (pinned, same major version as RDS) | data | none (optional `127.0.0.1:5433` via `docker-compose.dev.yml`) | `pg_isready` | — |
| `migrate` | backend image, runs `node dist/cli/migrate.js`, then exits | data | — | exit code 0 | `db` healthy |
| `backend` | `backend/Dockerfile` | data, edge | none | `GET /api/health` | `migrate` completed successfully |
| `frontend` | `frontend/Dockerfile` | edge | `127.0.0.1:8080:8080` | `GET /healthz` | `backend` healthy |
| `import` | backend image, runs the import CLI, profile `tools` (only on demand) | data | — | — | `db` healthy |

Volumes: `pgdata` (named; database survives `docker compose down`), `./data → /data` read-only for the import file (git-ignored).

### What `migrate` and `import` are
- **Migrations** are versioned files in the repository describing schema changes (comparable to Entity Framework migrations). TypeORM records applied migrations in a `migrations` table and the migrate command applies only the missing ones, in order, in one transaction. Schema auto-sync is never used.
- The migrate command first takes a PostgreSQL **advisory lock**, so two migrators started at the same moment (e.g. overlapping deployments) run one after the other; TypeORM does not prevent this by itself.
- The backend **refuses to start** if migrations are pending, so code never runs against an older schema.
- `migrate` and `import` are **not long-running services**; they reuse the backend image to run one command and exit.
- First local run: `db` starts → `migrate` creates the tables → (once) `import` loads puzzles → `backend` creates today's set.
- The import is separate from migrations because migrations manage **schema** (fast, deterministic), while the import loads a large amount of **data**.
- A small sample CSV (~1,000 puzzles, CC0) is committed for tests and quick local starts.

### In AWS (requirement, implemented by the project owner)
- Migrations run as a **one-off ECS task** (backend image, command override) in the private subnets, from the deployment pipeline, **before** the backend service is updated; a failed migration stops the deployment. Migrations do not run at application start (several instances would race).
- The import runs as a one-off ECS task, triggered manually, reading the file via the egress path or from S3.

### Dockerfiles
- **Backend:** multi-stage (install deps → `tsc` build → runtime image with production deps only), `npm ci`, non-root `node` user, `CMD ["node", "dist/server.js"]` (not `npm`, so signals reach Node).
- **Frontend:** multi-stage (Node stage runs esbuild → `nginx-unprivileged` runtime, non-root, port 8080). The entrypoint writes `config.json` and includes the `/api/` proxy block only when `BACKEND_UPSTREAM` is set. Security headers; long cache for hashed assets; no cache for `index.html` and `config.json`.

### Version pinning (agreed rule)
- npm dependencies use **exact versions** (`save-exact=true`), `package-lock.json` is committed, Dockerfiles use `npm ci`.
- Base images use full version tags (optionally digests). No `latest`.
- Upgrades are deliberate changes.

### Configuration
One root `.env` (git-ignored) created from `.env.example`, where **every variable has a comment** (purpose, example, whether it is secret). It holds only values that a developer may need to change, and each step adds the variables it introduces. Fixed container wiring (`PORT`, `BACKEND_UPSTREAM`) is set in `docker-compose.yml`.

| Variable | Used by | Purpose |
|---|---|---|
| `NODE_ENV`, `PORT`, `LOG_LEVEL` | backend | Runtime basics |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL` | backend, db | Database connection (password is secret) |
| `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_ADMIN_ROLE` (default `Admin`) | backend | Token validation (issuer and audience are derived from the IDs; the required scope is `access_as_user`) and role name |
| `BUSINESS_TIMEZONE`, `PUZZLES_PER_LEVEL`, `LEVEL_EASY`, `LEVEL_MEDIUM`, `LEVEL_HARD`, `SCHEDULER_ENABLED` | backend | Product rules |
| `ACTIVITY_LOGGER`, `ACTIVITY_TABLE_NAME`, `AWS_REGION` | backend | Activity log target |
| `LICHESS_BASE_URL`, `LICHESS_USER_AGENT` | backend | Lichess API; the User-Agent header Lichess requires (app name + site URL or contact) |
| `TRUST_PROXY` | backend | Express reads the client IP from `X-Forwarded-For` behind Nginx/ALB/CloudFront |
| `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `BACKEND_UPSTREAM` | frontend | IDs written to `config.json` (the API scope is derived as `api://<client-id>/access_as_user`); proxy target (local only) |

### Developer workflow
`cp .env.example .env` → fill in Entra values → `docker compose up --build` → http://localhost:8080. Logs: `docker compose logs -f backend`. For fast backend iteration: `npm run dev` (watch mode) against the Compose database.

---

## 10. Testing

See [`testing.md`](testing.md). Summary: Vitest unit tests for pure logic; Vitest + Supertest + Testcontainers (throwaway real PostgreSQL) integration/API tests with locally signed test tokens; a few Playwright smoke tests; tests are written together with each feature.

---

## 11. AWS compatibility requirements

Requirements the application places on the infrastructure (the project owner designs and implements it):

| Area | Requirement |
|---|---|
| ECS Fargate | Two services (frontend, backend). Images are stateless, non-root, handle SIGTERM. Backend is safe with multiple instances. |
| Health checks | Frontend target group: `GET /healthz` on 8080. Backend target group: `GET /api/health` on 3000. |
| ALB | `/api/*` → backend, everything else → frontend. |
| CloudFront | Only public entry point; HTTPS only for viewers. `/api/*`: no caching, all HTTP methods, **forward the `Authorization` header** and query strings (CloudFront drops `Authorization` by default). Static paths cacheable. |
| Migrations | One-off ECS task before each backend deployment. |
| RDS for PostgreSQL | TLS (`DB_SSL=true`, RDS CA bundle in the image). Password from Secrets Manager injected via ECS `secrets` (fetched by the **task execution role**). |
| DynamoDB | `ACTIVITY_LOGGER=dynamodb`, table name via env. **Task role**: `dynamodb:PutItem` on that table only. |
| Egress | Backend only: `login.microsoftonline.com` (token-signing keys) and `lichess.org`, via TGW → dedicated egress VPC. Frontend needs no egress; browsers talk to Entra directly. |
| VPC endpoints | Useful for the app: DynamoDB (gateway), S3 (gateway; ECR layers), ECR API + DKR, CloudWatch Logs, Secrets Manager (assignment requires ≥ 2). |
| CloudWatch | Pino JSON to stdout → `awslogs` log driver. No CloudWatch SDK in the app. |
| Entra redirect URIs | `http://localhost:8080` and `https://<distribution>.cloudfront.net`. |
| Cost | No EventBridge, Lambda, or cache cluster required by the application. |

---

## 12. Changes relative to the original design (v0.1)

| Topic | v0.1 | Now |
|---|---|---|
| Puzzles per day | 5 per level (15) | **3 per level (9)** + playable Lichess daily (configurable) |
| Lichess daily puzzle | Display, cached | Playable, own leaderboards, excluded from statistics |
| `DailyLichessPuzzle` entity | Separate entity | A `daily_puzzles` row with `kind = LICHESS_DAILY` (one engine, one leaderboard query) |
| `UserStatistics` table | Optional | Dropped; statistics computed with SQL |
| Admin replacement | Replace with another puzzle | **Random only**, today only, no reason; old puzzle disappears everywhere |
| Daily job | EventBridge Scheduler + ECS task considered | In-process scheduler + lazy creation, safe for multiple instances |
| API paths | Keyed by puzzle ID | Keyed by daily slot; `finish` endpoint removed (finishing is automatic) |
| Overall daily leaderboard | — | Added |
| Business time zone | Open | `Asia/Jerusalem` |

## 13. Implementation plan

Each step ends with working, verifiable behavior, its tests, and updated docs. **Progress:** Steps 1 and 2 are done; Step 3 is next.

| Step | Content | Verification |
|---|---|---|
| 1. Local foundation | Root files, backend/frontend skeletons (pinned deps), Nginx proxy, Compose (`db`, `backend`, `frontend`), health checks | `docker compose up` → page at localhost:8080 shows "API: ok" through the proxy |
| 2. Backend foundation | Config validation, Pino, error handling, TypeORM, first migration (all tables), `migrate` container, Vitest + Testcontainers, first tests | `npm test` passes; tables exist |
| 3. Entra authentication | Backend token validation + roles, MSAL sign-in, `/api/me`, login event, console `ActivityLogger`, Entra setup guide | Sign in with a Click account; 401/403 tests |
| 4. Puzzles and daily set | Importer + sample data, daily selection, scheduler, Today page | 9 puzzles shown; idempotent generation |
| 5. Gameplay | Attempts, moves, give up, puzzle page with board | Solve a puzzle; server-side time recorded |
| 6. Leaderboards and statistics | Endpoints and pages | Ranking rules verified by tests |
| 7. Admin | Random replacement, Admin page | Non-admin → 403; old puzzle disappears |
| 8. Lichess daily | API client (format verified against official docs), refresh, fallback, leaderboard | Works when Lichess is unreachable |
| 9. DynamoDB adapter | `DynamoDbActivityLogger`, logging polish | Test against DynamoDB Local (decided then) |
| 10. Hardening | Security review, Playwright smoke tests, docs pass, full local run | Checklist |
| 11. AWS handoff | `aws-deployment-requirements.md`; Terraform review | — |

Entra authentication is deliberately placed early (Step 3) so every feature is built on real identity, with no temporary "fake user" shortcut to remove later.

## 14. Open verifications (not decisions)

- Lichess API: **verified** on 2026-12-28 against the official OpenAPI spec and a real response. See [`lichess-integration.md`](lichess-integration.md#api-contract-verified-2026-12-28). Still undocumented by Lichess: the daily rotation time, which is handled by hourly polling. Re-check the spec version when implementing Step 8.
- `name` claim in v2 access tokens: **resolved**. It is present when the sign-in requests the `profile` scope (Microsoft Learn, access token claims reference). Also: new registrations issue v1 tokens unless the manifest sets `api.requestedAccessTokenVersion = 2`; this is a required step in [`auth-entra-setup.md`](auth-entra-setup.md).
- Exact versions: **chosen in Step 1** for Node.js, PostgreSQL and Nginx, see [`local-development.md`](local-development.md#versions). The RDS instance should use PostgreSQL 18. Backend libraries (TypeORM 1.1, zod 4, Pino 10, Vitest 5, …) — **chosen in Step 2**.
