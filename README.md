# ChessDaily

A daily chess-puzzle website: every day all users get the same nine puzzles (three each of Easy, Medium and Hard) plus the Lichess daily puzzle, and compare results on leaderboards. It is an AWS end-of-onboarding capstone project.

**Status:** Steps 1–2 of 11 are done: local foundation, and the backend foundation (validated configuration, structured logs, error handling, the full database schema created by a migration, automated tests). The site currently shows a landing page that checks its connection to the API. See the [implementation plan](docs/architecture.md#13-implementation-plan).

## Quick start

You need Docker with Compose v2.

```bash
cp .env.example .env          # then set DB_PASSWORD in .env
docker compose up --build
```

Open <http://localhost:8080>. The page should show **API: ok**. Press `Ctrl+C` to stop.

More commands and troubleshooting: [docs/local-development.md](docs/local-development.md).

## How it fits together

```
Browser ──► frontend (Nginx, localhost:8080) ──/api/*──► backend (Express, :3000) ──► db (PostgreSQL, :5432)
            └──────────── network: edge ────────────────────────┘└──── network: data ────┘
```

- **One public door.** The browser talks only to Nginx, which serves the website and forwards `/api/*` to the backend. Page and API share one address, so no CORS setup is needed.
- **The database is isolated.** Nginx and PostgreSQL share no network. Only the backend can reach the database.
- **Same images in AWS.** There, CloudFront and an internal load balancer take over the routing, and Nginx's proxy is switched off by leaving `BACKEND_UPSTREAM` unset.

On startup, a one-off `migrate` container creates or updates the database schema before the backend starts. The backend refuses to run against an outdated schema.

## Repository layout

| Path | Contents |
|---|---|
| [backend/](backend/README.md) | REST API: Node.js, TypeScript, Express |
| [frontend/](frontend/README.md) | Website (HTML, CSS, JavaScript) and its Nginx server |
| [docs/](docs/architecture.md) | Architecture, API, database, testing, local development |
| `docker-compose.yml` | The local environment |
| `docker-compose.dev.yml` | Optional: opens the database port to your machine |
| `.env.example` | Template for your local `.env` |
| `.github/workflows/` | CI: backend checks on every pull request |

The AWS infrastructure (Terraform) will be in `infra/`, written by the project owner.

## Configuration

Values that differ per developer are in `.env`, which is git-ignored. Each one is explained in [.env.example](.env.example). Fixed container settings are in [docker-compose.yml](docker-compose.yml).

## Documentation

- [Architecture](docs/architecture.md): product rules, design and implementation plan
- [REST API](docs/api.md)
- [Database](docs/database.md)
- [Lichess integration](docs/lichess-integration.md)
- [Testing strategy](docs/testing.md)
- [Local development](docs/local-development.md)
- [Microsoft Entra ID setup](docs/auth-entra-setup.md) (App Registration, done by the project owner)

Every pull request that changes `backend/` runs the backend checks in GitHub Actions ([workflow](.github/workflows/backend-checks.yml)).
