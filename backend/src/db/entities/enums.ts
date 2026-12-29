/**
 * Values of the PostgreSQL enum types (see docs/database.md).
 *
 * Each list is the single source for both the TypeScript type and the database column
 * definition. Adding a value later requires a migration (ALTER TYPE ... ADD VALUE).
 */

/** Where a puzzle came from: the Lichess database file, or the Lichess daily-puzzle API. */
export const PUZZLE_SOURCES = ["DATABASE", "LICHESS_DAILY_API"] as const;
export type PuzzleSource = (typeof PUZZLE_SOURCES)[number];

/** A regular slot of the daily set, or the Lichess daily puzzle. */
export const DAILY_PUZZLE_KINDS = ["REGULAR", "LICHESS_DAILY"] as const;
export type DailyPuzzleKind = (typeof DAILY_PUZZLE_KINDS)[number];

export const PUZZLE_LEVELS = ["easy", "medium", "hard"] as const;
export type PuzzleLevel = (typeof PUZZLE_LEVELS)[number];

/** REPLACED slots stay in the table for audit but are hidden everywhere on the site. */
export const DAILY_PUZZLE_STATUSES = ["ACTIVE", "REPLACED"] as const;
export type DailyPuzzleStatus = (typeof DAILY_PUZZLE_STATUSES)[number];

/**
 * "Unfinished" (abandoned on a past day) is not stored: it is derived in queries from
 * IN_PROGRESS + a past date, so no nightly clean-up job is needed.
 */
export const ATTEMPT_STATUSES = ["IN_PROGRESS", "SOLVED", "GAVE_UP"] as const;
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];
