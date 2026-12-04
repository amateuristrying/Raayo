import { afterEach, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { catalogQuery, eventQuery, marketQuery } from "../src/catalog/reads.js";

let app: Awaited<ReturnType<typeof buildApp>> | undefined;
afterEach(async () => app?.close());
it.each([
  { limit: 0 },
  { limit: 51 },
  { limit: "1.5" },
  { after: "invalid" },
  { order: "DROP TABLE" },
  { q: " " },
  { q: "x".repeat(121) },
])("rejects unsafe pagination/filter input %j", (query) => {
  expect(catalogQuery.safeParse(query).success).toBe(false);
});
it("bounds pages and filters without accepting client sorting", () => {
  expect(catalogQuery.parse({})).toEqual({ limit: 20 });
  expect(
    marketQuery.parse({
      limit: "50",
      event: "union-budget",
      category: "economy",
    }).limit,
  ).toBe(50);
  expect(eventQuery.safeParse({ category: "x' OR 1=1" }).success).toBe(false);
});
it("documents all real catalog routes and fails safely without storage", async () => {
  app = await buildApp(
    loadConfig({
      NODE_ENV: "test",
      DATABASE_URL: "postgres://test:test@localhost:5432/test",
      CORS_ORIGINS: "http://localhost:5173",
    }),
    {
      database: { ready: async () => false, close: async () => {} },
    },
  );
  const spec = (await app.inject("/api/v1/openapi.json")).json();
  for (const kind of ["categories", "events", "markets"]) {
    expect(spec.paths[`/api/v1/${kind}`].get.responses["200"]).toBeDefined();
    expect(
      spec.paths[`/api/v1/${kind}/{slug}`].get.responses["404"],
    ).toBeDefined();
    const response = await app.inject(`/api/v1/${kind}`);
    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe("CATALOG_UNAVAILABLE");
    expect(response.body).not.toMatch(/postgres|password|stack|SELECT/);
  }
});
