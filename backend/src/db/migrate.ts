import type { Logger } from "pino";
import type { DataSource } from "typeorm";

/**
 * Arbitrary but fixed number that identifies "schema migration" among PostgreSQL advisory
 * locks. Every process that migrates this database uses the same number.
 */
const MIGRATION_LOCK_ID = 4_204_281;

/**
 * Applies all pending migrations and returns the names of the ones that were applied.
 *
 * TypeORM itself does not prevent two processes from migrating at the same moment (for example
 * two overlapping deployments in AWS). So we first take a PostgreSQL *advisory lock*: a lock on
 * an application-chosen number rather than on a table. A second migrator waits here until the
 * first one finishes, then finds nothing left to do.
 *
 * The lock is taken on one dedicated connection and released on that same connection.
 * If the process dies, PostgreSQL releases it automatically when the connection closes.
 */
export async function runPendingMigrations(
  dataSource: DataSource,
  logger: Logger,
): Promise<string[]> {
  const lockConnection = dataSource.createQueryRunner();
  await lockConnection.connect();
  try {
    logger.info("Waiting for the migration lock");
    await lockConnection.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);
    try {
      const applied = await dataSource.runMigrations({ transaction: "all" });
      return applied.map((migration) => migration.name);
    } finally {
      await lockConnection.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]);
    }
  } finally {
    await lockConnection.release();
  }
}
