# ChessDaily — Testing Strategy

**Status:** Approved design baseline. Tests are written **together with each feature** (not in a separate phase at the end). Moving to AWS does not change the application code — only configuration and the `ActivityLogger` adapter differ — so tests written locally remain valid.

## Layers

| Layer | Tools | What it covers | Introduced |
|---|---|---|---|
| Static checks | TypeScript (strict), ESLint, Prettier | Type errors, bad patterns, consistent formatting | Step 1–2 |
| Unit | Vitest | Pure logic without DB/HTTP: move checker (correct, wrong, alternative checkmate, promotion, illegal), business date (midnight, DST), level ranges, CSV row filter, config validation (e.g. `PORT` must be an integer 1–65535, so an invalid port fails with a clear message instead of a crash in `listen()`), role check | Step 2 onward |
| Integration / API | Vitest + Supertest + Testcontainers (real PostgreSQL) | Real HTTP requests to the real Express app with a throwaway database and the real migrations | Step 2 onward |
| End-to-end smoke | Playwright | Through Nginx: landing page loads, `/api/health` through the proxy, static assets and CSP | Step 10 |
| Manual checklist | — | Real Entra sign-in and full user flows in the browser | Step 3 onward |

## Why these tools
- **Vitest:** runs TypeScript directly (no `ts-jest` configuration), fast, Jest-compatible API.
- **Supertest:** sends HTTP requests to the Express app in memory, without starting a network server.
- **Real PostgreSQL instead of mocks or SQLite:** correctness depends on partial unique indexes, row locks, advisory locks and window functions, which only PostgreSQL reproduces faithfully.
- **Testcontainers:** the test code itself asks Docker to start a temporary PostgreSQL container on a random port, runs the migrations, and removes the container afterwards. It is completely separate from the Compose database (dev data is never touched) and needs no Compose file. Requirement: Docker running.

## Authentication in tests (no Entra involved)
The backend never asks Entra whether a token is valid — it verifies the token's **signature** with Entra's public key and then checks the claims. Tests use this:
1. At test start, a key pair is generated.
2. A helper signs tokens with the private key, containing the claims a test needs (`oid`, `tid`, `aud`, `scp`, `roles`, `exp`).
3. The test builds the app with a token verifier that trusts the test public key (the verifier is injected into `createApp`). Production always injects the Entra key-set verifier; there is no "test mode" flag in production code.

```ts
const userToken  = await makeToken({ oid: "u1", roles: [] });
const adminToken = await makeToken({ oid: "a1", roles: ["Admin"] });
// replace with userToken → 403; with adminToken → 200
// expired token, wrong tenant, wrong audience, missing scope → 401
```

The real App Registration configuration is verified manually by signing in.

## Other test doubles
- **Clock:** services receive a `Clock`; tests use a fixed/advanceable clock to test timing and day boundaries.
- **Lichess:** tests inject a fake `LichessClient` (success, timeout, 429, invalid payload).
- **ActivityLogger:** an in-memory implementation lets tests assert which events were logged.
- **Data:** the committed ~1,000-puzzle sample CSV.

## Required test cases

These are mandatory when the corresponding step is implemented.

**Concurrent admin replacement (Step 7)**: integration tests against real PostgreSQL. The requests are sent in parallel with `Promise.all`, and the connection pool is large enough for them to really overlap.
- Two simultaneous replacements of the **same** slot: exactly one `200`, the other `409 ALREADY_REPLACED`. Exactly one `ACTIVE` row remains for that date, level and position.
- Simultaneous replacements of **all slots of one level**: all succeed. All new puzzles are distinct and never used before, and the uniqueness constraints hold.
- A replacement running at the same time as daily set creation: no duplicate slots.
- Starting an attempt or submitting a move on a replaced slot returns `404`. The old slot's attempts are excluded from leaderboards and statistics, and the attempt rows still exist.
- No candidates left: `503 NO_CANDIDATES`. A unique violation becomes `409 CONFLICT`, never `500`.
- A non-admin gets `403`.

**Lichess daily puzzle (Step 8)**: `LichessClient` is tested against a local HTTP stub server (real timeouts and status codes). The refresh service is tested with a fake client.
- **Success:** the fixture captured from the real API response (puzzle `BvqPG`) is normalized to the expected `fen` and `moves` and stored as a `LICHESS_DAILY` slot.
- **Timeout:** no data stored, `warn` logged, retried on the next run.
- **429:** no further request for at least 60 seconds.
- **Non-200 / network error:** treated as a failure, nothing stored.
- **Invalid payload:** nothing stored. Cases: missing required field, unparsable PGN, `initialPly` out of range, `lastMove` or `fen` disagreeing with the replayed PGN, illegal solution move.
- **Unchanged ID:** no new slot.
- **Fallback:** after a failed refresh, `GET /api/daily-puzzles` returns the latest stored Lichess daily with `lichessDailyIsCurrent = false`, or `null` if none was ever stored.
- **One request at a time:** two concurrent refreshes cause a single upstream call.

## Integration test scope (grows per step)
401/403 and ownership; start/resume; correct/incorrect/illegal moves; alternative checkmate; `STALE_PLY`; solve and give up; one attempt per user; server-side duration; `DAY_CLOSED`; leaderboard ordering and tie-breaks; statistics (including past unfinished = failed, replaced slots excluded); idempotent and concurrent daily generation; random replacement; Lichess fallback.

## Commands (defined in Step 2)
- `npm test` — unit + integration
- `npm run test:unit` — unit only (no Docker needed)
- `npm run lint`, `npm run typecheck`

## CI
A GitHub Actions workflow that runs lint, typecheck and tests on every pull request (GitHub-hosted Ubuntu runners include Docker, so Testcontainers works). It touches no AWS resources; whether to add it in Step 2 is decided then by the project owner, who owns CI/CD.
