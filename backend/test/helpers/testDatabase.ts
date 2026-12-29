import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type { DataSource } from "typeorm";
import type { DatabaseConfig } from "../../src/config/env.js";
import { createDataSource } from "../../src/db/data-source.js";

/** Connection settings for a started container, in the application's config format. */
export function databaseConfigFor(container: StartedPostgreSqlContainer): DatabaseConfig {
  return {
    host: container.getHost(),
    port: container.getPort(),
    name: container.getDatabase(),
    user: container.getUsername(),
    password: container.getPassword(),
  };
}

/** Same image as the "db" service in docker-compose.yml. Keep the two in sync. */
export const POSTGRES_IMAGE = "postgres:18.7-alpine3.24";

export interface TestDatabase {
  container: StartedPostgreSqlContainer;
  /** Connected DataSource; migrations already applied unless `migrate: false`. */
  dataSource: DataSource;
  stop: () => Promise<void>;
}

/**
 * Starts a throwaway PostgreSQL container (via Docker) on a random free port and connects to it.
 *
 * Each test file gets its own fresh database, so tests never touch your local Compose data
 * and never depend on each other. Call `stop()` in afterAll to remove the container.
 */
export async function startTestDatabase(
  options: { migrate?: boolean } = {},
): Promise<TestDatabase> {
  const container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  const dataSource = createDataSource(databaseConfigFor(container));
  await dataSource.initialize();
  if (options.migrate ?? true) {
    await dataSource.runMigrations();
  }

  return {
    container,
    dataSource,
    stop: async () => {
      await dataSource.destroy();
      await container.stop();
    },
  };
}
