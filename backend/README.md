# Backend

The ChessDaily REST API: Node.js, TypeScript, Express, TypeORM and PostgreSQL.

**Now (Step 2):** validated configuration, structured logs, consistent error responses, the complete database schema (created by a migration), and two endpoints: `GET /api/health` and `GET /api/health/ready`. The full planned API is in [docs/api.md](../docs/api.md).

## Files

| Path                    | Purpose                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| `src/server.ts`         | Entry point: config → database → HTTP server; shuts down cleanly on `SIGTERM`               |
| `src/app.ts`            | Builds the Express app from injected dependencies, without opening a port (used by tests)   |
| `src/config/env.ts`     | Reads and validates environment variables; stops with a clear message if any is invalid     |
| `src/logging/logger.ts` | Pino logger: one JSON line per event on stdout; credentials are redacted                    |
| `src/http/`             | Request IDs and request logging, the error format, the 404 and error handlers, `parseInput` |
| `src/db/entities/`      | TypeORM entity classes: one class per table                                                 |
| `src/db/migrations/`    | Versioned schema changes; the only way the schema is changed                                |
| `src/db/data-source.ts` | Database connection settings, entity and migration lists                                    |
| `src/db/migrate.ts`     | Applies pending migrations under a PostgreSQL advisory lock                                 |
| `src/cli/migrate.ts`    | Command that runs the migrations and exits (the `migrate` container)                        |
| `src/modules/`          | One folder per feature; currently only `health`                                             |
| `test/unit/`            | Tests without a database                                                                    |
| `test/integration/`     | Tests against a real, throwaway PostgreSQL (Testcontainers)                                 |
| `Dockerfile`            | Compiles the TypeScript, then builds a small runtime image without the compiler             |

## How a request is handled

1. `httpLogger` gives the request an ID (returned as the `X-Request-Id` header) and logs it when it finishes.
2. `express.json` reads a JSON body of at most 10 kB.
3. The route handler runs. Input is validated with `parseInput(schema, req.body, "body")`, which throws a 400 error listing every invalid field.
4. If nothing matched: 404. If anything threw: the error handler sends the standard body:

```json
{ "error": { "code": "NOT_FOUND", "message": "…", "requestId": "…" } }
```

Errors meant for the client are thrown as `AppError(status, code, message)`. Any other error is treated as a bug: the client gets a generic 500 and the full error goes to the log, under the same request ID.

## Database and migrations

The schema is described in [docs/database.md](../docs/database.md).

- **A migration** is a versioned file that changes the schema (like an Entity Framework migration). TypeORM records applied ones in the `migrations` table and applies only the missing ones.
- **Who runs them:** locally, the one-off `migrate` container, before the backend starts. In AWS, a one-off ECS task with the same image, before each deployment.
- **Safety:** all pending migrations run in one transaction, under a lock so two migrators cannot overlap. The backend refuses to start while migrations are pending.
- **Changing the schema later:** add a new file in `src/db/migrations/` (never edit one that has been applied), add it to `MIGRATIONS` in `data-source.ts`, update the entity classes, and run `npm test`. The schema test fails if the entities and the migrations disagree.

## Run

With the whole system, from the repository root: `docker compose up --build`. Compose runs `db` → `migrate` → `backend` → `frontend`.

On its own (Node.js 24.11 or newer; the image uses 26), with the database from Compose:

```bash
# from the repository root: start PostgreSQL with its port open on your machine, and migrate
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d db migrate

cd backend
npm ci
# DB_PORT must be your DB_HOST_PORT from .env (default 5433). The other values come from ../.env
DB_HOST=127.0.0.1 DB_PORT=5433 npm run dev
curl http://localhost:3000/api/health/ready
```

| Command                    | What it does                                                        |
| -------------------------- | ------------------------------------------------------------------- |
| `npm run dev`              | Compile, run, and restart on changes (reads `../.env`)              |
| `npm run migrate`          | Apply pending migrations (compiled code; run `npm run build` first) |
| `npm test`                 | All tests: unit + integration (Docker must be running)              |
| `npm run test:unit`        | Unit tests only; no Docker needed                                   |
| `npm run test:integration` | Integration tests only                                              |
| `npm run typecheck`        | Check types of the source and the tests                             |
| `npm run lint`             | ESLint: likely bugs, including promises that are never awaited      |
| `npm run format`           | Format all files with Prettier (`format:check` only checks)         |
| `npm run check`            | typecheck + lint + format check + all tests: run before committing  |
| `npm run build`            | Compile `src/` to `dist/`                                           |
| `npm start`                | Run the compiled code                                               |

The testing approach is explained in [docs/testing.md](../docs/testing.md).

## Configuration

Validated at startup by `src/config/env.ts`. In Docker Compose the values are set in [docker-compose.yml](../docker-compose.yml), partly from your `.env`.

| Variable      | Required | Default       | Purpose                                                        |
| ------------- | -------- | ------------- | -------------------------------------------------------------- |
| `PORT`        | no       | `3000`        | HTTP port, 1–65535                                             |
| `NODE_ENV`    | no       | `development` | `development`, `production` (set in the image) or `test`       |
| `LOG_LEVEL`   | no       | `info`        | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent` |
| `DB_HOST`     | yes      |               | PostgreSQL host (`db` inside Compose)                          |
| `DB_PORT`     | no       | `5432`        | PostgreSQL port                                                |
| `DB_NAME`     | yes      |               | Database name                                                  |
| `DB_USER`     | yes      |               | Database user                                                  |
| `DB_PASSWORD` | yes      |               | Database password (secret)                                     |

If any value is invalid, the process prints every problem and exits with code 1, for example:

```
Invalid configuration:
  - PORT must be a whole number
  - DB_PASSWORD is required
```

## Dependencies

All versions are exact (see `package.json`); `.npmrc` makes `npm install` keep it that way.

| Package                                        | Why                                                           |
| ---------------------------------------------- | ------------------------------------------------------------- |
| `express`                                      | HTTP framework                                                |
| `typeorm`, `pg`                                | ORM and PostgreSQL driver                                     |
| `zod`                                          | Validation of configuration and request input                 |
| `pino`, `pino-http`                            | Structured JSON logs; one line per request                    |
| dev: `vitest`, `supertest`                     | Test runner; HTTP requests to the app in memory               |
| dev: `@testcontainers/postgresql`              | Starts a throwaway PostgreSQL in Docker for integration tests |
| dev: `eslint`, `typescript-eslint`, `prettier` | Static checks and formatting                                  |
| dev: `typescript`, `tsc-watch`                 | Compiler; restart on change for `npm run dev`                 |

## Good to know

- **Two health checks.** `/api/health` (liveness) ignores the database on purpose: Docker and the AWS load balancer use it to decide whether to replace a container, and a new container cannot fix a database outage. `/api/health/ready` (readiness) also checks the database and returns 503 when it is down.
- **Startup failures exit with code 1** and one clear log line: invalid configuration, database unreachable, migrations pending. Docker Compose shows it; in AWS, ECS starts a new task.
- **Stopping:** on `SIGTERM` the server finishes running requests, closes the database pool, and exits. The container starts `node` directly rather than through npm, so it receives the signal.
- **Logs never contain the `Authorization` header or cookies** (Pino redaction; covered by a test).
- **TypeScript stays on 6.0.x**: `typescript-eslint` 8.77 supports TypeScript below 6.1.
- **TypeORM decorators** (`@Entity`, `@Column`) work like attributes in C#. Every column states its type explicitly, so TypeScript's `emitDecoratorMetadata` option is not needed.
