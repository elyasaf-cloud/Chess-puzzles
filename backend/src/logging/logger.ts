import { pino, type DestinationStream, type Logger } from "pino";
import type { LogLevel } from "../config/env.js";

/**
 * Application logger: one JSON object per line on stdout.
 *
 * Locally you read it with `docker compose logs -f backend`. In AWS, the ECS awslogs driver
 * sends stdout to CloudWatch Logs, where the JSON fields can be searched. The application
 * never talks to CloudWatch directly.
 *
 * @param destination Where to write. Defaults to stdout; tests pass an in-memory stream.
 */
export function createLogger(level: LogLevel, destination?: DestinationStream): Logger {
  const options = {
    level,
    // Added to every line, so logs from several services can be told apart.
    base: { service: "chessdaily-backend" },
    // "2026-12-28T10:15:02.120Z" instead of milliseconds since 1970.
    timestamp: pino.stdTimeFunctions.isoTime,
    // "level":"info" instead of pino's numeric "level":30, which is easier to read and filter.
    formatters: { level: (label: string) => ({ level: label }) },
    // Security: never write credentials to the logs, even if a request carries them.
    // From Step 3 every API request has an "Authorization: Bearer <token>" header.
    redact: {
      paths: ["req.headers.authorization", "req.headers.cookie", 'res.headers["set-cookie"]'],
      censor: "[REDACTED]",
    },
  };
  return destination ? pino(options, destination) : pino(options);
}
