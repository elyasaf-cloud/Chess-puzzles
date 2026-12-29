# Local development

Run all commands from the repository root unless stated otherwise.

## First run

1. Install Docker with Compose v2 (check with `docker compose version`).
2. Create your configuration: `cp .env.example .env`, then set `DB_PASSWORD`. `openssl rand -hex 24` generates a good one.
3. Start: `docker compose up --build`
4. Open <http://localhost:8080>. It should show **API: ok**.

Compose starts the containers in order: `db` (waits until healthy) → `migrate` (applies database migrations, then exits; must succeed) → `backend` (waits until healthy) → `frontend`. In `docker compose ps -a`, `migrate` shows as **Exited (0)**: that is expected.

## Everyday commands

| Goal | Command |
|---|---|
| Start in the background | `docker compose up --build -d` |
| See state and health | `docker compose ps` |
| Follow the backend log | `docker compose logs -f backend` |
| See what the last migration run did | `docker compose logs migrate` |
| Run the migrations again | `docker compose run --rm migrate` |
| Apply changes to one service | `docker compose up --build -d backend` |
| Stop and keep the data | `docker compose down` |
| Stop and **delete the database** | `docker compose down -v` |
| Open a database prompt | `docker compose exec db sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB"'` |
| List the tables | add `-c '\dt'` to the command above |
| Run the backend tests | `cd backend && npm test` (needs Docker; see [testing](testing.md)) |

## Check that it works

```bash
curl http://localhost:8080/healthz       # ok               (Nginx alone)
curl http://localhost:8080/api/health    # {"status":"ok"}  (through Nginx to the backend)
curl http://localhost:8080/api/health/ready   # {"status":"ok","db":"up"}  (backend can reach PostgreSQL)
```

Error responses have one format and every response has an `X-Request-Id` header. Search the backend log for that ID to find what happened:

```bash
curl -i http://localhost:8080/api/nope    # 404 {"error":{"code":"NOT_FOUND",...,"requestId":"..."}}
```

To see the failure state, run `docker compose stop backend` and reload the page: it shows **API: unavailable**. Undo it with `docker compose start backend`.

## Backend without Docker

`npm run dev` recompiles and restarts on every save. It needs the database from Compose, with its port open on your machine:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d db migrate
cd backend && npm ci
DB_HOST=127.0.0.1 DB_PORT=5432 npm run dev     # DB_PORT = your DB_HOST_PORT from .env
```

The other settings (database name, user, password, log level) are read from `../.env`. The API is then at `http://localhost:3000/api/health/ready`. The website on port 8080 still uses the backend container.

## Whole system with database access from your machine

PostgreSQL is not reachable from your machine by default. To start everything (frontend, backend, migrations, database) **and** publish the database port, add the override file:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build -d
```

The site is at <http://localhost:8080>. Point your database tool at:

| Setting | Value |
|---|---|
| Host | `localhost` |
| Port | `DB_HOST_PORT` from `.env` (5432 if unset) |
| Database, user, password | `DB_NAME`, `DB_USER`, `DB_PASSWORD` from `.env` |

Only your computer can connect. Keep using both `-f` files for later `up` commands: a plain `docker compose up` recreates `db` without the published port.

If another PostgreSQL already uses port 5432 on your machine, set `DB_HOST_PORT=5433` in `.env`.

## Check that the database volume exists

The data lives in a Docker named volume, `chessdaily_pgdata` (project name `chessdaily` + volume name `pgdata`). It is created the first time `db` starts.

```bash
docker volume ls --filter name=chessdaily   # lists chessdaily_pgdata
docker volume inspect chessdaily_pgdata     # creation time and location (Mountpoint)
```

The `Mountpoint` directory is managed by Docker and normally readable only by root (with Docker Desktop it is inside Docker's virtual machine). Look at the data through `psql` or your database tool, not through the files.

The volume survives `docker compose down`. `docker compose down -v` deletes it, together with all the data.

## Troubleshooting

**`required variable DB_PASSWORD is missing a value`**: there is no `.env` file. See step 2 of the first run.

**`port is already allocated` or `address already in use`**: another program uses the port. For 8080, stop that program. For the database, change `DB_HOST_PORT` in `.env`.

**API: unavailable**: check `docker compose ps`, then `docker compose logs backend`.

**`service "migrate" didn't complete successfully`**: the migration failed, so the backend was not started. `docker compose logs migrate` shows why. Nothing was applied (all migrations run in one transaction).

**`The database schema is not up to date`** (backend log): migrations are pending. Run `docker compose run --rm migrate`, or `docker compose up` (which runs them first).

**`Invalid configuration: ...`**: a setting is missing or invalid; the message names each one. Values are never printed, because some are secrets.

**`Cannot connect to the database ... ECONNREFUSED`** with `npm run dev`: PostgreSQL is not published on that port. Check `DB_PORT` against your `DB_HOST_PORT` and that you started `db` with `docker-compose.dev.yml`.

### Changing the database password

PostgreSQL reads `DB_NAME`, `DB_USER` and `DB_PASSWORD` only when it first creates its volume. After changing them in `.env`, either delete the local data with `docker compose down -v` and start again, or change the password inside PostgreSQL with `ALTER USER`.

## Versions

Every version is pinned exactly, so all machines build the same thing. Upgrades are deliberate changes.

| Component | Version | Why |
|---|---|---|
| Node.js | 26.15.1 | Current LTS |
| PostgreSQL | 18.7 | Available on [Amazon RDS](https://docs.aws.amazon.com/AmazonRDS/latest/PostgreSQLReleaseNotes/postgresql-release-calendar.html), so local and AWS can match |
| Nginx (unprivileged) | 1.30.6 | Stable branch; runs as a non-root user |
| TypeScript | 6.0.3 | Newest version that `typescript-eslint` supports (below 6.1) |
| Express | 5.3.0 | Forwards errors from async handlers to the error handler |
| TypeORM / pg | 1.1.4 / 8.23.1 | Current ORM major version (1.x) and its PostgreSQL driver |
| zod | 4.6.7 | Configuration and input validation |
| Pino / pino-http | 10.4.0 / 11.0.0 | Structured logs |
| Vitest / Supertest | 5.1.2 / 7.3.2 | Tests |
| Testcontainers | 12.2.4 | Throwaway PostgreSQL for integration tests (same image as Compose) |
| ESLint / typescript-eslint / Prettier | 10.17.0 / 8.77.0 / 3.10.3 | Static checks and formatting |

npm versions are in each `package.json` and `package-lock.json`. To add a package, run `npm install <name>` in `backend/` or `frontend/` and commit both files.
