import { mkdir, writeFile } from "node:fs/promises";
import { unlinkSync } from "node:fs";
import { disposableDatabase } from "./disposable-database.js";

async function main() {
  // This command always owns a native disposable cluster, never an external service.
  const database = await disposableDatabase("");
  const path = ".local-data/database.env";
  try {
    await mkdir(".local-data", { recursive: true, mode: 0o700 });
    await writeFile(
      path,
      Object.entries(database.env)
        .map(([key, value]) => `${key}=${value}`)
        .join("\n") + "\n",
      { mode: 0o600, flag: "wx" },
    );
  } catch {
    await database.close();
    throw new Error("LOCAL_CONFIG_EXISTS_OR_UNWRITABLE");
  }
  process.stdout.write(
    "Disposable PostgreSQL started. Private configuration: .local-data/database.env\nKeep this terminal open; Ctrl-C removes this disposable database.\n",
  );
  // embedded-postgres owns asynchronous signal cleanup. A competing signal
  // handler can lose the race to its process.exit(), so remove our file on exit.
  process.once("exit", () => {
    try {
      unlinkSync(path);
    } catch {
      process.stderr.write("LOCAL_CONFIG_CLEANUP_FAILED\n");
    }
  });
}
main().catch(() => {
  process.stderr.write(
    "LOCAL_DATABASE_FAILED: check test service or existing local configuration\n",
  );
  process.exitCode = 1;
});
