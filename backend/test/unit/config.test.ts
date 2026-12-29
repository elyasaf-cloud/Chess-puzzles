import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../../src/config/env.js";

/** The smallest valid environment: only the variables without defaults. */
const validEnv = {
  DB_HOST: "db",
  DB_NAME: "chessdaily",
  DB_USER: "chessdaily",
  DB_PASSWORD: "super-secret-password",
};

/** Returns the list of problems from loadConfig, or fails the test if it did not throw. */
function problemsFor(env: NodeJS.ProcessEnv): string[] {
  try {
    loadConfig(env);
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError);
    return (error as ConfigError).problems;
  }
  throw new Error("Expected loadConfig to throw");
}

describe("loadConfig", () => {
  it("applies defaults and returns a typed configuration", () => {
    expect(loadConfig(validEnv)).toEqual({
      nodeEnv: "development",
      port: 3000,
      logLevel: "info",
      db: {
        host: "db",
        port: 5432,
        name: "chessdaily",
        user: "chessdaily",
        password: "super-secret-password",
      },
    });
  });

  it("reads numbers from their text form", () => {
    const config = loadConfig({ ...validEnv, PORT: "8081", DB_PORT: "5433" });
    expect(config.port).toBe(8081);
    expect(config.db.port).toBe(5433);
  });

  // An invalid port must stop the process with a clear message, instead of crashing
  // later inside listen() with ERR_SOCKET_BAD_PORT.
  it.each([
    ["abc", "must be a whole number"],
    ["", "must be between 1 and 65535"],
    ["0", "must be between 1 and 65535"],
    ["70000", "must be between 1 and 65535"],
    ["30.5", "must be a whole number"],
  ])("rejects PORT=%j", (port, expectedMessage) => {
    const problems = problemsFor({ ...validEnv, PORT: port });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^PORT /);
    expect(problems[0]).toContain(expectedMessage);
  });

  it("lists every missing required variable at once", () => {
    expect(problemsFor({})).toEqual([
      "DB_HOST is required",
      "DB_NAME is required",
      "DB_USER is required",
      "DB_PASSWORD is required",
    ]);
  });

  it("rejects unknown LOG_LEVEL and NODE_ENV values", () => {
    const problems = problemsFor({ ...validEnv, LOG_LEVEL: "verbose", NODE_ENV: "staging" });
    expect(problems.map((problem) => problem.split(" ")[0])).toEqual(["NODE_ENV", "LOG_LEVEL"]);
  });

  it("never includes values in its messages, because some are secrets", () => {
    const secret = "not-a-number-but-a-secret";
    const problems = problemsFor({ ...validEnv, DB_PORT: secret, DB_PASSWORD: "" });
    expect(problems.join("\n")).not.toContain(secret);
  });
});
