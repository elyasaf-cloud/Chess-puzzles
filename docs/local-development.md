# Local development

Run all commands from the repository root unless stated otherwise.

## First run

1. Install Docker with Compose v2 (check with `docker compose version`).
2. Create your configuration: `cp .env.example .env`, then set `DB_PASSWORD`. `openssl rand -hex 24` generates a good one.
3. Start: `docker compose up --build`
4. Open <http://localhost:8080>. It should show **API: ok**.

Compose starts the containers in order, each waiting until the previous one is healthy: `db` → `backend` → `frontend`.

## Everyday commands

| Goal | Command |
|---|---|
| Start in the background | `docker compose up --build -d` |
| See state and health | `docker compose ps` |
| Follow the backend log | `docker compose logs -f backend` |
| Apply changes to one service | `docker compose up --build -d backend` |
| Stop and keep the data | `docker compose down` |
| Stop and **delete the database** | `docker compose down -v` |
| Open a database prompt | `docker compose exec db sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB"'` |

## Check that it works

```bash
curl http://localhost:8080/healthz       # ok               (Nginx alone)
curl http://localhost:8080/api/health    # {"status":"ok"}  (through Nginx to the backend)
```

To see the failure state, run `docker compose stop backend` and reload the page: it shows **API: unavailable**. Undo it with `docker compose start backend`.

## Backend without Docker

`cd backend && npm ci && npm run dev` recompiles and restarts on every save. The API is then at `http://localhost:3000/api/health`. The website on port 8080 still uses the backend container.

## Database from your own machine

PostgreSQL is not reachable from your machine by default. To connect a database tool, start it with the extra file:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d db
```

It is then at `localhost:5433`, or the `DB_HOST_PORT` you set. Only your computer can connect.

## Troubleshooting

**`required variable DB_PASSWORD is missing a value`**: there is no `.env` file. See step 2 of the first run.

**`port is already allocated` or `address already in use`**: another program uses the port. For 8080, stop that program. For the database, change `DB_HOST_PORT` in `.env`.

**API: unavailable**: check `docker compose ps`, then `docker compose logs backend`.

### Changing the database password

PostgreSQL reads `DB_NAME`, `DB_USER` and `DB_PASSWORD` only when it first creates its volume. After changing them in `.env`, either delete the local data with `docker compose down -v` and start again, or change the password inside PostgreSQL with `ALTER USER`.

## Versions

Every version is pinned exactly, so all machines build the same thing. Upgrades are deliberate changes.

| Component | Version | Why |
|---|---|---|
| Node.js | 26.15.1 | Current LTS |
| PostgreSQL | 18.7 | Available on [Amazon RDS](https://docs.aws.amazon.com/AmazonRDS/latest/PostgreSQLReleaseNotes/postgresql-release-calendar.html), so local and AWS can match |
| Nginx (unprivileged) | 1.30.6 | Stable branch; runs as a non-root user |

npm versions are in each `package.json` and `package-lock.json`. To add a package, run `npm install <name>` in `backend/` or `frontend/` and commit both files.
