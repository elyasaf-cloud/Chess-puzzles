# Backend

The ChessDaily REST API: Node.js, TypeScript and Express.

**Now:** one endpoint, `GET /api/health`, which returns `{"status":"ok"}`. The full planned API is in [docs/api.md](../docs/api.md).

## Files

| File | Purpose |
|---|---|
| `src/server.ts` | Entry point: opens the port and shuts down cleanly |
| `src/app.ts` | Builds the Express app without opening a port, so tests can use it directly |
| `src/modules/` | One folder per feature; currently only `health` |
| `Dockerfile` | Compiles the TypeScript, then builds a small runtime image without the compiler |

## Run

With the whole system, from the repository root: `docker compose up --build`.

On its own, restarting on every saved change (Node.js 24.11 or newer; the image uses 26):

```bash
cd backend
npm ci
npm run dev
curl http://localhost:3000/api/health
```

| Command | What it does |
|---|---|
| `npm run dev` | Compile, run, and restart on changes |
| `npm run typecheck` | Check types without writing files |
| `npm run build` | Compile to `dist/` |
| `npm start` | Run the compiled code |

There are no automated tests yet. Vitest and Testcontainers are set up in Step 2 ([testing strategy](../docs/testing.md)).

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Port the server listens on |
| `NODE_ENV` | `production` (set in the image) | Makes libraries such as Express use production behavior |

## Good to know

- **The health check ignores the database on purpose.** Docker and the AWS load balancer use it to decide whether to replace a container, and replacing the backend cannot fix a database outage.
- **Stopping:** on `SIGTERM` the server finishes running requests and then exits. The container starts `node` directly rather than through npm, so it receives the signal.
- **TypeScript stays on 6.0.x** for now: `typescript-eslint`, planned for Step 2, does not support 7.x yet.
