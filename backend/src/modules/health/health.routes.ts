import { Router } from "express";

/** Checks that the database answers; rejects if it does not. */
export type DatabaseCheck = () => Promise<void>;

/** How long readiness waits for the database before reporting it as down. */
const DATABASE_CHECK_TIMEOUT_MS = 2_000;

/**
 * Two health endpoints with different jobs:
 *
 * GET /api/health (liveness) answers "is this process up?". It deliberately does not check
 * the database. Docker and the AWS load balancer use it to decide whether to replace a
 * container, and a new container would not fix a database outage.
 *
 * GET /api/health/ready (readiness) also checks the database, for people and monitoring:
 * "can this instance actually serve requests right now?".
 */
export function createHealthRouter(checkDatabase: DatabaseCheck): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    res.json({ status: "ok" });
  });

  router.get("/ready", async (req, res) => {
    try {
      await withTimeout(checkDatabase(), DATABASE_CHECK_TIMEOUT_MS);
      res.json({ status: "ok", db: "up" });
    } catch (error) {
      req.log.warn({ err: error }, "Readiness check: database unavailable");
      res.status(503).json({ status: "degraded", db: "down" });
    }
  });

  return router;
}

/** Rejects if `promise` has not settled within `ms` milliseconds. */
async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
