# ChessDaily — REST API Specification

**Status:** Approved design baseline. Implementation must follow this document; update it when the API changes.

## Conventions

- Base path: `/api`. The browser always uses relative URLs (same origin through Nginx locally, CloudFront/ALB in AWS).
- JSON request and response bodies (`Content-Type: application/json`); request bodies are limited to 10 kB.
- **Dates** (`date`, `puzzle_date`): `YYYY-MM-DD` in the business time zone (`Asia/Jerusalem`). **Timestamps:** ISO-8601 in UTC.
- **IDs:** UUIDs, except the Lichess puzzle ID (short string, e.g. `00sHx`).
- **Authentication:** `Authorization: Bearer <access token>` issued by Microsoft Entra ID for this API (scope `access_as_user`).
- Access markers: 🔓 public · 👤 any signed-in user · 🛡 `Admin` App Role.
- Chess moves are sent in **UCI** notation (`e2e4`, promotion `e7e8q`).

### Error format

```json
{ "error": { "code": "DAY_CLOSED", "message": "This puzzle can no longer be played.", "details": [], "requestId": "…" } }
```

Errors possible on every 👤/🛡 endpoint (not repeated below):

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Invalid parameters or body (`details` lists the fields) |
| 401 | `UNAUTHENTICATED` | Missing, invalid, or expired token; wrong tenant/audience/scope |
| 403 | `FORBIDDEN` | Signed in but lacking the required role |
| 500 | `INTERNAL` | Unexpected error (no internal details exposed) |

---

## Shared objects

### Slot (a daily puzzle)

```json
{
  "id": "uuid",
  "date": "2026-12-28",
  "kind": "REGULAR",              // or "LICHESS_DAILY"
  "level": "easy",                // "easy" | "medium" | "hard" | null for LICHESS_DAILY
  "position": 1,                  // 1..PUZZLES_PER_LEVEL; null for LICHESS_DAILY
  "rating": 1340,
  "sideToMove": "white",          // side the user plays
  "playable": true,               // false when its day is over (or a newer Lichess daily exists)
  "myAttempt": { "id": "uuid", "status": "IN_PROGRESS", "mistakes": 1, "durationMs": null } ,  // or null
  "reveal": null                  // see below
}
```

`myAttempt.status`: `IN_PROGRESS` | `SOLVED` | `GAVE_UP` | `UNFINISHED` (an `IN_PROGRESS` attempt whose day has ended; counts as failed).

### Reveal

Present only when the user finished the puzzle or the puzzle's day has ended; otherwise `null`. Themes and the game link are part of it because they give away the solution.

```json
{ "solutionUci": ["d8f8", "…"], "solutionSan": ["Rf8", "…"], "themes": ["mateIn2", "middlegame"], "gameUrl": "https://lichess.org/…" }
```

### AttemptState

Everything needed to rebuild the board after a reload. **Never contains unplayed solution moves.**

```json
{
  "id": "uuid",
  "dailyPuzzleId": "uuid",
  "status": "IN_PROGRESS",
  "startedAt": "2026-12-28T08:15:02.120Z",
  "serverNow": "2026-12-28T08:16:40.003Z",   // lets the client compute elapsed time without trusting its own clock
  "initialFen": "…",                          // position before the opponent's first move
  "openingMove": "e8d7",                      // opponent's first move (animated by the client)
  "playedMoves": ["a2e6", "d7d8"],             // moves played so far after the opening move (user + opponent)
  "currentFen": "…",
  "ply": 2,                                    // number of entries in playedMoves; sent back as expectedPly
  "mistakes": 0,
  "orientation": "white",
  "durationMs": null,
  "reveal": null
}
```

---

## Health

| Method & path | Access | Purpose | Response | Errors |
|---|---|---|---|---|
| `GET /api/health` | 🔓 | Liveness (process is up; no DB check). Used by Docker and ALB health checks. | `200 {"status":"ok"}` | — |
| `GET /api/health/ready` | 🔓 | Readiness (includes a DB check). | `200 {"status":"ok","db":"up"}` | `503 {"status":"degraded","db":"down"}` |

## Current user

| Method & path | Access | Purpose | Response |
|---|---|---|---|
| `GET /api/me` | 👤 | Current user and roles (from the token) | `200 {"id","displayName","roles":["Admin"],"isAdmin":true}` |
| `POST /api/me/login-event` | 👤 | Called once by the frontend after sign-in: creates/updates the user row and logs `USER_LOGIN` | `204` |
| `GET /api/me/statistics` | 👤 | Personal statistics (regular, active slots only) | see below |
| `GET /api/me/history?days=30` | 👤 | Recent results; `days` 1–90, default 30 | see below |

`GET /api/me/statistics` response:

```json
{
  "overall": { "attempted": 40, "solved": 31, "gaveUp": 5, "unfinished": 4, "successRate": 0.775,
               "avgMistakes": 0.9, "avgDurationMs": 74210, "bestDurationMs": 8120 },
  "byLevel": { "easy": { … same fields … }, "medium": { … }, "hard": { … } },
  "streak": { "current": 4, "longest": 11 }
}
```

`GET /api/me/history` response:

```json
{ "items": [ { "date": "2026-12-27", "dailyPuzzleId": "uuid", "level": "hard", "rating": 2010,
               "result": "SOLVED", "mistakes": 2, "durationMs": 95400 } ] }
```

## Daily puzzles

| Method & path | Access | Purpose | Response | Errors |
|---|---|---|---|---|
| `GET /api/daily-puzzles?date=` | 👤 | The day's set. `date` defaults to today; past dates are read-only. Creates today's set lazily if missing. | `200` (below) | `404 NOT_FOUND` (no set for a past date), `400` future date |
| `GET /api/daily-puzzles/:id` | 👤 | A single slot | `200 Slot` | `404` (unknown or replaced slot) |

`GET /api/daily-puzzles` response:

```json
{
  "date": "2026-12-28",
  "levels": { "easy": [Slot, Slot, Slot], "medium": [ … ], "hard": [ … ] },
  "lichessDaily": Slot,             // the most recent stored Lichess daily, or null if none ever stored
  "lichessDailyIsCurrent": true     // false when shown from an older date because a refresh failed
}
```

## Attempts (gameplay)

| Method & path | Access | Purpose / body | Response | Errors |
|---|---|---|---|---|
| `POST /api/daily-puzzles/:id/attempts` | 👤 | Start the attempt, or resume the existing one (idempotent). Starting records `startedAt` on the server. No body. | `201 AttemptState` (created) or `200 AttemptState` (existing) | `404`; `409 DAY_CLOSED` (puzzle not playable and no existing attempt) |
| `GET /api/attempts/:attemptId` | 👤 owner | Current attempt state | `200 AttemptState` | `404` (also for another user's attempt) |
| `POST /api/attempts/:attemptId/moves` | 👤 owner | Submit one move. Body: `{"move":"e7e8q","expectedPly":2}` | see below | `404`; `409 NOT_IN_PROGRESS`, `409 STALE_PLY`, `409 DAY_CLOSED`; `422 ILLEGAL_MOVE` |
| `POST /api/attempts/:attemptId/give-up` | 👤 owner | Give up; reveals the solution; counts as failed | `200 {"status":"GAVE_UP","reveal":Reveal}` | `404`; `409 NOT_IN_PROGRESS`, `409 DAY_CLOSED` |

Move responses (`200`):

```json
{ "result": "correct",   "opponentMove": "d7d8", "currentFen": "…", "ply": 4, "mistakes": 0 }
{ "result": "incorrect", "currentFen": "…", "ply": 2, "mistakes": 1 }
{ "result": "solved",    "currentFen": "…", "ply": 5, "mistakes": 1, "durationMs": 41230, "reveal": Reveal }
```

Rules:
- A legal move that is not the expected solution move (and does not checkmate) is `incorrect` and increments `mistakes`. An illegal move returns `422` and is not counted.
- `expectedPly` must equal the attempt's current `ply`; otherwise `409 STALE_PLY` (protects against double submission). The client then reloads `GET /api/attempts/:id`.
- `409 DAY_CLOSED`: regular slots are playable only on their business date; a Lichess daily slot is playable while it is the most recent Lichess daily slot.
- Timing is computed only on the server.
- If the slot was replaced, attempt endpoints return `404`.

## Leaderboards

| Method & path | Access | Purpose | Errors |
|---|---|---|---|
| `GET /api/daily-puzzles/:id/leaderboard?sort=mistakes\|time&limit=50` | 👤 | Per-puzzle leaderboard (regular or Lichess daily) | `404` |
| `GET /api/leaderboards/daily?date=&sort=mistakes\|time&limit=50` | 👤 | Overall daily leaderboard over the regular puzzles | `404` (no set for date) |

`limit`: 1–100, default 50. `sort` default `mistakes`. Ordering rules: [`architecture.md` §1](architecture.md#leaderboards).

Per-puzzle response:

```json
{ "dailyPuzzleId": "uuid", "sort": "mistakes", "totalSolvers": 27,
  "entries": [ { "rank": 1, "displayName": "Dana Levi", "mistakes": 0, "durationMs": 12040 } ],
  "me": { "rank": 61, "displayName": "…", "mistakes": 3, "durationMs": 99000 } }
```

Overall response:

```json
{ "date": "2026-12-28", "sort": "time", "totalPlayers": 34,
  "entries": [ { "rank": 1, "displayName": "…", "solved": 9, "totalMistakes": 2, "totalDurationMs": 512000 } ],
  "me": null }
```

`me` is `null` when the user has no ranked result.

## Admin

| Method & path | Access | Purpose / body | Response | Errors |
|---|---|---|---|---|
| `POST /api/admin/daily-puzzles/:id/replace` | 🛡 | Replace one of today's regular puzzles with a **random** unused puzzle of the same level. Body: `{}` | `200 {"replacedDailyPuzzleId":"uuid","newSlot":Slot}` | `404`; `409 NOT_TODAY`, `409 ALREADY_REPLACED`, `409 NOT_REPLACEABLE` (Lichess daily), `409 CONFLICT` (concurrent change; safe to retry); `503 NO_CANDIDATES` |
| `POST /api/admin/lichess-daily/refresh` | 🛡 | Fetch the Lichess daily puzzle now (otherwise done by the scheduler) | `200 {"status":"stored","slot":Slot}` or `200 {"status":"unchanged"}` | `502 UPSTREAM_UNAVAILABLE` |

Replacements are concurrency-safe: concurrent replacements of the same slot yield exactly one `200` and `409 ALREADY_REPLACED` for the others; concurrent replacements of different slots never receive the same puzzle (see [`database.md`](database.md#concurrency-model-one-rule-for-everything-that-changes-a-days-set)).

After a replacement the old slot returns `404` from all user-facing endpoints (including starting an attempt and submitting moves), and its attempts are excluded from leaderboards, statistics and history. The replacement is logged as `PUZZLE_REPLACED_BY_ADMIN`.

---

## Status code summary

| Status | Meaning in this API |
|---|---|
| 200 / 201 / 204 | Success / created / success without body |
| 400 | Malformed input |
| 401 | Not authenticated |
| 403 | Authenticated but not authorized |
| 404 | Not found, replaced, or belongs to another user |
| 409 | Valid request that conflicts with current state |
| 422 | Well-formed but not allowed by chess rules (illegal move) |
| 502 / 503 | Upstream (Lichess) unavailable / no replacement candidates or DB down |
