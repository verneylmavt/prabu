import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

const port = 3101;
const baseURL = `http://127.0.0.1:${port}`;
const inboxEmails = ["recovery-one@example.test", "recovery-two@example.test", "recovery-access@example.test",
  "warga@example.test", "kader@example.test", "petugas@example.test"];
process.env.TB_E2E_DB_PATH ??= `.data/e2e-${process.pid}.sqlite`;
process.env.TB_TEST_INBOXES ??= JSON.stringify(Object.fromEntries(inboxEmails.map((email) => [email, randomBytes(32).toString("base64url")])));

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
      TB_DB_PATH: process.env.TB_E2E_DB_PATH,
      TB_PREVIEW_MODE: "1",
      TB_TEST_INBOXES: process.env.TB_TEST_INBOXES,
      TB_NEXT_DIR: ".next-e2e",
      TURSO_DATABASE_URL: "",
      TURSO_AUTH_TOKEN: "",
    },
    url: baseURL,
    timeout: 120_000,
  },
});
