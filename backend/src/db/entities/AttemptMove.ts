import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  type Relation,
} from "typeorm";
import { PuzzleAttempt } from "./PuzzleAttempt.js";

/**
 * Raw record of every legal move submitted during an attempt (correct or not), kept for
 * audit and debugging. The attempt's `mistakes` counter is the fast summary of it.
 */
@Entity({ name: "attempt_moves" })
@Unique("uq_attempt_moves_attempt_seq", ["attemptId", "seq"])
export class AttemptMove {
  // bigint because this table grows fastest. The pg driver returns bigint values as strings,
  // since they may not fit in a JavaScript number.
  @PrimaryGeneratedColumn("identity", {
    type: "bigint",
    generatedIdentity: "ALWAYS",
    primaryKeyConstraintName: "pk_attempt_moves",
  })
  id!: string;

  @Column({ name: "attempt_id", type: "uuid" })
  attemptId!: string;

  // Deleting an attempt deletes its moves.
  @ManyToOne(() => PuzzleAttempt, { nullable: false, onDelete: "CASCADE" })
  @JoinColumn({ name: "attempt_id", foreignKeyConstraintName: "fk_attempt_moves_attempt" })
  attempt!: Relation<PuzzleAttempt>;

  /** 1, 2, 3, ... within the attempt. */
  @Column({ type: "integer" })
  seq!: number;

  /** The attempt's ply when this move was submitted. */
  @Column({ type: "smallint" })
  ply!: number;

  @Column({ name: "move_uci", type: "varchar", length: 5 })
  moveUci!: string;

  @Column({ name: "is_correct", type: "boolean" })
  isCorrect!: boolean;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;
}
