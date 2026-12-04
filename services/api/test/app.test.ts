import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createLogger } from "../src/logging.js";

const env = {
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgresql://app:database-secret@127.0.0.1:55432/test",
  DATABASE_TLS: "disable",
  CORS_ORIGINS: "http://localhost:5178",
};
const apps: Awaited<ReturnType<typeof buildApp>>[] = [];
async function setup(
  overrides: NodeJS.ProcessEnv = {},
  ready = true,
  logLines?: string[],
) {
  const config = loadConfig({ ...env, ...overrides });
  const database = {
    ready: vi.fn(async () => ready),
    close: vi.fn(async () => {}),
  };
  const app = await buildApp(config, {
    database,
    ...(logLines
      ? {
          logger: createLogger(config, {
            write: (line) => {
              logLines.push(line);
            },
          }),
        }
      : {}),
  });
  apps.push(app);
  return { app, database };
}
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe("HTTP runtime (database doubles only for unit isolation)", () => {
  it("loads compatible plugins, separates liveness and readiness, closes dependencies", async () => {
    const { app, database } = await setup({}, false);
    expect((await app.inject("/health/live")).json()).toEqual({ status: "ok" });
    expect(database.ready).not.toHaveBeenCalled();
    const ready = await app.inject("/health/ready");
    expect(ready.statusCode).toBe(503);
    expect(ready.json().error.code).toBe("DATABASE_UNAVAILABLE");
    await app.close();
    expect(database.close).toHaveBeenCalledOnce();
  });
  it("documents only real endpoints and response schemas", async () => {
    const { app } = await setup();
    const response = await app.inject("/api/v1/openapi.json");
    expect(response.statusCode).toBe(200);
    const document = response.json();
    expect(Object.keys(document.paths).sort()).toEqual([
      "/api/v1/categories",
      "/api/v1/categories/{slug}",
      "/api/v1/events",
      "/api/v1/events/{slug}",
      "/api/v1/market-drafts",
      "/api/v1/markets",
      "/api/v1/markets/{id}/review",
      "/api/v1/markets/{slug}",
      "/api/v1/markets/{slug}/history",
      "/api/v1/markets/{slug}/quote",
      "/api/v1/me",
      "/api/v1/me/activity",
      "/api/v1/me/markets",
      "/api/v1/me/portfolio",
      "/api/v1/me/saved",
      "/api/v1/me/saved/{type}/{id}",
      "/api/v1/me/wallet",
      "/api/v1/predictions",
      "/api/v1/review/categories",
      "/api/v1/review/events",
      "/api/v1/review/markets/{id}/resolve",
      "/api/v1/review/publication",
      "/api/v1/review/queue",
      "/health/live",
      "/health/ready",
    ]);
    expect(document.paths["/health/ready"].get.responses["503"]).toBeDefined();
    expect(document.paths["/api/v1/me"].get.security).toEqual([
      { bearerAuth: [] },
    ]);
    expect(document.paths["/api/v1/me"].patch.requestBody).toBeDefined();
    expect(document.paths["/health/live"].get.security).toBeUndefined();
    expect(
      document.paths["/health/live"].get.responses["200"].content[
        "application/json"
      ].schema.properties.status.enum,
    ).toEqual(["ok"]);
  });
  it("sets security headers and server-owned request IDs", async () => {
    const { app } = await setup();
    const response = await app.inject({
      url: "/health/live",
      headers: { "x-request-id": "forged" },
    });
    expect(response.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(response.headers["content-security-policy"]).toBeTruthy();
    expect(response.headers["cache-control"]).toBe("no-store");
  });
  it("allows explicit browser origins, rejects others including preflight", async () => {
    const { app } = await setup();
    const allowed = await app.inject({
      url: "/health/live",
      headers: { origin: "http://localhost:5178" },
    });
    expect(allowed.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5178",
    );
    expect(allowed.headers["access-control-allow-credentials"]).toBeUndefined();
    const preflight = await app.inject({
      method: "OPTIONS",
      url: "/health/live",
      headers: {
        origin: "http://localhost:5178",
        "access-control-request-method": "GET",
      },
    });
    expect(preflight.statusCode).toBe(204);
    const malformed = await app.inject({
      method: "OPTIONS",
      url: "/health/live",
      headers: { origin: "http://localhost:5178" },
    });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json().error.code).toBe("INVALID_REQUEST");
    for (const method of ["GET", "OPTIONS"] as const) {
      const denied = await app.inject({
        method,
        url: "/health/live",
        headers: {
          origin: "https://evil.example",
          "access-control-request-method": "GET",
        },
      });
      expect(denied.statusCode).toBe(403);
      expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
      expect(denied.json().error.code).toBe("ORIGIN_DENIED");
    }
  });
  it("limits requests without trusting spoofed forwarding headers", async () => {
    const { app } = await setup({ RATE_LIMIT_MAX: "2" });
    await app.inject("/health/live");
    await app.inject("/health/live");
    const response = await app.inject({
      url: "/health/live",
      headers: { "x-forwarded-for": "198.51.100.12" },
    });
    expect(response.statusCode).toBe(429);
    expect(response.json().error.code).toBe("RATE_LIMITED");
    expect(response.headers["retry-after"]).toBeTruthy();
  });
  it("rejects invalid bodies, oversized bodies and unsupported media", async () => {
    const { app } = await setup({ BODY_LIMIT_BYTES: "1024" });
    app.post(
      "/test-only",
      { schema: { body: z.object({ name: z.string().max(10) }).strict() } },
      async () => ({ ok: true }),
    );
    for (const [payload, contentType, status] of [
      ["{", "application/json", 400],
      ["{}", "application/json", 400],
      [JSON.stringify({ name: "a".repeat(2000) }), "application/json", 413],
      ["<xml/>", "application/xml", 415],
    ] as const) {
      const response = await app.inject({
        method: "POST",
        url: "/test-only",
        headers: { "content-type": contentType },
        payload,
      });
      expect(response.statusCode).toBe(status);
      expect(response.json().error.requestId).toBe(
        response.headers["x-request-id"],
      );
    }
  });
  it("sanitizes internal and serializer failures, unknown paths, logs and credentials", async () => {
    const lines: string[] = [];
    const { app } = await setup({ LOG_LEVEL: "info" }, true, lines);
    app.get("/test-error", async () => {
      throw new Error("database-secret token-secret stack-secret");
    });
    app.get(
      "/test-serializer",
      { schema: { response: { 200: z.object({ id: z.number() }) } } },
      async () => ({ id: "invalid" as unknown as number }),
    );
    for (const url of [
      "/test-error?token=query-secret",
      "/test-serializer",
      "/unknown-path-secret",
    ]) {
      const response = await app.inject({
        url,
        headers: {
          authorization: "Bearer auth-secret",
          cookie: "session=cookie-secret",
        },
      });
      expect([404, 500]).toContain(response.statusCode);
      expect(response.body).not.toContain("secret");
      expect(response.json().error.requestId).toBe(
        response.headers["x-request-id"],
      );
    }
    app.log.info(
      {
        password: "password-secret",
        token: "token-secret",
        DATABASE_URL: "db-secret",
        req: {
          headers: { authorization: "nested-secret" },
          url: "url-secret",
          method: "GET",
        },
        err: new Error("error-secret"),
      },
      "Redaction check",
    );
    expect(lines.join("")).not.toContain("secret");
    expect(lines.map((line) => JSON.parse(line))).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ password: "[Redacted]" }),
      ]),
    );
  });
  it("bounds handlers with a sanitized timeout", async () => {
    const { app } = await setup();
    app.get(
      "/test-timeout",
      { handlerTimeout: 30 },
      async () => new Promise(() => {}),
    );
    const response = await app.inject("/test-timeout");
    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe("REQUEST_TIMEOUT");
  });
});
