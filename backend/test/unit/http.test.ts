import express, { type Express } from "express";
import request, { type Response } from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createApp } from "../../src/app.js";
import { errorHandler, JSON_BODY_LIMIT, notFoundHandler } from "../../src/http/errorHandler.js";
import { AppError, type ErrorResponseBody } from "../../src/http/errors.js";
import { createHttpLogger } from "../../src/http/httpLogger.js";
import { parseInput } from "../../src/http/validate.js";
import { createCapturingLogger, createSilentLogger } from "../helpers/logCapture.js";

/** supertest's response.body is untyped; error responses always have this shape. */
function errorOf(response: Response): ErrorResponseBody["error"] {
  return (response.body as ErrorResponseBody).error;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * An app with the same middleware order as createApp(), plus routes that exist only in this
 * test to trigger each kind of error.
 */
function createTestApp(logger = createSilentLogger()): Express {
  const app = express();
  app.use(createHttpLogger(logger));
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  app.post("/test/moves", (req, res) => {
    const body = parseInput(
      z.object({ move: z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/), expectedPly: z.int() }),
      req.body,
      "body",
    );
    res.json(body);
  });
  app.get("/test/conflict", () => {
    throw new AppError(409, "DAY_CLOSED", "This puzzle can no longer be played.");
  });
  app.get("/test/bug", () => {
    throw new Error("database password is hunter2");
  });
  app.get("/test/async-bug", async () => {
    await Promise.resolve();
    throw new Error("async failure");
  });

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

describe("request IDs", () => {
  it("returns a generated X-Request-Id on every response", async () => {
    const response = await request(createTestApp()).get("/test/conflict");
    expect(response.headers["x-request-id"]).toMatch(UUID_PATTERN);
  });

  it("ignores a client-supplied X-Request-Id", async () => {
    const response = await request(createTestApp())
      .get("/test/conflict")
      .set("X-Request-Id", "injected<script>");
    expect(response.headers["x-request-id"]).toMatch(UUID_PATTERN);
  });
});

describe("error responses", () => {
  it("turns an AppError into the standard body, including the request ID", async () => {
    const response = await request(createTestApp()).get("/test/conflict");
    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: {
        code: "DAY_CLOSED",
        message: "This puzzle can no longer be played.",
        requestId: response.headers["x-request-id"],
      },
    });
  });

  it("answers unknown routes with 404 NOT_FOUND", async () => {
    const response = await request(createTestApp()).get("/api/does-not-exist");
    expect(response.status).toBe(404);
    expect(errorOf(response).code).toBe("NOT_FOUND");
  });

  it("hides the details of unexpected errors from the client but logs them", async () => {
    const { logger, output } = createCapturingLogger();
    const response = await request(createTestApp(logger)).get("/test/bug");

    expect(response.status).toBe(500);
    expect(errorOf(response)).toEqual({
      code: "INTERNAL",
      message: "An unexpected error occurred.",
      requestId: response.headers["x-request-id"],
    });
    expect(JSON.stringify(response.body)).not.toContain("hunter2");
    // The operator still finds the real cause in the log, under the same request ID.
    expect(output()).toContain("database password is hunter2");
    expect(output()).toContain(response.headers["x-request-id"]);
  });

  it("also catches errors thrown by async handlers (Express 5)", async () => {
    const response = await request(createTestApp()).get("/test/async-bug");
    expect(response.status).toBe(500);
    expect(errorOf(response).code).toBe("INTERNAL");
  });

  it("rejects malformed JSON with 400 VALIDATION_ERROR", async () => {
    const response = await request(createTestApp())
      .post("/test/moves")
      .set("Content-Type", "application/json")
      .send('{"move": ');
    expect(response.status).toBe(400);
    expect(errorOf(response).code).toBe("VALIDATION_ERROR");
  });

  it("rejects bodies over the size limit with 413", async () => {
    const response = await request(createTestApp())
      .post("/test/moves")
      .send({ move: "e2e4", padding: "x".repeat(20_000) });
    expect(response.status).toBe(413);
    expect(errorOf(response).code).toBe("PAYLOAD_TOO_LARGE");
  });
});

describe("parseInput", () => {
  it("returns the typed, validated input", async () => {
    const response = await request(createTestApp())
      .post("/test/moves")
      .send({ move: "e7e8q", expectedPly: 2 });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ move: "e7e8q", expectedPly: 2 });
  });

  it("lists every invalid field with its location", async () => {
    const response = await request(createTestApp())
      .post("/test/moves")
      .send({ move: "e9e4", expectedPly: "two" });
    expect(response.status).toBe(400);
    expect(errorOf(response).code).toBe("VALIDATION_ERROR");
    expect(errorOf(response).details?.map((detail) => detail.path)).toEqual([
      "body.move",
      "body.expectedPly",
    ]);
  });
});

describe("logging", () => {
  it("never writes the Authorization header (bearer tokens) to the log", async () => {
    const { logger, output } = createCapturingLogger();
    await request(createTestApp(logger))
      .get("/test/conflict")
      .set("Authorization", "Bearer eyJ.secret-token.value");

    expect(output()).toContain("[REDACTED]");
    expect(output()).not.toContain("secret-token");
  });
});

describe("health endpoints", () => {
  it("GET /api/health reports the process as up without touching the database", async () => {
    let databaseChecked = false;
    const app = createApp({
      logger: createSilentLogger(),
      checkDatabase: () => {
        databaseChecked = true;
        return Promise.resolve();
      },
    });

    const response = await request(app).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
    expect(databaseChecked).toBe(false);
  });

  it("GET /api/health/ready returns 503 when the database check fails", async () => {
    const app = createApp({
      logger: createSilentLogger(),
      checkDatabase: () => Promise.reject(new Error("connection refused")),
    });

    const response = await request(app).get("/api/health/ready");
    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: "degraded", db: "down" });
  });
});
