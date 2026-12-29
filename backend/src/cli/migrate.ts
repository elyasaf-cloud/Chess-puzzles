import { loadConfigOrExit } from "../config/env.js";
import { createDataSource } from "../db/data-source.js";
import { runPendingMigrations } from "../db/migrate.js";
import { createLogger } from "../logging/logger.js";

/**
 * Command: apply pending database migrations, then exit.
 *
 *   node dist/cli/migrate.js          (npm run migrate)
 *
 * Locally, the one-off "migrate" container runs this before the backend starts.
 * In AWS, the deployment pipeline runs it as a one-off ECS task before updating the service.
 * Exit code 0 = schema is up to date; 1 = failure (nothing was applied, the transaction
 * rolled back), so a deployment can stop before starting code that needs the new schema.
 */
const config = loadConfigOrExit();
const logger = createLogger(config.logLevel);
const dataSource = createDataSource(config.db);

try {
  await dataSource.initialize();
  const applied = await runPendingMigrations(dataSource, logger);
  if (applied.length > 0) {
    logger.info({ migrations: applied }, `Applied ${applied.length} migration(s)`);
  } else {
    logger.info("Database schema is already up to date");
  }
} catch (error) {
  logger.fatal({ err: error }, "Migration failed");
  process.exitCode = 1;
} finally {
  if (dataSource.isInitialized) {
    await dataSource.destroy();
  }
}
