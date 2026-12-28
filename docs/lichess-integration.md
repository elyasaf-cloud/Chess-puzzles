# ChessDaily — Lichess Integration

**Status:** Approved design baseline. The Lichess API contract below was verified against the official OpenAPI spec and a real response on 2026-12-28.

There are two separate integrations:
1. **Puzzle database** — an offline file import that fills the `puzzles` table (source of the 9 regular daily puzzles).
2. **Lichess daily puzzle** — a live call from the backend to the Lichess API, stored in PostgreSQL.

## 1. Puzzle database

### Source (verified on database.lichess.org, 2026-12-22)
- File: `lichess_db_puzzle.csv.zst` (CSV compressed with zstd). 6,217,718 puzzles at the 2026-12-02 update.
- License: Lichess database exports are released under **CC0**.
- Columns, in order: `PuzzleId, FEN, Moves, Rating, RatingDeviation, Popularity, NbPlays, Themes, GameUrl, OpeningTags, DailyDate`.
- `FEN` is the position **before the opponent's move**. The first move in `Moves` is the opponent's move; the position shown to the player is after it. The second move starts the solution.
- `Moves` are in UCI notation; a chess library converts them to SAN for display.
- All player moves are "only moves", except that **any checkmating move wins** (mate-in-one puzzles may have several).
- `Popularity` ranges from −100 to 100. `Themes` and `OpeningTags` are space-separated. `DailyDate` (Unix ms) is set for puzzles that were featured as a Lichess daily puzzle.

### Import (backend CLI, run on demand)
- Local: `docker compose run --rm import …` (the `import` container reuses the backend image). AWS: a one-off ECS task with the same image.
- Reads the CSV as a **stream** with `csv-parse` (constant memory). zstd decompression via the `zstd` CLI, or a pure-JS stream library if it proves reliable (decided in Step 4).
- Default filters (overridable by CLI flags):
  - Rating 1000–2399 (the union of the three level ranges)
  - `RatingDeviation ≤ 80` (reliable rating)
  - `Popularity ≥ 80` (well-liked puzzles)
  - `NbPlays ≥ 500`
  - Optional cap per level (e.g. 100,000)
- Inserts in batches of 1,000 with `INSERT … ON CONFLICT (id) DO UPDATE` → re-running is safe and refreshes ratings. Never deletes rows (past daily slots stay valid).
- A ~1,000-row sample file is committed for tests and quick local starts.
- In AWS the file is read either via the egress path or from S3 — decided by the project owner in the infrastructure phase; the importer only needs a file path.

### Daily selection
- Per level, choose `PUZZLES_PER_LEVEL` (3) random puzzles whose `rating` is in the level's range and that never appeared in `daily_puzzles` (regular or Lichess daily); order the level's slots by rating.
- `ORDER BY random()` over ~100k candidate rows once a day is fast enough; no precomputation needed.
- Idempotency and concurrency: see [`database.md`](database.md#daily-set-creation-idempotent).

### Replacement
Random only: the same selection query with `LIMIT 1` for the slot's level. See [`database.md`](database.md#replacement-random-only-concurrency-safe).

## 2. Lichess daily puzzle

### API contract (verified 2026-12-28)

Sources:
- **Official OpenAPI spec**, `lichess-org/api` repository, spec version 2.0.191: `doc/specs/tags/puzzles/api-puzzle-daily.yaml`, `api-puzzle-id.yaml`, `schemas/PuzzleAndGame.yaml`, and the introduction in `doc/specs/lichess-api.yaml`. (The lichess.org/api page itself blocks automated fetching.)
- **Observed response:** one real `GET https://lichess.org/api/puzzle/daily` response captured by the project owner with Postman on 2026-12-28 (puzzle `BvqPG`). It is saved as a test fixture in Step 8.

| Item | Official spec | Observed in the sample |
|---|---|---|
| Endpoint | `GET /api/puzzle/daily`; `GET /api/puzzle/{id}` returns the **same schema** (`PuzzleAndGame`) | — |
| Authentication | None (`security: []`) | Worked without a token |
| Documented responses | Only `200`. No 429 or error responses listed for these endpoints | — |
| `game` (required fields) | `id`, `perf {key, name}`, `rated`, `players` (exactly 2), `pgn` (string), `clock` | Same; `pgn` is space-separated SAN moves without headers |
| `puzzle` (required fields) | `id`, `rating`, `plays`, `initialPly` (integer), `solution` (string array), `themes` (string array) | Same |
| `puzzle` (optional fields) | `fen`, `lastMove` (UCI) | Both present |
| Solution notation | Not stated by the spec | UCI (`c1d2`), alternating player / opponent, starting with the player's move |
| `initialPly` meaning | Not stated by the spec | Zero-based index in the PGN of the opponent's move that creates the puzzle position: the sample PGN has 66 plies, `initialPly = 65`, and the 66th ply `Rd2+` equals `lastMove = d6d2` |
| `fen` | Optional | Position **after** `lastMove`, side to move = the player; move counters are reset (`… 1 1`) |
| Rotation time / caching | Not documented | — |
| Rate limiting | "Only make one request at a time." After HTTP 429, waiting one minute is usually enough, some limits need longer; reduce request frequency | — |
| User-Agent | Every request **must** include a `User-Agent` with the website URL, application name, or a contact email; otherwise it may be rejected or rate limited | — |

### Normalization to our `puzzles` format

Our format (same as the database file): `fen` = position **before** the opponent's move, `moves` = [opponent's move, …solution]. The API gives the position *after* the opponent's move (and only optionally), so the backend derives our format from the **required** fields and uses the optional ones as cross-checks:

1. Parse `game.pgn` with chess.js and replay the first `initialPly` plies → that position is our `fen`.
2. Ply number `initialPly` (zero-based) is the opponent's move → `moves[0]` (converted to UCI). If `lastMove` is present, it must be equal.
3. After applying it, if `puzzle.fen` is present, its first four fields (pieces, side to move, castling, en passant) must be equal to our position. Move counters are ignored because Lichess resets them.
4. `moves` = [opponent's move, …`solution`]. Every solution move must be legal when replayed.
5. `rating` ← `puzzle.rating`, `nb_plays` ← `puzzle.plays`, `themes` ← `puzzle.themes`, `game_url` ← `https://lichess.org/<game.id>`. `rating_deviation`, `popularity` and `opening_tags` are not provided (NULL / empty).

If any step fails, the payload is **invalid**: it is not stored, a `warn` log is written, and the next scheduler run retries. This way the implementation relies only on documented fields plus checks, and an unexpected change on the Lichess side leads to a safe fallback instead of a wrong puzzle.

### Refresh, storage and fallback

- **`LichessClient`** (module `lichess/`): Node's built-in `fetch`; 5-second timeout; `User-Agent` from `LICHESS_USER_AGENT` (default `ChessDaily/1.0 (+<site URL>)`); base URL from `LICHESS_BASE_URL` (tests point it at a local stub server). Any non-`200` response is a failure. After a 429 the client makes **no further request for at least 60 seconds**.
- **One request at a time:** `ensureLichessDaily()` runs under its own PostgreSQL advisory lock, so with several backend instances only one calls Lichess at a time.
- **Refresh:** it runs at startup and from the scheduler, at most once an hour, while no new puzzle has been stored for today. Rotation time is undocumented, so hourly polling is enough. If the returned puzzle ID equals the latest stored Lichess daily, nothing is stored (**unchanged ID**). Otherwise, in one transaction:
  - upsert the puzzle (`ON CONFLICT (id) DO NOTHING`, so a puzzle that already exists from the database import keeps its row)
  - insert a `LICHESS_DAILY` slot for today's business date (unique per date)

  Admins can also trigger a refresh with `POST /api/admin/lichess-daily/refresh`.
- **Serving:** the browser never calls Lichess for this; the backend serves the stored slot.
- **Fallback:** on timeout, network error, non-200, 429 or invalid payload, users see the most recent stored puzzle (with its date, `lichessDailyIsCurrent = false`), or "unavailable" if none was ever stored. The rest of the site is unaffected.
- **Playability:** a Lichess daily slot is playable while it is the most recent Lichess daily slot.

### Network requirement
The backend needs outbound HTTPS to `lichess.org` (locally: normal internet; AWS: via TGW → egress VPC).

### Attribution
Not required by CC0, but the UI shows "Puzzles from lichess.org" with a link, as a courtesy.
