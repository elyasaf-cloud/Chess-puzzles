import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { createSilentLogger } from "../helpers/logCapture.js";
import { startTestDatabase, type TestDatabase } from "../helpers/testDatabase.js";

let db: TestDatabase;

beforeAll(async () => {
  db = await startTestDatabase();
});

afterAll(async () => {
  await db?.stop();
});

describe("GET /api/health/ready with a real database", () => {
  it("reports the database as up", async () => {
    // The same check that server.ts passes to the app.
    const app = createApp({
      logger: createSilentLogger(),
      checkDatabase: async () => {
        await db.dataSource.query("SELECT 1");
      },
    });

    const response = await request(app).get("/api/health/ready");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok", db: "up" });
  });
});
