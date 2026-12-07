import { defineConfig, devices } from "@playwright/test";

const port = 3101;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests",
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: "list",
  use: {
    ...devices["Pixel 7"],
    baseURL,
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npm run dev -- --hostname 127.0.0.1 --port ${port}`,
    env: {
      TB_DEMO_MODE: "1",
      TB_DB_PATH: `.data/e2e-${process.pid}.sqlite`,
      TB_NEXT_DIR: ".next-e2e",
      TURSO_DATABASE_URL: "",
      TURSO_AUTH_TOKEN: "",
    },
    url: baseURL,
    timeout: 120_000,
  },
});
