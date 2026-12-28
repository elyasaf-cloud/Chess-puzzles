import { Router } from "express";

/**
 * Liveness: answers "is this process up?".
 *
 * It deliberately does not check the database. Docker and the AWS load balancer use it
 * to decide whether to replace a container, and a new container would not fix a database
 * outage. The readiness check that includes the database (GET /api/health/ready) comes
 * with the database connection in Step 2.
 */
export function createHealthRouter(): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    res.json({ status: "ok" });
  });

  return router;
}
