import { defineConfig } from "vitest/config";

/**
 * Two groups ("projects") of tests:
 *  - unit:        pure logic and HTTP behavior with fakes; no Docker needed; seconds.
 *  - integration: against a real, throwaway PostgreSQL started by Testcontainers (Docker
 *                 must be running). The first run downloads the PostgreSQL image.
 *
 *   npm test                  both
 *   npm run test:unit         unit only
 *   npm run test:integration  integration only
 */
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: ["test/unit/**/*.test.ts"],
        },
      },
      {
        test: {
          name: "integration",
          include: ["test/integration/**/*.test.ts"],
          // Starting a database container takes a few seconds.
          testTimeout: 30_000,
          hookTimeout: 120_000,
        },
      },
    ],
  },
});
