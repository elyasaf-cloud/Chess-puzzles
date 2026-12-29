import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDataSource } from "../../src/db/data-source.js";
import { runPendingMigrations } from "../../src/db/migrate.js";
import { createSilentLogger } from "../helpers/logCapture.js";
import {
  databaseConfigFor,
  startTestDatabase,
  type TestDatabase,
} from "../helpers/testDatabase.js";

/**
 * The schema against a real PostgreSQL: migrations, entity mapping, and the database-level
 * guarantees from docs/database.md. Tests in this file run in order and share one database.
 */

const INITIAL_MIGRATION = "InitialSchema1798472551356";
const APP_TABLES = ["attempt_moves", "daily_puzzles", "puzzle_attempts", "puzzles", "users"];

let db: TestDatabase;

beforeAll(async () => {
  db = await startTestDatabase({ migrate: false });
});

afterAll(async () => {
  await db?.stop();
});

async function appTables(): Promise<string[]> {
  const rows: { table_name: string }[] = await db.dataSource.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name <> 'migrations' ORDER BY table_name`,
  );
  return rows.map((row) => row.table_name);
}

describe("migrations", () => {
  it("are applied exactly once when two migrators start at the same moment", async () => {
    // A second, independent connection pool, as if a second deployment ran in parallel.
    const otherProcess = createDataSource(databaseConfigFor(db.container));
    await otherProcess.initialize();
    try {
      const results = await Promise.all([
        runPendingMigrations(db.dataSource, createSilentLogger()),
        runPendingMigrations(otherProcess, createSilentLogger()),
      ]);
      // One of them applied the migration; the other waited for the lock and found nothing to do.
      expect(results.flat()).toEqual([INITIAL_MIGRATION]);
    } finally {
      await otherProcess.destroy();
    }
    expect(await appTables()).toEqual(APP_TABLES);
  });

  it("apply nothing when the schema is already up to date", async () => {
    expect(await runPendingMigrations(db.dataSource, createSilentLogger())).toEqual([]);
    expect(await db.dataSource.showMigrations()).toBe(false);
  });

  it("match the entity classes exactly", async () => {
    // TypeORM compares the entity decorators with the real database and lists the SQL it
    // would need to make them equal. Empty = the migration and the entities agree.
    const pendingChanges = await db.dataSource.driver.createSchemaBuilder().log();
    expect(pendingChanges.upQueries.map((query) => query.query)).toEqual([]);
  });

  it("can be reverted with down() and applied again", async () => {
    await db.dataSource.undoLastMigration();
    expect(await appTables()).toEqual([]);

    await db.dataSource.runMigrations();
    expect(await appTables()).toEqual(APP_TABLES);
  });
});

describe("database guarantees", () => {
  const today = "2026-12-28";

  /** Runs SQL that must be rejected by PostgreSQL with the given error code. */
  async function expectRejected(sql: string, params: unknown[], code: string): Promise<void> {
    await expect(db.dataSource.query(sql, params)).rejects.toMatchObject({ driverError: { code } });
  }

  const UNIQUE_VIOLATION = "23505";
  const CHECK_VIOLATION = "23514";

  beforeAll(async () => {
    const puzzles = ["p1", "p2", "p3", "p4"];
    for (const id of puzzles) {
      await db.dataSource.query(
        `INSERT INTO puzzles (id, fen, moves, rating, themes, opening_tags, source, imported_at)
         VALUES ($1, '8/8/8/8/8/8/8/8 w - - 0 1', '{e2e4,e7e5}', 1200, '{}', '{}', 'DATABASE', now())`,
        [id],
      );
    }
    await db.dataSource.query(
      `INSERT INTO users (id, entra_object_id, display_name, last_seen_at)
       VALUES ('00000000-0000-0000-0000-000000000001', gen_random_uuid(), 'Dana', now())`,
    );
  });

  async function insertRegularSlot(puzzleId: string, position: number, status = "ACTIVE") {
    const rows: { id: string }[] = await db.dataSource.query(
      `INSERT INTO daily_puzzles (puzzle_date, kind, level, position, puzzle_id, status)
       VALUES ($1, 'REGULAR', 'easy', $2, $3, $4) RETURNING id`,
      [today, position, puzzleId, status],
    );
    return rows[0]!.id;
  }

  it("allow only one ACTIVE puzzle per regular slot", async () => {
    await insertRegularSlot("p1", 1);
    await expectRejected(
      `INSERT INTO daily_puzzles (puzzle_date, kind, level, position, puzzle_id)
       VALUES ($1, 'REGULAR', 'easy', 1, 'p2')`,
      [today],
      UNIQUE_VIOLATION,
    );
  });

  it("keep a REPLACED slot next to its ACTIVE replacement", async () => {
    await insertRegularSlot("p3", 2, "REPLACED");
    await insertRegularSlot("p4", 2);
  });

  it("never use a puzzle twice as a regular daily puzzle, even after replacement", async () => {
    // p3 was used in a replaced slot above; it may not come back on another day.
    await expectRejected(
      `INSERT INTO daily_puzzles (puzzle_date, kind, level, position, puzzle_id)
       VALUES ('2026-12-29', 'REGULAR', 'easy', 1, 'p3')`,
      [],
      UNIQUE_VIOLATION,
    );
  });

  it("allow at most one Lichess daily slot per date", async () => {
    await db.dataSource.query(
      `INSERT INTO daily_puzzles (puzzle_date, kind, puzzle_id) VALUES ($1, 'LICHESS_DAILY', 'p1')`,
      [today],
    );
    await expectRejected(
      `INSERT INTO daily_puzzles (puzzle_date, kind, puzzle_id) VALUES ($1, 'LICHESS_DAILY', 'p2')`,
      [today],
      UNIQUE_VIOLATION,
    );
  });

  it("require level and position for regular slots, and neither for Lichess slots", async () => {
    await expectRejected(
      `INSERT INTO daily_puzzles (puzzle_date, kind, puzzle_id) VALUES ('2026-12-30', 'REGULAR', 'p2')`,
      [],
      CHECK_VIOLATION,
    );
    await expectRejected(
      `INSERT INTO daily_puzzles (puzzle_date, kind, level, position, puzzle_id)
       VALUES ('2026-12-30', 'LICHESS_DAILY', 'hard', 1, 'p2')`,
      [],
      CHECK_VIOLATION,
    );
  });

  describe("attempts", () => {
    const userId = "00000000-0000-0000-0000-000000000001";
    let slotId: string;

    beforeAll(async () => {
      const rows: { id: string }[] = await db.dataSource.query(
        `SELECT id FROM daily_puzzles WHERE puzzle_id = 'p1' AND kind = 'REGULAR'`,
      );
      slotId = rows[0]!.id;
    });

    it("allow one counted attempt per user per slot", async () => {
      const insert = `INSERT INTO puzzle_attempts (user_id, daily_puzzle_id, status, started_at)
                      VALUES ($1, $2, 'IN_PROGRESS', now())`;
      await db.dataSource.query(insert, [userId, slotId]);
      await expectRejected(insert, [userId, slotId], UNIQUE_VIOLATION);
    });

    it("require finish time and duration to match the status", async () => {
      // SOLVED without a duration
      await expectRejected(
        `UPDATE puzzle_attempts SET status = 'SOLVED', finished_at = now() WHERE user_id = $1`,
        [userId],
        CHECK_VIOLATION,
      );
      // still IN_PROGRESS but with a finish time
      await expectRejected(
        `UPDATE puzzle_attempts SET finished_at = now() WHERE user_id = $1`,
        [userId],
        CHECK_VIOLATION,
      );
      // negative mistakes
      await expectRejected(
        `UPDATE puzzle_attempts SET mistakes = -1 WHERE user_id = $1`,
        [userId],
        CHECK_VIOLATION,
      );
      // a valid finish is accepted
      await db.dataSource.query(
        `UPDATE puzzle_attempts SET status = 'SOLVED', finished_at = now(), duration_ms = 41230
         WHERE user_id = $1`,
        [userId],
      );
    });
  });
});
