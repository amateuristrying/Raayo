import { readFileSync } from "node:fs";
import { attest, jobSchema } from "./operator.js";
import { parseCanonical } from "./protocol.js";

try {
  const [jobFile, fixtures, journal] = process.argv.slice(2);
  const key = process.env.LOCAL_TEST_OPERATOR_KEY;
  if (!jobFile || !fixtures || !journal || !key)
    throw new Error("Missing local inputs");
  const result = attest(
    jobSchema.parse(parseCanonical(readFileSync(jobFile, "utf8"))),
    fixtures,
    journal,
    key,
  );
  process.stdout.write(
    JSON.stringify(result, (_, v: unknown) =>
      typeof v === "bigint" ? v.toString() : v,
    ),
  );
} catch {
  // Never echo attacker-controlled documents, keys or provider internals.
  process.stderr.write("Operator refused the local request\n");
  process.exitCode = 1;
}
