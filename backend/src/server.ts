import { createApp } from "./app.js";
import { loadConfigOrExit } from "./config/env.js";
import { createDataSource } from "./db/data-source.js";
import { createLogger } from "./logging/logger.js";

/**
 * Entry point: validate configuration, connect to the database, start the HTTP server,
 * and shut everything down cleanly when the container is stopped.
 */

// 1. Configuration. Exits with a clear message if anything is missing or invalid
//    (for example PORT=abc), before any other work is done.
const config = loadConfigOrExit();
const logger = createLogger(config.logLevel);

// Last-resort handlers: a bug that escapes every try/catch is logged as one JSON line
// (instead of Node's plain-text crash output) before the process exits. ECS / Docker then
// start a fresh container.
process.on("uncaughtException", (error) => {
  logger.fatal({ err: error }, "Uncaught exception");
  process.exit(1);
});
process.on("unhandledRejection", (reason) => {
  logger.fatal({ err: reason }, "Unhandled promise rejection");
  process.exit(1);
});

// 2. Database. If it cannot be reached at startup, exit with an error: Docker Compose shows
//    the failure, and in AWS, ECS keeps retrying with a new task.
const dataSource = createDataSource(config.db);
try {
  await dataSource.initialize();
} catch (error) {
  logger.fatal({ err: error }, "Cannot connect to the database");
  process.exit(1);
}

// Refuse to run against an outdated schema: the code would fail on missing tables or
// columns in confusing ways. Migrations are a separate step (the "migrate" container).
if (await dataSource.showMigrations()) {
  logger.fatal(
    "The database schema is not up to date. Run the migrations first (npm run migrate).",
  );
  await dataSource.destroy();
  process.exit(1);
}

// 3. HTTP server.
const app = createApp({
  logger,
  checkDatabase: async () => {
    await dataSource.query("SELECT 1");
  },
});

const server = app.listen(config.port, (error?: Error) => {
  // Startup errors arrive here. In plain Node.js they are emitted only as the server's
  // "error" event, but Express 5's app.listen() registers this callback for that event
  // (server.once("error", callback)), e.g. for a port already in use (EADDRINUSE).
  // An invalid PORT cannot get this far: loadConfigOrExit() rejects it above.
  if (error) {
    logger.fatal({ err: error }, "Failed to start the server");
    process.exit(1);
  }
  logger.info({ port: config.port }, "Backend listening");
});

/**
 * Docker and ECS send SIGTERM to stop a container and kill it if it is still running after a
 * grace period (30 seconds by default). close() stops accepting new connections and waits for
 * running requests to finish; then the database pool is closed. Node.js exits by itself once
 * nothing is left to do.
 */
function shutdown(signal: NodeJS.Signals): void {
  logger.info({ signal }, "Shutting down");
  server.close(() => {
    dataSource
      .destroy()
      .then(() => logger.info("Shutdown complete"))
      .catch((error: unknown) => {
        logger.error({ err: error }, "Error while closing the database connection");
        process.exitCode = 1;
      });
  });
}

// "once": a second Ctrl+C falls back to the default behavior and exits immediately.
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
