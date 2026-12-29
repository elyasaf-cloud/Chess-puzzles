import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from "typeorm";
import {
  DAILY_PUZZLE_KINDS,
  DAILY_PUZZLE_STATUSES,
  PUZZLE_LEVELS,
  type DailyPuzzleKind,
  type DailyPuzzleStatus,
  type PuzzleLevel,
} from "./enums.js";
import { Puzzle } from "./Puzzle.js";
import { User } from "./User.js";

/**
 * A "slot": one puzzle assigned to one business date. A day has 3 regular slots per level
 * plus at most one Lichess daily slot. Attempts and leaderboards belong to slots, not to
 * puzzles, so a replacement or a repeated puzzle never mixes results.
 *
 * The partial unique indexes below carry the main guarantees (docs/database.md):
 * one active puzzle per slot, and no puzzle used twice as a regular daily puzzle.
 * The migration creates them; the decorators here describe the same indexes. TypeORM's schema
 * comparison (test/integration/schema.test.ts) checks their names, columns and uniqueness but
 * NOT their WHERE conditions, so separate tests insert rows to prove each guarantee holds.
 */
@Entity({ name: "daily_puzzles" })
@Index("uq_daily_puzzles_active_regular_slot", ["puzzleDate", "level", "position"], {
  unique: true,
  where: `"status" = 'ACTIVE' AND "kind" = 'REGULAR'`,
})
@Index("uq_daily_puzzles_regular_puzzle", ["puzzleId"], {
  unique: true,
  where: `"kind" = 'REGULAR'`,
})
@Index("uq_daily_puzzles_lichess_date", ["puzzleDate"], {
  unique: true,
  where: `"kind" = 'LICHESS_DAILY'`,
})
@Index("ix_daily_puzzles_date", ["puzzleDate"])
// Regular slots must have a level and position; Lichess daily slots must have neither.
@Check(
  "ck_daily_puzzles_kind_fields",
  `("kind" = 'REGULAR' AND "level" IS NOT NULL AND "position" IS NOT NULL AND "position" >= 1) OR ("kind" = 'LICHESS_DAILY' AND "level" IS NULL AND "position" IS NULL)`,
)
export class DailyPuzzle {
  @PrimaryGeneratedColumn("uuid", { primaryKeyConstraintName: "pk_daily_puzzles" })
  id!: string;

  /** Business date (Asia/Jerusalem), returned by the driver as "YYYY-MM-DD". */
  @Column({ name: "puzzle_date", type: "date" })
  puzzleDate!: string;

  @Column({ type: "enum", enum: DAILY_PUZZLE_KINDS, enumName: "daily_puzzle_kind" })
  kind!: DailyPuzzleKind;

  @Column({ type: "enum", enum: PUZZLE_LEVELS, enumName: "puzzle_level", nullable: true })
  level!: PuzzleLevel | null;

  /** 1..PUZZLES_PER_LEVEL within the level. */
  @Column({ type: "smallint", nullable: true })
  position!: number | null;

  // A foreign key is mapped twice on purpose: the plain column (puzzleId) lets code read or
  // set the ID without loading the related row; the relation (puzzle) is for joins.
  @Column({ name: "puzzle_id", type: "varchar", length: 16 })
  puzzleId!: string;

  // Relation<...> is needed with ES modules: it stops TypeScript from emitting a runtime
  // reference to the other class, which would fail for entities that import each other.
  @ManyToOne(() => Puzzle, { nullable: false })
  @JoinColumn({ name: "puzzle_id", foreignKeyConstraintName: "fk_daily_puzzles_puzzle" })
  puzzle!: Relation<Puzzle>;

  @Column({
    type: "enum",
    enum: DAILY_PUZZLE_STATUSES,
    enumName: "daily_puzzle_status",
    default: "ACTIVE",
  })
  status!: DailyPuzzleStatus;

  /** For a REPLACED slot: the slot that took its place. */
  @Column({ name: "replaced_by_id", type: "uuid", nullable: true })
  replacedById!: string | null;

  @ManyToOne(() => DailyPuzzle, { nullable: true })
  @JoinColumn({ name: "replaced_by_id", foreignKeyConstraintName: "fk_daily_puzzles_replaced_by" })
  replacedBy!: Relation<DailyPuzzle> | null;

  /** For a REPLACED slot: the admin who replaced it. */
  @Column({ name: "replaced_by_user_id", type: "uuid", nullable: true })
  replacedByUserId!: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({
    name: "replaced_by_user_id",
    foreignKeyConstraintName: "fk_daily_puzzles_replaced_by_user",
  })
  replacedByUser!: Relation<User> | null;

  @Column({ name: "replaced_at", type: "timestamptz", nullable: true })
  replacedAt!: Date | null;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;
}
