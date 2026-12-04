import { ConfigurationError } from "../src/config.js";
import { migrate } from "./migration-runner.js";

migrate(process.env)
  .then((migrations) => {
    process.stdout.write(`Applied ${migrations.length} migration(s).\n`);
  })
  .catch((error: unknown) => {
    process.stderr.write(
      `${error instanceof ConfigurationError ? error.message : "MIGRATION_FAILED: inspect database availability and role permissions"}\n`,
    );
    process.exitCode = 1;
  });
