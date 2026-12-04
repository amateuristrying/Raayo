import { afterAll, beforeAll, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { SignJWT } from "jose";
import { createAuthenticator } from "../src/identity/auth.js";
import { requireActive, requireRole, roles } from "../src/identity/policy.js";
import { loadConfig } from "../src/config.js";
import { controlledIdentity } from "./identity-provider.js";

let provider: Awaited<ReturnType<typeof controlledIdentity>>;
const env = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://app:placeholder@127.0.0.1/raayo_test",
  DATABASE_TLS: "disable",
  CORS_ORIGINS: "http://localhost:5178",
};
beforeAll(async () => {
  provider = await controlledIdentity();
});
afterAll(async () => {
  await provider.close();
});
const auth = () =>
  createAuthenticator(
    loadConfig({ ...env, ...provider.env, AUTH_TIMEOUT_MS: "200" }),
  );

it.each([0, 2])(
  "verifies asymmetric key %s and returns only a trusted principal",
  async (key) => {
    const subject = randomUUID();
    const principal = await auth()(
      `Bearer ${await provider.issue(subject, {}, key)}`,
    );
    expect(principal).toEqual({
      issuer: provider.issuer,
      subject,
      sessionId: expect.any(String),
    });
    expect(Object.isFrozen(principal)).toBe(true);
  },
);
it.each([
  ["expired", { exp: 1 }],
  ["issuer", { iss: "https://evil.invalid/auth/v1" }],
  ["audience", { aud: "service_role" }],
  ["future nbf", { nbf: 9999999999 }],
  ["future iat", { iat: 9999999999 }],
  ["missing exp", { exp: undefined }],
  ["missing subject", { sub: undefined }],
  ["malformed subject", { sub: "not-a-uuid" }],
  ["missing session", { session_id: undefined }],
  ["anonymous", { is_anonymous: true }],
  ["privileged role", { role: "service_role" }],
  ["missing iat", { iat: undefined }],
  ["zero session", { session_id: "00000000-0000-0000-0000-000000000000" }],
] as const)("rejects %s before the provider lookup", async (_name, claims) => {
  const token = await provider.issue(randomUUID(), claims);
  const before = provider.state.userRequests;
  await expect(auth()(`Bearer ${token}`)).rejects.toMatchObject({
    status: 401,
  });
  expect(provider.state.userRequests).toBe(before);
});
it("rejects bad signatures, malformed headers, missing tokens and HS256", async () => {
  const hmac = await new SignJWT({ sub: randomUUID() })
    .setProtectedHeader({ alg: "HS256" })
    .sign(new TextEncoder().encode("controlled-test-secret-never-production"));
  for (const token of [
    undefined,
    "Bearer not-jwt",
    "Basic abc",
    `Bearer ${await provider.issue(randomUUID(), {}, 0, true)}`,
    `Bearer ${hmac}`,
    "Bearer e30.e30.eA",
  ]) {
    await expect(auth()(token)).rejects.toMatchObject({ status: 401 });
  }
});
it("refreshes rotated keys after bounded cooldown and rejects an unknown key", async () => {
  provider.state.keys = [provider.publicKeys[0]!];
  const authenticate = auth();
  await authenticate(`Bearer ${await provider.issue()}`);
  const rotated = await provider.issue(randomUUID(), {}, 1);
  await expect(authenticate(`Bearer ${rotated}`)).rejects.toMatchObject({
    status: 401,
  });
  provider.state.keys = [...provider.publicKeys];
  await delay(5100);
  await expect(authenticate(`Bearer ${rotated}`)).resolves.toHaveProperty(
    "subject",
  );
});
it.each([401, 403, 404, 429, 500])(
  "fails closed on provider status %s",
  async (status) => {
    provider.state.userStatus = status;
    try {
      await expect(
        auth()(`Bearer ${await provider.issue()}`),
      ).rejects.toMatchObject({ status: status < 429 ? 401 : 503 });
    } finally {
      provider.state.userStatus = 200;
    }
  },
);
it.each([
  { email_confirmed_at: null },
  { banned_until: "2099-01-01T00:00:00Z" },
  { deleted_at: "2026-01-01T00:00:00Z" },
  { is_anonymous: true },
  { email_confirmed_at: "invalid" },
  { role: "service_role" },
  { email: "", phone: "919876543210", phone_confirmed_at: null },
  { email: "", phone: "", phone_confirmed_at: "2026-01-01T00:00:00Z" },
  {
    email: "",
    phone: "919876543210",
    phone_confirmed_at: "2099-01-01T00:00:00Z",
  },
])("rejects ineligible current provider user %j", async (change) => {
  const subject = randomUUID();
  const token = await provider.issue(subject);
  Object.assign(provider.users.get(subject)!, change);
  await expect(auth()(`Bearer ${token}`)).rejects.toMatchObject({
    status: 403,
  });
});
it("accepts a phone-confirmed account without an email (app SMS sign-in)", async () => {
  const subject = randomUUID();
  const token = await provider.issue(subject);
  Object.assign(provider.users.get(subject)!, {
    email: "",
    email_confirmed_at: null,
    phone: "919876543210",
    phone_confirmed_at: "2026-01-01T00:00:00Z",
  });
  await expect(auth()(`Bearer ${token}`)).resolves.toMatchObject({ subject });
});
it("rejects a current provider subject mismatch", async () => {
  const subject = randomUUID();
  const token = await provider.issue(subject);
  provider.users.get(subject)!.id = randomUUID();
  await expect(auth()(`Bearer ${token}`)).rejects.toMatchObject({
    status: 401,
  });
});
it("bounds provider timeouts and oversized responses; unavailable JWKS is not success", async () => {
  const token = await provider.issue();
  provider.state.stall = true;
  try {
    await expect(auth()(`Bearer ${token}`)).rejects.toMatchObject({
      status: 503,
    });
  } finally {
    provider.state.stall = false;
  }
  provider.state.oversized = true;
  try {
    await expect(auth()(`Bearer ${token}`)).rejects.toMatchObject({
      status: 503,
    });
  } finally {
    provider.state.oversized = false;
  }
  provider.state.jwksStatus = 503;
  try {
    await expect(auth()(`Bearer ${token}`)).rejects.toMatchObject({
      status: 503,
    });
  } finally {
    provider.state.jwksStatus = 200;
  }
});
it("validates auth configuration safely and permits absent configuration", async () => {
  await expect(
    createAuthenticator(loadConfig(env))(undefined),
  ).rejects.toMatchObject({ status: 503, code: "AUTH_UNAVAILABLE" });
  for (const settings of [
    { SUPABASE_URL: "https://project.example" },
    {
      ...provider.env,
      SUPABASE_PUBLISHABLE_KEY: "sb_secret_private-credential",
    },
    {
      ...provider.env,
      SUPABASE_URL: "https://user:private-credential@project.example",
    },
    { ...provider.env, SUPABASE_URL: "http://remote.example" },
    { ...provider.env, SUPABASE_URL: "https://project.example/path" },
    {
      ...provider.env,
      NODE_ENV: "production",
      CORS_ORIGINS: "https://frontend.example",
    },
  ]) {
    expect(() => loadConfig({ ...env, ...settings })).toThrow(
      "Invalid configuration",
    );
    try {
      loadConfig({ ...env, ...settings });
    } catch (e) {
      expect(String(e)).not.toContain("private-credential");
    }
  }
});
it("uses explicit role allowlists and active-account policy", () => {
  for (const role of roles)
    expect(() => requireRole(role, [role])).not.toThrow();
  expect(() => requireRole("USER", ["MODERATOR", "ADMIN"])).toThrow(
    "Permission denied",
  );
  expect(() => requireRole("MODERATOR", ["ADMIN"])).toThrow(
    "Permission denied",
  );
  expect(() => requireRole("ADMIN", ["USER"])).toThrow("Permission denied");
  for (const status of ["DISABLED", "DELETED", "unknown"])
    expect(() => requireActive(status)).toThrow();
  expect(() => requireActive("ACTIVE")).not.toThrow();
});
