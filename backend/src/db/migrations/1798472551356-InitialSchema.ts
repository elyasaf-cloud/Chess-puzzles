import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Creates the complete schema described in docs/database.md.
 *
 * A migration is a versioned, reviewed change to the database schema (like an Entity Framework
 * migration in C#). TypeORM records applied migrations in the "migrations" table and runs only
 * the missing ones, in order of the timestamp in the name. Never edit a migration that has
 * already been applied anywhere; add a new one instead.
 *
 * The SQL is written by hand so every constraint name and rule is explicit. A test
 * (test/integration/schema.test.ts) checks that the entity classes describe the same schema.
 */
export class InitialSchema1798472551356 implements MigrationInterface {
  name = "InitialSchema1798472551356";

  public async up(queryRunner: QueryRunner): Promise<void> {
    // --- Enum types ---------------------------------------------------------------------
    await queryRunner.query(
      `CREATE TYPE "puzzle_source" AS ENUM ('DATABASE', 'LICHESS_DAILY_API')`,
    );
    await queryRunner.query(`CREATE TYPE "daily_puzzle_kind" AS ENUM ('REGULAR', 'LICHESS_DAILY')`);
    await queryRunner.query(`CREATE TYPE "puzzle_level" AS ENUM ('easy', 'medium', 'hard')`);
    await queryRunner.query(`CREATE TYPE "daily_puzzle_status" AS ENUM ('ACTIVE', 'REPLACED')`);
    await queryRunner.query(
      `CREATE TYPE "attempt_status" AS ENUM ('IN_PROGRESS', 'SOLVED', 'GAVE_UP')`,
    );

    // --- users --------------------------------------------------------------------------
    // gen_random_uuid() is built into PostgreSQL 13+; no extension is needed.
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id"              uuid                     NOT NULL DEFAULT gen_random_uuid(),
        "entra_object_id" uuid                     NOT NULL,
        "display_name"    character varying(200)   NOT NULL,
        "created_at"      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "last_seen_at"    TIMESTAMP WITH TIME ZONE NOT NULL,
        CONSTRAINT "pk_users" PRIMARY KEY ("id"),
        CONSTRAINT "uq_users_entra_object_id" UNIQUE ("entra_object_id")
      )`);

    // --- puzzles ------------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE "puzzles" (
        "id"               character varying(16)    NOT NULL,
        "fen"              text                     NOT NULL,
        "moves"            text[]                   NOT NULL,
        "rating"           smallint                 NOT NULL,
        "rating_deviation" smallint,
        "popularity"       smallint,
        "nb_plays"         integer,
        "themes"           text[]                   NOT NULL,
        "opening_tags"     text[]                   NOT NULL,
        "game_url"         text,
        "source"           "puzzle_source"          NOT NULL,
        "imported_at"      TIMESTAMP WITH TIME ZONE NOT NULL,
        CONSTRAINT "pk_puzzles" PRIMARY KEY ("id")
      )`);
    // Daily selection searches by rating range.
    await queryRunner.query(`CREATE INDEX "ix_puzzles_rating" ON "puzzles" ("rating")`);

    // --- daily_puzzles (slots) ----------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE "daily_puzzles" (
        "id"                  uuid                     NOT NULL DEFAULT gen_random_uuid(),
        "puzzle_date"         date                     NOT NULL,
        "kind"                "daily_puzzle_kind"      NOT NULL,
        "level"               "puzzle_level",
        "position"            smallint,
        "puzzle_id"           character varying(16)    NOT NULL,
        "status"              "daily_puzzle_status"    NOT NULL DEFAULT 'ACTIVE',
        "replaced_by_id"      uuid,
        "replaced_by_user_id" uuid,
        "replaced_at"         TIMESTAMP WITH TIME ZONE,
        "created_at"          TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "pk_daily_puzzles" PRIMARY KEY ("id"),
        CONSTRAINT "ck_daily_puzzles_kind_fields" CHECK (("kind" = 'REGULAR' AND "level" IS NOT NULL AND "position" IS NOT NULL AND "position" >= 1) OR ("kind" = 'LICHESS_DAILY' AND "level" IS NULL AND "position" IS NULL)),
        CONSTRAINT "fk_daily_puzzles_puzzle" FOREIGN KEY ("puzzle_id")
          REFERENCES "puzzles" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT "fk_daily_puzzles_replaced_by" FOREIGN KEY ("replaced_by_id")
          REFERENCES "daily_puzzles" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT "fk_daily_puzzles_replaced_by_user" FOREIGN KEY ("replaced_by_user_id")
          REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
      )`);
    // Exactly one ACTIVE puzzle per regular slot: makes daily-set creation idempotent.
    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_daily_puzzles_active_regular_slot"
        ON "daily_puzzles" ("puzzle_date", "level", "position")
        WHERE "status" = 'ACTIVE' AND "kind" = 'REGULAR'`);
    // A puzzle is never used twice as a regular daily puzzle (replaced rows included).
    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_daily_puzzles_regular_puzzle"
        ON "daily_puzzles" ("puzzle_id")
        WHERE "kind" = 'REGULAR'`);
    // At most one Lichess daily slot per date.
    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_daily_puzzles_lichess_date"
        ON "daily_puzzles" ("puzzle_date")
        WHERE "kind" = 'LICHESS_DAILY'`);
    await queryRunner.query(
      `CREATE INDEX "ix_daily_puzzles_date" ON "daily_puzzles" ("puzzle_date")`,
    );

    // --- puzzle_attempts ----------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE "puzzle_attempts" (
        "id"              uuid                     NOT NULL DEFAULT gen_random_uuid(),
        "user_id"         uuid                     NOT NULL,
        "daily_puzzle_id" uuid                     NOT NULL,
        "status"          "attempt_status"         NOT NULL,
        "ply"             smallint                 NOT NULL DEFAULT 0,
        "mistakes"        integer                  NOT NULL DEFAULT 0,
        "started_at"      TIMESTAMP WITH TIME ZONE NOT NULL,
        "finished_at"     TIMESTAMP WITH TIME ZONE,
        "duration_ms"     integer,
        CONSTRAINT "pk_puzzle_attempts" PRIMARY KEY ("id"),
        CONSTRAINT "uq_puzzle_attempts_user_daily_puzzle" UNIQUE ("user_id", "daily_puzzle_id"),
        CONSTRAINT "ck_puzzle_attempts_counters" CHECK ("ply" >= 0 AND "mistakes" >= 0),
        CONSTRAINT "ck_puzzle_attempts_finish_fields" CHECK (("status" = 'IN_PROGRESS' AND "finished_at" IS NULL AND "duration_ms" IS NULL) OR ("status" = 'SOLVED' AND "finished_at" IS NOT NULL AND "duration_ms" IS NOT NULL AND "duration_ms" >= 0) OR ("status" = 'GAVE_UP' AND "finished_at" IS NOT NULL AND "duration_ms" IS NULL)),
        CONSTRAINT "fk_puzzle_attempts_user" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
        CONSTRAINT "fk_puzzle_attempts_daily_puzzle" FOREIGN KEY ("daily_puzzle_id")
          REFERENCES "daily_puzzles" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
      )`);
    // Leaderboards: all attempts of one slot, filtered by status, ordered by mistakes/time.
    await queryRunner.query(`
      CREATE INDEX "ix_puzzle_attempts_leaderboard"
        ON "puzzle_attempts" ("daily_puzzle_id", "status", "mistakes", "duration_ms")`);
    // Statistics and history: one user's attempts over time.
    await queryRunner.query(`
      CREATE INDEX "ix_puzzle_attempts_user_started"
        ON "puzzle_attempts" ("user_id", "started_at")`);

    // --- attempt_moves ------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE "attempt_moves" (
        "id"         bigint                   GENERATED ALWAYS AS IDENTITY NOT NULL,
        "attempt_id" uuid                     NOT NULL,
        "seq"        integer                  NOT NULL,
        "ply"        smallint                 NOT NULL,
        "move_uci"   character varying(5)     NOT NULL,
        "is_correct" boolean                  NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "pk_attempt_moves" PRIMARY KEY ("id"),
        CONSTRAINT "uq_attempt_moves_attempt_seq" UNIQUE ("attempt_id", "seq"),
        CONSTRAINT "fk_attempt_moves_attempt" FOREIGN KEY ("attempt_id")
          REFERENCES "puzzle_attempts" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )`);
  }

  /** Reverses up(): drops everything in the opposite order of the dependencies. */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "attempt_moves"`);
    await queryRunner.query(`DROP TABLE "puzzle_attempts"`);
    await queryRunner.query(`DROP TABLE "daily_puzzles"`);
    await queryRunner.query(`DROP TABLE "puzzles"`);
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "attempt_status"`);
    await queryRunner.query(`DROP TYPE "daily_puzzle_status"`);
    await queryRunner.query(`DROP TYPE "puzzle_level"`);
    await queryRunner.query(`DROP TYPE "daily_puzzle_kind"`);
    await queryRunner.query(`DROP TYPE "puzzle_source"`);
  }
}
