import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

// Replace the default Pixel 7 profile completely, including its touch and user-agent settings.
export default defineConfig({
  ...base,
  use: { baseURL: base.use?.baseURL, trace: "retain-on-failure" },
  grep: /@cross-browser/,
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-webkit", use: { ...devices["iPhone 13"] } },
    { name: "desktop-firefox", use: { ...devices["Desktop Firefox"] } },
  ],
});
