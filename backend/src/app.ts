import express, { type Express } from "express";
// Node's ES modules need the ".js" extension: it names the compiled file, not the .ts source.
import { createHealthRouter } from "./modules/health/health.routes.js";

/**
 * Builds the Express application without opening a network port.
 *
 * Keeping this apart from server.ts lets tests (Step 2) send requests to the app in memory.
 */
export function createApp(): Express {
  const app = express();

  // Do not advertise the framework in every response ("X-Powered-By: Express").
  app.disable("x-powered-by");

  app.use("/api/health", createHealthRouter());

  return app;
}
