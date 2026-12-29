import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import type { Logger } from "pino";
import { pinoHttp } from "pino-http";

/**
 * Express middleware that:
 *  - gives every request a unique ID (req.id) and returns it in the X-Request-Id header,
 *    so a user-visible error can be matched to its log lines;
 *  - attaches a child logger to the request (req.log) that includes that ID automatically;
 *  - writes one summary line per finished request (method, URL, status, duration).
 *
 * The ID is always generated here. An incoming X-Request-Id header is ignored, because
 * a client could otherwise put arbitrary text into our logs.
 */
export function createHttpLogger(logger: Logger): RequestHandler {
  return pinoHttp({
    logger,
    genReqId: (_req, res) => {
      const id = randomUUID();
      res.setHeader("X-Request-Id", id);
      return id;
    },
    // Docker (and later the AWS load balancer) calls the health check every few seconds.
    // Logging each call would bury the interesting lines.
    autoLogging: { ignore: (req) => req.url?.startsWith("/api/health") ?? false },
    // Failures stand out in the logs: 5xx are errors, 4xx warnings.
    customLogLevel: (_req, res, error) => {
      if (error || res.statusCode >= 500) return "error";
      if (res.statusCode >= 400) return "warn";
      return "info";
    },
  });
}
