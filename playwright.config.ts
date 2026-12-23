import { defineConfig, devices } from "@playwright/test";
import { testDatabaseUrl } from "./tests/integration/test-database.ts";

const PORT = 3101;
const isCI = Boolean(process.env.CI);
/** A site that is already running, such as the container or the published one. */
const site = process.env.SITE;

/** Without a site, starts the production build, so "pnpm build" comes first. */
export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: site ? undefined : "./tests/e2e/global-setup.ts",
  fullyParallel: true,
  workers: 2,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  // Some tests go through the whole month, and one of them presses Tab all the way.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: site ?? `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: devices["Desktop Chrome"] },
    { name: "phone", use: devices["Pixel 7"], testMatch: "month.spec.ts" },
  ],
  webServer: site
    ? undefined
    : {
        command: `node scripts/migrate.ts && pnpm start -p ${PORT}`,
        url: `http://localhost:${PORT}/robots.txt`,
        env: {
          DATABASE_URL: testDatabaseUrl(),
          DATABASE_URL_UNPOOLED: testDatabaseUrl(),
        },
      },
});
