import { defineConfig } from "@playwright/test";
const uiPort = Number(process.env.CATALOG_UI_PORT ?? 5183);
const apiPort = Number(process.env.CATALOG_API_PORT ?? 4013);
const authPort = Number(process.env.CATALOG_AUTH_PORT ?? 4014);
const baseURL = `http://127.0.0.1:${uiPort}`;
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/catalog.spec.ts",
  workers: 1,
  timeout: 30000,
  use: {
    baseURL,
    channel: "chrome",
    viewport: { width: 1440, height: 960 },
    reducedMotion: "reduce",
  },
  webServer: [
    {
      command: `NODE_ENV=test CATALOG_UI_PORT=${uiPort} CATALOG_API_PORT=${apiPort} CATALOG_AUTH_PORT=${authPort} node --import tsx test/catalog-browser-server.ts`,
      cwd: "./services/api",
      url: `http://127.0.0.1:${apiPort}/health/ready`,
      reuseExistingServer: false,
      timeout: 60000,
    },
    {
      command: `VITE_DEMO_MODE=false VITE_API_URL=http://127.0.0.1:${apiPort} VITE_SUPABASE_URL=http://127.0.0.1:${authPort} VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_controlled_test npm run dev -- --host 127.0.0.1 --port ${uiPort} --strictPort`,
      url: baseURL,
      reuseExistingServer: false,
    },
  ],
});
