import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  type Relation,
} from "typeorm";
import { DailyPuzzle } from "./DailyPuzzle.js";
import { ATTEMPT_STATUSES, type AttemptStatus } from "./enums.js";
import { User } from "./User.js";

/**
 * One user's attempt at one daily slot. Times are set only by the server.
 *
 * The unique constraint on (user_id, daily_puzzle_id) enforces the product rule
 * "one counted attempt per user per puzzle", even if "Start" is clicked twice at once.
 */
@Entity({ name: "puzzle_attempts" })
@Unique("uq_puzzle_attempts_user_daily_puzzle", ["userId", "dailyPuzzleId"])
@Index("ix_puzzle_attempts_leaderboard", ["dailyPuzzleId", "status", "mistakes", "durationMs"])
@Index("ix_puzzle_attempts_user_started", ["userId", "startedAt"])
@Check("ck_puzzle_attempts_counters", `"ply" >= 0 AND "mistakes" >= 0`)
// The finish fields must match the status: an attempt in progress has none,
// a solved one has both, a given-up one has a finish time but no ranked duration.
@Check(
  "ck_puzzle_attempts_finish_fields",
  `("status" = 'IN_PROGRESS' AND "finished_at" IS NULL AND "duration_ms" IS NULL) OR ("status" = 'SOLVED' AND "finished_at" IS NOT NULL AND "duration_ms" IS NOT NULL AND "duration_ms" >= 0) OR ("status" = 'GAVE_UP' AND "finished_at" IS NOT NULL AND "duration_ms" IS NULL)`,
)
export class PuzzleAttempt {
  @PrimaryGeneratedColumn("uuid", { primaryKeyConstraintName: "pk_puzzle_attempts" })
  id!: string;

  @Column({ name: "user_id", type: "uuid" })
  userId!: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: "user_id", foreignKeyConstraintName: "fk_puzzle_attempts_user" })
  user!: Relation<User>;

  @Column({ name: "daily_puzzle_id", type: "uuid" })
  dailyPuzzleId!: string;

  @ManyToOne(() => DailyPuzzle, { nullable: false })
  @JoinColumn({
    name: "daily_puzzle_id",
    foreignKeyConstraintName: "fk_puzzle_attempts_daily_puzzle",
  })
  dailyPuzzle!: Relation<DailyPuzzle>;

  @Column({ type: "enum", enum: ATTEMPT_STATUSES, enumName: "attempt_status" })
  status!: AttemptStatus;

  /** Number of moves played after the opening move; progress through the solution. */
  @Column({ type: "smallint", default: 0 })
  ply!: number;

  /** Legal but wrong moves. Illegal moves are rejected and never counted. */
  @Column({ type: "integer", default: 0 })
  mistakes!: number;

  @Column({ name: "started_at", type: "timestamptz" })
  startedAt!: Date;

  @Column({ name: "finished_at", type: "timestamptz", nullable: true })
  finishedAt!: Date | null;

  /** finished_at - started_at, in milliseconds; only for SOLVED attempts. */
  @Column({ name: "duration_ms", type: "integer", nullable: true })
  durationMs!: number | null;
}
