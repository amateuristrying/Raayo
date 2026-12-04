import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import {
  publicationCommand,
  requirePublicationCapability,
} from "../src/catalog/publication.js";

const command = {
  recordType: "event",
  recordId: randomUUID(),
  action: "PUBLISH",
  expectedVersion: 0,
  reason: "Reviewed official event",
};
it("validates a bounded command and trims its reason", () => {
  expect(
    publicationCommand.parse({ ...command, reason: " Reviewed " }).reason,
  ).toBe("Reviewed");
});
it.each([
  { recordType: "markets" },
  { recordId: "x'; DROP TABLE raayo.events;--" },
  { action: "PRIVATE" },
  { expectedVersion: -1 },
  { expectedVersion: 0.5 },
  { expectedVersion: "0" },
  { expectedVersion: Number.MAX_SAFE_INTEGER },
  { reason: " " },
  { reason: "x".repeat(1001) },
  { role: "ADMIN" },
  { actorId: randomUUID() },
  { publicationState: "PUBLISHED" },
])("rejects invalid or protected command data %j", (patch) => {
  expect(publicationCommand.safeParse({ ...command, ...patch }).success).toBe(
    false,
  );
});
it("grants the named publication capability only to explicit reviewer roles", () => {
  expect(() => requirePublicationCapability("USER")).toThrow(
    "Permission denied",
  );
  expect(() => requirePublicationCapability("MODERATOR")).not.toThrow();
  expect(() => requirePublicationCapability("ADMIN")).not.toThrow();
});
