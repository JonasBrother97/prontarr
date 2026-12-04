import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:45882";

export default defineConfig({
  testDir: ".",
  outputDir: "../test-results",
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    serviceWorkers: "block",
  },
  webServer: {
    command: "python3 -m http.server 45882 --bind 127.0.0.1 --directory dist",
    cwd: new URL("..", import.meta.url).pathname,
    url: baseURL,
    reuseExistingServer: false,
  },
});
