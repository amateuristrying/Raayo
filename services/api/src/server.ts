import { buildApp } from "./app.js";
import { ConfigurationError, loadConfig } from "./config.js";
import { createShutdown } from "./shutdown.js";

async function main() {
  const config = loadConfig();
  const app = await buildApp(config);
  const stop = createShutdown({
    close: () => app.close(),
    timeoutMs: config.SHUTDOWN_TIMEOUT_MS,
    report: (code) =>
      app.log.error({ code }, "Shutdown did not complete normally"),
    fail: () => {
      process.exitCode = 1;
    },
    terminate: () => process.exit(1),
  });
  process.once("SIGTERM", () => {
    void stop();
  });
  process.once("SIGINT", () => {
    void stop();
  });
  try {
    await app.listen({ port: config.PORT, host: config.HOST });
  } catch {
    await stop();
    throw new Error("API_START_FAILED");
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof ConfigurationError ? error.message : "API startup failed"}\n`,
  );
  process.exitCode = 1;
});
