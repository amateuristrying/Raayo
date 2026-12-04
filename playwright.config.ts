import { defineConfig } from "@playwright/test";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 5178);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  testIgnore: "**/catalog.spec.ts",
  timeout: 90_000,
  workers: 1,
  use: {
    baseURL,
    channel: "chrome",
    viewport: { width: 1440, height: 960 },
    launchOptions: { args: ["--enable-unsafe-webgpu"] },
  },
  webServer: {
    command: `VITE_DEMO_MODE=true npm run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
