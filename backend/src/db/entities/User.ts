import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from "typeorm";

/**
 * A person who signed in with Microsoft Entra ID.
 *
 * No password and no roles are stored: Entra handles sign-in, and roles are read from the
 * access token on every request, so removing a role in Entra takes effect immediately.
 */
@Entity({ name: "users" })
@Unique("uq_users_entra_object_id", ["entraObjectId"])
export class User {
  @PrimaryGeneratedColumn("uuid", { primaryKeyConstraintName: "pk_users" })
  id!: string;

  /** The token's "oid" claim: stable for this person in this tenant. */
  @Column({ name: "entra_object_id", type: "uuid" })
  entraObjectId!: string;

  /** The token's "name" claim; refreshed on every sign-in. Shown on leaderboards. */
  @Column({ name: "display_name", type: "varchar", length: 200 })
  displayName!: string;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;

  @Column({ name: "last_seen_at", type: "timestamptz" })
  lastSeenAt!: Date;
}
