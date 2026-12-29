import { z } from "zod";

/**
 * Application configuration, read from environment variables and validated at startup.
 *
 * Why validate up front: a missing or malformed setting (for example PORT=abc) should stop
 * the process immediately with a clear message, instead of failing later in a confusing way
 * (a crash inside listen(), or a database error minutes after start).
 *
 * Each implementation step adds the variables it introduces. All of them are documented in
 * .env.example and backend/README.md.
 */

// z.coerce.number() turns the text of an environment variable into a number first.
// An empty or non-numeric value becomes 0 or NaN and then fails the int/min checks.
const portNumber = z.coerce
  .number({ error: "must be a whole number" })
  .int("must be a whole number")
  .min(1, "must be between 1 and 65535")
  .max(65535, "must be between 1 and 65535");

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: portNumber.default(3000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  DB_HOST: z.string().min(1, "is required"),
  DB_PORT: portNumber.default(5432),
  DB_NAME: z.string().min(1, "is required"),
  DB_USER: z.string().min(1, "is required"),
  DB_PASSWORD: z.string().min(1, "is required"),
});

export type LogLevel = z.output<typeof environmentSchema>["LOG_LEVEL"];

export interface DatabaseConfig {
  host: string;
  port: number;
  name: string;
  user: string;
  password: string;
}

export interface AppConfig {
  nodeEnv: "development" | "production" | "test";
  port: number;
  logLevel: LogLevel;
  db: DatabaseConfig;
}

/** Thrown when the environment is invalid. The message lists every problem at once. */
export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid configuration:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
    this.name = "ConfigError";
  }
}

/**
 * Validates the environment and returns a typed configuration object.
 *
 * Error messages name the variable and the rule, but never include the value itself,
 * because some values (DB_PASSWORD) are secrets.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = environmentSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => {
      const variable = issue.path.join(".");
      // A variable that is absent produces zod's generic "expected string" message.
      const message = env[variable] === undefined ? "is required" : issue.message;
      return `${variable} ${message}`;
    });
    throw new ConfigError(problems);
  }

  const values = result.data;
  return {
    nodeEnv: values.NODE_ENV,
    port: values.PORT,
    logLevel: values.LOG_LEVEL,
    db: {
      host: values.DB_HOST,
      port: values.DB_PORT,
      name: values.DB_NAME,
      user: values.DB_USER,
      password: values.DB_PASSWORD,
    },
  };
}

/**
 * For entry points (server, CLI commands): load the configuration or exit with code 1.
 *
 * The logger cannot be used here yet, because its level is itself part of the configuration,
 * so the message goes to stderr as plain text.
 */
export function loadConfigOrExit(): AppConfig {
  try {
    return loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
}
