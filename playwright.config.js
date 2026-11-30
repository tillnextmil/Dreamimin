/* ============================================================
   End-to-end tests (Playwright): the main user flows in a real
   browser against the real server, plus automated accessibility
   checks (axe). `npm run test:e2e` starts the server on its own
   port with a fresh database file, so it never touches
   data/dreamimin.db. CI runs these after the unit tests.
   ============================================================ */

const os = require("node:os");
const path = require("node:path");
const { defineConfig, devices } = require("@playwright/test");

const PORT = 3200;
const DB_FILE = path.join(os.tmpdir(), `dreamimin-e2e-${Date.now()}.db`);

module.exports = defineConfig({
  testDir: "e2e",
  /* the tests share one server and database, so they run one at a time */
  workers: 1,
  fullyParallel: false,
  /* training the planner takes a while, so a test can take up to two minutes */
  timeout: 120_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] }, grep: /@phone/ },
  ],
  webServer: {
    command: "node server/index.js",
    url: `http://localhost:${PORT}/api/goals`,
    env: { PORT: String(PORT), DB_FILE },
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
