import express, { type Express } from "express";
import type { Logger } from "pino";
// Node's ES modules need the ".js" extension: it names the compiled file, not the .ts source.
import { errorHandler, JSON_BODY_LIMIT, notFoundHandler } from "./http/errorHandler.js";
import { createHttpLogger } from "./http/httpLogger.js";
import { createHealthRouter, type DatabaseCheck } from "./modules/health/health.routes.js";

/**
 * Everything the app needs from the outside world, passed in rather than created here.
 * server.ts passes the real implementations; tests pass silent loggers, fakes or a test
 * database. Later steps add more (token verifier, activity logger, clock).
 */
export interface AppDependencies {
  logger: Logger;
  checkDatabase: DatabaseCheck;
}

/**
 * Builds the Express application without opening a network port, so tests can send requests
 * to it in memory (supertest).
 *
 * The order of app.use(...) calls is the order every request passes through.
 */
export function createApp(deps: AppDependencies): Express {
  const app = express();

  // Do not advertise the framework in every response ("X-Powered-By: Express").
  app.disable("x-powered-by");

  // 1. Request ID + request logging (first, so everything after it can log with the ID).
  app.use(createHttpLogger(deps.logger));
  // 2. Parse JSON bodies into req.body, with a size limit.
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  // 3. Feature routes.
  app.use("/api/health", createHealthRouter(deps.checkDatabase));

  // 4. Nothing matched: 404 in the standard error format.
  app.use(notFoundHandler);
  // 5. Every error ends here and becomes the standard error response.
  app.use(errorHandler);

  return app;
}
