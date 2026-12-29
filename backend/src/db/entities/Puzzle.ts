import { Column, Entity, Index, PrimaryColumn } from "typeorm";
import { PUZZLE_SOURCES, type PuzzleSource } from "./enums.js";

/**
 * A Lichess puzzle, stored in the Lichess database format (docs/lichess-integration.md):
 * `fen` is the position BEFORE the opponent's move, and `moves[0]` is that opponent move.
 * The player's solution is `moves[1..]`. Moves use UCI notation, e.g. "e2e4" or "e7e8q".
 *
 * There is no difficulty column: the level is derived from `rating` using the configured
 * ranges, so changing a range never leaves stale data.
 */
@Entity({ name: "puzzles" })
@Index("ix_puzzles_rating", ["rating"])
export class Puzzle {
  /** The Lichess puzzle ID, e.g. "00sHx". */
  @PrimaryColumn({ type: "varchar", length: 16, primaryKeyConstraintName: "pk_puzzles" })
  id!: string;

  @Column({ type: "text" })
  fen!: string;

  @Column({ type: "text", array: true })
  moves!: string[];

  @Column({ type: "smallint" })
  rating!: number;

  // The next three are not provided by the Lichess daily-puzzle API, hence nullable.
  @Column({ name: "rating_deviation", type: "smallint", nullable: true })
  ratingDeviation!: number | null;

  @Column({ type: "smallint", nullable: true })
  popularity!: number | null;

  @Column({ name: "nb_plays", type: "integer", nullable: true })
  nbPlays!: number | null;

  @Column({ type: "text", array: true })
  themes!: string[];

  @Column({ name: "opening_tags", type: "text", array: true })
  openingTags!: string[];

  @Column({ name: "game_url", type: "text", nullable: true })
  gameUrl!: string | null;

  @Column({ type: "enum", enum: PUZZLE_SOURCES, enumName: "puzzle_source" })
  source!: PuzzleSource;

  @Column({ name: "imported_at", type: "timestamptz" })
  importedAt!: Date;
}
