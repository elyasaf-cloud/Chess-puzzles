import { DataSource } from "typeorm";
import type { DatabaseConfig } from "../config/env.js";
import { AttemptMove } from "./entities/AttemptMove.js";
import { DailyPuzzle } from "./entities/DailyPuzzle.js";
import { Puzzle } from "./entities/Puzzle.js";
import { PuzzleAttempt } from "./entities/PuzzleAttempt.js";
import { User } from "./entities/User.js";
import { InitialSchema1798472551356 } from "./migrations/1798472551356-InitialSchema.js";

/**
 * Entities and migrations are listed explicitly instead of found by a file pattern
 * ("dist/**\/*.js"). The same list then works for the compiled code, for the TypeScript
 * source in tests, and in the Docker image, and a forgotten file is a compile error.
 */
export const ENTITIES = [User, Puzzle, DailyPuzzle, PuzzleAttempt, AttemptMove];
export const MIGRATIONS = [InitialSchema1798472551356];

/**
 * Creates (but does not connect) the TypeORM DataSource: the connection pool plus the mapping
 * between entity classes and tables. Call `initialize()` to connect.
 */
export function createDataSource(db: DatabaseConfig): DataSource {
  return new DataSource({
    type: "postgres",
    host: db.host,
    port: db.port,
    database: db.name,
    username: db.user,
    password: db.password,
    entities: ENTITIES,
    migrations: MIGRATIONS,
    // NEVER let TypeORM change the schema by itself: every change goes through a reviewed
    // migration, which is the only safe way to evolve a production database.
    synchronize: false,
    // Migrations run as a separate step (the "migrate" container / ECS task), not at startup,
    // because several backend instances starting together would race each other.
    migrationsRun: false,
    // Apply all pending migrations in one transaction: either all succeed or none is applied.
    migrationsTransactionMode: "all",
    // Use PostgreSQL's built-in gen_random_uuid() for UUID primary keys.
    uuidExtension: "pgcrypto",
    // Settings for the pg connection pool.
    extra: {
      max: 10,
      // Fail fast instead of hanging when the database is unreachable.
      connectionTimeoutMillis: 5_000,
    },
  });
}
