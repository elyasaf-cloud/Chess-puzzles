import type { Logger } from "pino";
import { createLogger } from "../../src/logging/logger.js";

/**
 * A real application logger that writes into memory instead of stdout, so a test can check
 * what was (or was not) logged.
 */
export function createCapturingLogger(): { logger: Logger; output: () => string } {
  const chunks: string[] = [];
  const logger = createLogger("info", { write: (chunk: string) => chunks.push(chunk) });
  return { logger, output: () => chunks.join("") };
}

/** A logger that writes nothing, for tests that do not look at logs. */
export function createSilentLogger(): Logger {
  return createLogger("silent");
}
