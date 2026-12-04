import { describe, expect, it } from "vitest";
import { ConfigurationError, loadConfig, migrationUrl } from "../src/config.js";

export const testEnv = {
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgresql://app:secret@127.0.0.1:55432/raayo_test",
  DATABASE_TLS: "disable",
  CORS_ORIGINS: "http://127.0.0.1:5178",
};

describe("configuration", () => {
  it("validates explicit origins and bounded defaults", () => {
    const config = loadConfig(testEnv);
    expect(config.PORT).toBe(3001);
    expect(config.CORS_ORIGINS).toEqual(["http://127.0.0.1:5178"]);
  });
  it.each([
    { DATABASE_URL: "" },
    { DATABASE_URL: "not-a-url-secret" },
    { DATABASE_URL: "postgresql://app%ZZ:secret@127.0.0.1/test" },
    { DATABASE_URL: "https://user:secret@db/test" },
    { DATABASE_URL: "postgresql://app:secret@db/test?sslmode=no-verify" },
    { DATABASE_URL: "postgresql://app:secret@db/test" },
    { PORT: "0" },
    { DATABASE_POOL_MAX: "999" },
    { DATABASE_TIMEOUT_MS: "999999" },
    { CORS_ORIGINS: "*" },
    { CORS_ORIGINS: "invalid-secret" },
    { CORS_ORIGINS: "https://example.com/path" },
    { NODE_ENV: "production" },
    { BODY_LIMIT_BYTES: "0" },
    { RATE_LIMIT_MAX: "0" },
  ])("rejects invalid configuration without values: %j", (invalid) => {
    expect(() => loadConfig({ ...testEnv, ...invalid })).toThrow(
      ConfigurationError,
    );
    try {
      loadConfig({ ...testEnv, ...invalid });
    } catch (error) {
      expect(String(error)).not.toContain("secret");
    }
  });
  it("requires verified TLS for a remote database and HTTPS production origins", () => {
    expect(
      loadConfig({
        ...testEnv,
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://app:secret@db.example/raayo",
        DATABASE_TLS: "verify-full",
        CORS_ORIGINS: "https://raayo.example",
      }).DATABASE_TLS,
    ).toBe("verify-full");
  });
  it("requires distinct migration credentials for the same database", () => {
    expect(() =>
      migrationUrl({
        ...testEnv,
        MIGRATION_DATABASE_URL: testEnv.DATABASE_URL,
      }),
    ).toThrow(ConfigurationError);
    expect(() =>
      migrationUrl({
        ...testEnv,
        MIGRATION_DATABASE_URL: "postgresql://migrator:secret@remote/other",
      }),
    ).toThrow(ConfigurationError);
    expect(() =>
      migrationUrl({ ...testEnv, MIGRATION_DATABASE_URL: "secret" }),
    ).toThrow(ConfigurationError);
    expect(
      migrationUrl({
        ...testEnv,
        MIGRATION_DATABASE_URL: testEnv.DATABASE_URL.replace(
          "app:",
          "migrator:",
        ),
      }),
    ).toContain("migrator");
  });
});
