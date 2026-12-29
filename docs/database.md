# ChessDaily — Data Model

**Status:** Implemented in Step 2 by [`1798472551356-InitialSchema.ts`](../backend/src/db/migrations/1798472551356-InitialSchema.ts); the entity classes are in [`backend/src/db/entities/`](../backend/src/db/entities/). The schema is created and changed **only through TypeORM migrations** (`synchronize` is always off). Update this document with every migration.

The guarantees below are covered by `backend/test/integration/schema.test.ts`, which also checks that the entity classes and the migration describe the same tables, columns, constraints and indexes. TypeORM's comparison does not check the `WHERE` condition of partial indexes, so those are verified by inserting rows.

PostgreSQL is the **source of truth** for all business data. DynamoDB holds Activity Logs only.

## Entity relationships

```
users 1───* puzzle_attempts *───1 daily_puzzles *───1 puzzles
  │                │                   │ └── replaced_by_id ─► daily_puzzles (self)
  │                1                   └──── replaced_by_user_id ─► users
  │                *
  │          attempt_moves
```

- A **puzzle** is a Lichess puzzle (imported from the database file or fetched as the Lichess daily puzzle).
- A **daily puzzle** (slot) assigns a puzzle to a date — either as a regular slot (`level` + `position`) or as the Lichess daily puzzle.
- An **attempt** belongs to one user and one slot (not to a puzzle), so replacements and leaderboards are per day.

## Tables

### `users`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `entra_object_id` | `uuid` | NOT NULL, **UNIQUE** — the token's `oid` claim (stable per user and tenant) |
| `display_name` | `varchar(200)` | NOT NULL — refreshed on each login event |
| `created_at` | `timestamptz` | NOT NULL, default `now()` |
| `last_seen_at` | `timestamptz` | NOT NULL |

No passwords and no roles are stored (roles come from the token on every request).

### `puzzles`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | `varchar(16)` | PK — Lichess `PuzzleId` |
| `fen` | `text` | NOT NULL — position **before** the opponent's first move (Lichess format) |
| `moves` | `text[]` | NOT NULL — UCI moves; the first element is the opponent's move, the rest is the solution |
| `rating` | `smallint` | NOT NULL |
| `rating_deviation` | `smallint` | NULL for API-sourced puzzles if not provided |
| `popularity` | `smallint` | NULL allowed |
| `nb_plays` | `integer` | NULL allowed |
| `themes` | `text[]` | NOT NULL (no default: the importer always sets it, possibly to an empty array) |
| `opening_tags` | `text[]` | NOT NULL (no default, as above) |
| `game_url` | `text` | NULL allowed |
| `source` | enum `puzzle_source` (`DATABASE`, `LICHESS_DAILY_API`) | NOT NULL |
| `imported_at` | `timestamptz` | NOT NULL |

Indexes: `(rating)` — used for selection by level.

There is no `difficulty` column: levels are derived from `rating` using the configured ranges, so changing a range never leaves stale data.

### `daily_puzzles` (slots)

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `puzzle_date` | `date` | NOT NULL — business date (`Asia/Jerusalem`) |
| `kind` | enum `daily_puzzle_kind` (`REGULAR`, `LICHESS_DAILY`) | NOT NULL |
| `level` | enum `puzzle_level` (`easy`, `medium`, `hard`) | NULL; CHECK: NOT NULL iff `kind = 'REGULAR'` |
| `position` | `smallint` | NULL; CHECK: NOT NULL and ≥ 1 iff `kind = 'REGULAR'` |
| `puzzle_id` | `varchar(16)` | NOT NULL, FK → `puzzles.id` |
| `status` | enum `daily_puzzle_status` (`ACTIVE`, `REPLACED`) | NOT NULL, default `ACTIVE` |
| `replaced_by_id` | `uuid` | NULL, FK → `daily_puzzles.id` |
| `replaced_by_user_id` | `uuid` | NULL, FK → `users.id` |
| `replaced_at` | `timestamptz` | NULL |
| `created_at` | `timestamptz` | NOT NULL, default `now()` |

Constraints and indexes:

| Definition | Guarantees |
|---|---|
| `UNIQUE (puzzle_date, level, position) WHERE status = 'ACTIVE' AND kind = 'REGULAR'` | Exactly one active puzzle per slot → daily generation is idempotent |
| `UNIQUE (puzzle_id) WHERE kind = 'REGULAR'` | A puzzle is never used twice as a regular daily puzzle (replaced rows included) |
| `UNIQUE (puzzle_date) WHERE kind = 'LICHESS_DAILY'` | One Lichess daily slot per date |
| `INDEX (puzzle_date)` | Loading a day's set |

The selection query also excludes puzzles that appeared as a Lichess daily puzzle.

### `puzzle_attempts`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `user_id` | `uuid` | NOT NULL, FK → `users.id` |
| `daily_puzzle_id` | `uuid` | NOT NULL, FK → `daily_puzzles.id` |
| `status` | enum `attempt_status` (`IN_PROGRESS`, `SOLVED`, `GAVE_UP`) | NOT NULL |
| `ply` | `smallint` | NOT NULL, default 0 — progress through the solution |
| `mistakes` | `integer` | NOT NULL, default 0, CHECK ≥ 0 |
| `started_at` | `timestamptz` | NOT NULL — set by the server |
| `finished_at` | `timestamptz` | NULL — set by the server |
| `duration_ms` | `integer` | NULL; CHECK: NOT NULL when `status = 'SOLVED'` |

Constraints and indexes:

| Definition | Purpose |
|---|---|
| `UNIQUE (user_id, daily_puzzle_id)` | **One counted attempt** per user per slot; concurrent "Start" clicks use `INSERT … ON CONFLICT DO NOTHING` then read |
| `INDEX (daily_puzzle_id, status, mistakes, duration_ms)` | Leaderboards |
| `INDEX (user_id, started_at)` | Statistics and history |

"Unfinished" (failed by abandonment) is **derived** in queries: `status = 'IN_PROGRESS'` and the slot's day is over. No nightly clean-up job is needed.

### `attempt_moves`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | `bigint` | PK, generated identity |
| `attempt_id` | `uuid` | NOT NULL, FK → `puzzle_attempts.id` ON DELETE CASCADE |
| `seq` | `integer` | NOT NULL; `UNIQUE (attempt_id, seq)` |
| `ply` | `smallint` | NOT NULL — ply at which the move was submitted |
| `move_uci` | `varchar(5)` | NOT NULL |
| `is_correct` | `boolean` | NOT NULL |
| `created_at` | `timestamptz` | NOT NULL |

Raw record of every submitted (legal) move, for audit and debugging. The `mistakes` counter on the attempt is kept for fast queries.

### `migrations`
Created and maintained by TypeORM; records which migrations have been applied.

## Key behaviors

### Concurrency model (one rule for everything that changes a day's set)

Everything that writes the regular slots of a business date — **daily set creation and admin replacement** — runs in a transaction that first takes the **same transaction-scoped advisory lock for that date**: `pg_advisory_xact_lock(<'daily-set'>, <date as integer>)`.
- An advisory lock is a lock on an application-chosen number, not on a table. Two transactions that ask for the same number run one after the other.
- `xact` means PostgreSQL releases the lock automatically at commit or rollback, so it can never leak on a pooled connection.
- This works across several backend instances, because they share the same database.

The unique constraints above remain the **safety net**. If one is ever violated anyway (PostgreSQL error `23505`), the transaction rolls back and the API returns `409 CONFLICT` (safe to retry). It never returns `500`, and it never ends with two active puzzles in one slot or a reused puzzle.

Activity events (`DAILY_SET_GENERATED`, `PUZZLE_REPLACED_BY_ADMIN`) are written **after commit**, so a rolled-back change is never logged.

### Daily set creation (idempotent)
Under the date lock: if today's active regular slots are missing, select `PUZZLES_PER_LEVEL` random puzzles per level. They must be within the level's rating range and must never have appeared in `daily_puzzles`. Insert them ordered by rating. A second run, or a second instance, waits for the lock, then finds the set and does nothing.

### Replacement (random only, concurrency-safe)
In one transaction:
1. Take the **date lock**. Concurrent replacements and set creation for the same day are serialized.
2. Lock the slot row (`SELECT … FOR UPDATE`) and verify it is `REGULAR`, `ACTIVE` and for today. Otherwise return `409 NOT_REPLACEABLE`, `409 ALREADY_REPLACED` or `409 NOT_TODAY`.
   - When two admins replace the **same** slot at the same moment, the second waits for the lock, then sees `REPLACED` and gets `409 ALREADY_REPLACED`.
3. Pick a random unused puzzle in the same level. This is race-free because the lock is held: a replacement that committed just before is already visible as "used", so two admins replacing **different** slots can never receive the same puzzle. If none is left, return `503 NO_CANDIDATES`.
4. Set the old row to `REPLACED` (`replaced_at`, `replaced_by_user_id`). Insert a new `ACTIVE` row with the same date, level and position, then set `replaced_by_id` on the old row.
5. Commit, then log `PUZZLE_REPLACED_BY_ADMIN`.

**Gameplay during a replacement:** starting an attempt and submitting a move read the slot with `SELECT … FOR SHARE` in the same transaction. That lock conflicts with the replacement's `FOR UPDATE`, so a start or move either completes before the replacement or waits for it and then gets `404`.

Every user-facing query filters `status = 'ACTIVE'`, so the old puzzle and its attempts disappear from the site. Attempt rows are never deleted, and server-side timing is unaffected.

### Statistics and leaderboards
Computed on demand with SQL aggregates and `RANK()` window functions over `puzzle_attempts` joined to active slots. Statistics include `REGULAR` slots only; per-puzzle leaderboards include `LICHESS_DAILY` slots; the overall daily leaderboard includes `REGULAR` slots only.

### Lichess daily puzzle storage
The fetched puzzle is normalized (see [`lichess-integration.md`](lichess-integration.md#normalization-to-our-puzzles-format)) and inserted into `puzzles` with `source = LICHESS_DAILY_API`. `ON CONFLICT (id) DO NOTHING` means a puzzle already imported from the database keeps its row. A `daily_puzzles` row with `kind = LICHESS_DAILY` is inserted for the business date on which it was first seen. These rows double as the cache used when Lichess is unavailable.

---

## DynamoDB Activity Log

Activity events (business events) are written through the `ActivityLogger` abstraction. Locally they go to the console; in AWS to this table. Writes are fire-and-forget: failures are logged by Pino and never fail the user request.

### Table

| Setting | Value |
|---|---|
| Name | from `ACTIVITY_TABLE_NAME` |
| Billing | On-demand |
| Partition key `pk` (S) | `USER#<userId>` for user/admin events; `SYSTEM` for job events |
| Sort key `sk` (S) | `<ISO-8601 timestamp>#<eventId>` |
| GSI1 | `gsi1pk` (S) = `DATE#<YYYY-MM-DD>`, `gsi1sk` (S) = `<ISO-8601 timestamp>#<eventId>`, projection ALL |
| TTL attribute | `expiresAt` (epoch seconds; default 365 days, configurable) |

### Item attributes

`eventId` (UUID), `eventType`, `occurredAt`, `businessDate`, `userId` (absent for system events), `requestId`, `data` (map; event-specific), `expiresAt`, plus the key attributes above.

### Events

| Event | `data` |
|---|---|
| `USER_LOGIN` | — |
| `PUZZLE_STARTED` | `dailyPuzzleId`, `puzzleId`, `kind`, `level` |
| `PUZZLE_SOLVED` | `dailyPuzzleId`, `puzzleId`, `kind`, `level`, `mistakes`, `durationMs` |
| `PUZZLE_GAVE_UP` | `dailyPuzzleId`, `puzzleId`, `kind`, `level`, `mistakes` |
| `DAILY_SET_GENERATED` | `date`, `puzzleIds` |
| `LICHESS_DAILY_STORED` | `date`, `puzzleId` |
| `PUZZLE_REPLACED_BY_ADMIN` | `date`, `level`, `position`, `oldDailyPuzzleId`, `oldPuzzleId`, `newDailyPuzzleId`, `newPuzzleId` |

Individual wrong moves are not logged as events (they are stored in `attempt_moves`).

### Access patterns (operator use via AWS console/CLI; no in-app page)

| Pattern | Query |
|---|---|
| A user's activity over time | `Query pk = USER#<id>`, sorted by `sk` (optionally a time range on `sk`) |
| Everything that happened on a day | `Query GSI1 gsi1pk = DATE#<date>`, optional filter on `eventType` |

### Application IAM permission
Task role: `dynamodb:PutItem` on the table ARN only (the application never reads the table).
