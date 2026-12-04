import { expect, it } from "vitest";
import {
  decisions,
  fixtureId,
  loadInventory,
  requireDraft,
  validateInventory,
  validateSnapshot,
} from "../scripts/fixture-inventory.js";
import { validateSeedEnvironment } from "../scripts/development-seed.js";
import { transitionInput } from "../src/markets/lifecycle.js";

it("retains 21 distinct source records, six drafts and fifteen reviewed exclusions", async () => {
  const records = await loadInventory();
  expect(records).toHaveLength(21);
  expect(decisions.filter((d) => d[2] !== null)).toHaveLength(6);
  const excluded = decisions.filter((d) => d[2] === null);
  expect(excluded).toHaveLength(15);
  for (const [id] of excluded)
    expect(() => requireDraft(id)).toThrow("REVIEW_REQUIRED");
  expect(records.every((r) => r.source && r.sourcePath)).toBe(true);
  expect(new Set(records.map((r) => fixtureId("market", r.id))).size).toBe(21);
  expect(fixtureId("event", "ipl-2027")).not.toBe(
    fixtureId("entity", "ipl-2027"),
  );
});
it("fails on missing, duplicate, changed or unmapped fixtures", async () => {
  const original = await loadInventory();
  for (const records of [
    original.slice(1),
    [...original, original[0]!],
    original.map((r, i) => (i === 0 ? { ...r, title: "Changed question" } : r)),
    original.map((r, i) => (i === 0 ? { ...r, id: "unknown" } : r)),
  ])
    expect(() => validateInventory(records)).toThrow();
  expect(() =>
    validateSnapshot(
      original.map((r, i) =>
        i === 0 ? { ...r, source: { date: "Different occurrence" } } : r,
      ),
      original,
    ),
  ).toThrow("FIXTURE_SOURCE_CHANGED");
});
it("blocks seed execution without explicit isolated development configuration", () => {
  const env = {
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://app:placeholder@127.0.0.1/raayo_test",
    MIGRATION_DATABASE_URL:
      "postgresql://migrator:placeholder@127.0.0.1/raayo_test",
    DATABASE_TLS: "disable",
    CORS_ORIGINS: "http://localhost:5178",
    SEED_DEVELOPMENT: "1",
  };
  expect(validateSeedEnvironment(env).url).toContain("/raayo_test");
  for (const change of [
    { NODE_ENV: "production", CORS_ORIGINS: "https://raayo.example" },
    { SEED_DEVELOPMENT: "0" },
    {
      DATABASE_URL: env.DATABASE_URL.replace("raayo_test", "production"),
      MIGRATION_DATABASE_URL: env.MIGRATION_DATABASE_URL.replace(
        "raayo_test",
        "production",
      ),
    },
    {
      DATABASE_TLS: "verify-full",
      DATABASE_URL: env.DATABASE_URL.replace("127.0.0.1", "remote.example"),
      MIGRATION_DATABASE_URL: env.MIGRATION_DATABASE_URL.replace(
        "127.0.0.1",
        "remote.example",
      ),
    },
  ])
    expect(() => validateSeedEnvironment({ ...env, ...change })).toThrow(
      "SEED_TARGET_DENIED",
    );
});
it("validates lifecycle commands without accepting client-controlled status metadata", () => {
  expect(() =>
    transitionInput.parse({
      marketId: fixtureId("market", "test"),
      expectedStatus: "DRAFT",
      targetStatus: "LIVE",
      reason: "",
      actorId: null,
      publishedAt: "now",
    }),
  ).toThrow();
});
