import { seedDevelopment } from "./development-seed.js";
import { FixtureError } from "./fixture-inventory.js";
import { ConfigurationError } from "../src/config.js";
seedDevelopment(process.env)
  .then((result) => process.stdout.write(`${JSON.stringify(result)}\n`))
  .catch((error: unknown) => {
    process.stderr.write(
      `${error instanceof FixtureError || error instanceof ConfigurationError ? error.message : "SEED_FAILED: check migrations and local database permissions"}\n`,
    );
    process.exitCode = 1;
  });
