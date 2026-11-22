import { defineConfig, devices } from "@playwright/test";

/**
 * E2E tests run against a production build (`pnpm build && pnpm start`).
 * CI installs Playwright's Chromium; locally you can point at an installed
 * Chrome with PLAYWRIGHT_CHROME_PATH=/usr/bin/google-chrome.
 */
const executablePath = process.env.PLAYWRIGHT_CHROME_PATH;
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  // Auth flows hash passwords (scrypt, deliberately slow); allow headroom under parallel load.
  timeout: 60_000,
  workers: process.env.CI ? 2 : 4,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    launchOptions: executablePath ? { executablePath } : undefined,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "pnpm start",
        url: `${baseURL}/api/health`,
        reuseExistingServer: true,
        timeout: 60_000,
        // Test-only switches; env validation rejects them when APP_ENV=production.
        env: { MAIL_DEV_DIR: ".e2e-mail", DISABLE_RATE_LIMITS: "1" },
      },
});
