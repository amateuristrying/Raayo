// Owned disposable database only. Never accepts an application DATABASE_URL.
import { randomUUID } from "node:crypto";
import pg from "pg";
import { disposableDatabase } from "../scripts/disposable-database.js";
import { migrate } from "../scripts/migration-runner.js";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createPool } from "../src/db.js";
import { changePublication } from "../src/catalog/publication.js";
import { controlledIdentity } from "./identity-provider.js";

if (process.env.NODE_ENV !== "test")
  throw new Error("TEST_ENVIRONMENT_REQUIRED");
const database = await disposableDatabase();
const uiOrigin = `http://127.0.0.1:${process.env.CATALOG_UI_PORT ?? "5183"}`;
const identity = await controlledIdentity({
  port: Number(process.env.CATALOG_AUTH_PORT ?? 4014),
  browserOrigin: uiOrigin,
});
const config = loadConfig({
  ...database.env,
  ...identity.env,
  DATABASE_TIMEOUT_MS: "3000",
  CORS_ORIGINS: `http://127.0.0.1:${process.env.CATALOG_UI_PORT ?? "5183"}`,
  PORT: process.env.CATALOG_API_PORT ?? "4013",
});
const owner = new pg.Pool({
  connectionString: database.env.MIGRATION_DATABASE_URL,
});
const runtime = createPool(config);
let app: Awaited<ReturnType<typeof buildApp>> | undefined;
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await app?.close();
  await runtime.end();
  await owner.end();
  await identity.close();
  await database.close();
}
process.once("SIGTERM", () => void stop());
process.once("SIGINT", () => void stop());
try {
  await migrate(database.env);
  const principal = {
    issuer: "http://localhost:1234/auth/v1",
    subject: randomUUID(),
    sessionId: randomUUID(),
  };
  await owner.query(
    "INSERT INTO raayo.profiles(provider_issuer,provider_user_id,role) VALUES($1,$2,'MODERATOR')",
    [principal.issuer, principal.subject],
  );
  const category = "00000000-0000-4000-8000-000000000001",
    event = randomUUID(),
    market = randomUUID();
  await owner.query(
    "INSERT INTO raayo.categories(id,slug,name) VALUES($1,'test-economy','Test economy')",
    [category],
  );
  await owner.query(
    "INSERT INTO raayo.categories(id,slug,name) VALUES('00000000-0000-4000-8000-000000000002','test-technology','Test technology')",
  );
  await owner.query(
    "INSERT INTO raayo.events(id,slug,title) VALUES($1,'test-announcement','Test announcement')",
    [event],
  );
  await owner.query(
    "INSERT INTO raayo.events(slug,title) VALUES('hidden-event','Private test event')",
  );
  await owner.query(
    "INSERT INTO raayo.category_events(category_id,event_id) VALUES($1,$2)",
    [category, event],
  );
  for (const [recordType, recordId] of [
    ["category", category],
    ["category", "00000000-0000-4000-8000-000000000002"],
    ["event", event],
  ])
    await changePublication(runtime, principal, {
      recordType,
      recordId,
      action: "PUBLISH",
      expectedVersion: 0,
      reason: "Synthetic browser test, disposable database only",
    });
  const c = await owner.connect();
  try {
    await c.query("BEGIN");
    await c.query(
      "INSERT INTO raayo.markets(id,slug,event_id,question,market_type) VALUES($1,'test-question',$2,'Will the test announcement occur?','binary')",
      [market, event],
    );
    await c.query(
      "INSERT INTO raayo.market_outcomes(market_id,identifier,label,position) VALUES($1,'yes','Yes',0),($1,'no','No',1)",
      [market],
    );
    await c.query(
      "INSERT INTO raayo.market_rule_versions(market_id,version,criteria,resolution_deadline,timezone,ambiguity_policy,cancellation_policy,postponement_policy,void_refund_policy) VALUES($1,1,'Only the synthetic official announcement qualifies.','2099-01-02Z','Asia/Kolkata','Unresolved when uncertain','Void','Review postponement','No real money')",
      [market],
    );
    await c.query(
      "INSERT INTO raayo.market_rule_sources(market_id,rule_version,authority,source_url) VALUES($1,1,'Test source','https://example.invalid/announcement')",
      [market],
    );
    await c.query(
      "UPDATE raayo.markets SET active_rule_version=1,opens_at='2020-01-01Z',locks_at='2099-01-01Z',resolution_deadline='2099-01-02Z',status='PENDING_REVIEW' WHERE id=$1",
      [market],
    );
    await c.query("UPDATE raayo.markets SET status='LIVE' WHERE id=$1", [
      market,
    ]);
    await c.query("COMMIT");
  } catch (error) {
    await c.query("ROLLBACK");
    throw error;
  } finally {
    c.release();
  }
  app = await buildApp(config);
  await app.listen({ host: "127.0.0.1", port: config.PORT });
} catch {
  await stop();
  process.exitCode = 1;
  process.stderr.write("Catalog browser test server failed to start\n");
}
