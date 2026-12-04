import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import {
  generateKeyPair,
  exportJWK,
  SignJWT,
  jwtVerify,
  createLocalJWKSet,
} from "jose";

// Controlled HTTP identity provider for tests only. Real keys and signatures;
// this is not a running Supabase instance or proof of hosted-provider behavior.
export async function controlledIdentity(
  options: { port?: number; browserOrigin?: string } = {},
) {
  const keyPairs = [
    await generateKeyPair("ES256"),
    await generateKeyPair("ES256"),
    await generateKeyPair("RS256"),
  ];
  const publicKeys = await Promise.all(
    keyPairs.map(async (key, index) => ({
      ...(await exportJWK(key.publicKey)),
      kid: `key-${index}`,
      alg: index === 2 ? "RS256" : "ES256",
    })),
  );
  const users = new Map<string, Record<string, unknown>>();
  const state = {
    keys: [...publicKeys],
    userStatus: 200,
    jwksStatus: 200,
    userRequests: 0,
    jwksRequests: 0,
    stall: false,
    oversized: false,
  };
  // Browser sign-in for end-to-end tests: one fixed password, stable subject per email.
  const accounts = new Map<string, string>();
  const readBody = async (req: import("node:http").IncomingMessage) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    try {
      return JSON.parse(raw) as Record<string, string>;
    } catch {
      return {};
    }
  };
  const server = createServer(async (req, res) => {
    res.setHeader("content-type", "application/json");
    if (options.browserOrigin) {
      res.setHeader("access-control-allow-origin", options.browserOrigin);
      res.setHeader(
        "access-control-allow-headers",
        "apikey, authorization, content-type",
      );
      res.setHeader("access-control-allow-methods", "POST, GET, OPTIONS");
      if (req.method === "OPTIONS") {
        res.statusCode = 204;
        res.end();
        return;
      }
    }
    // Phone OTP and Google redirect stand-ins for the local app dev stack.
    // The code is always 123456; nothing is sent anywhere.
    if (req.url === "/auth/v1/otp" || req.url === "/auth/v1/verify") {
      const body = await readBody(req);
      const phone = String(body.phone ?? "").replace(/^\+/, "");
      if (
        req.headers.apikey !== "sb_publishable_controlled_test" ||
        !/^\d{8,15}$/.test(phone)
      ) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error_code: "validation_failed" }));
        return;
      }
      if (req.url === "/auth/v1/otp") {
        res.end("{}");
        return;
      }
      if (body.type !== "sms" || body.token !== "123456") {
        res.statusCode = 403;
        res.end(JSON.stringify({ error_code: "otp_expired" }));
        return;
      }
      const key = `phone:${phone}`;
      if (!accounts.has(key)) accounts.set(key, randomUUID());
      const token = await issue(accounts.get(key)!);
      Object.assign(users.get(accounts.get(key)!)!, {
        email: "",
        email_confirmed_at: null,
        phone,
        phone_confirmed_at: "2026-01-01T00:00:00Z",
      });
      res.end(
        JSON.stringify({
          access_token: token,
          refresh_token: `r_${key}`,
          expires_in: 600,
          user: { phone },
        }),
      );
      return;
    }
    if (req.url?.startsWith("/auth/v1/authorize?")) {
      const url = new URL(req.url, "http://localhost");
      const back = url.searchParams.get("redirect_to") ?? "";
      if (url.searchParams.get("provider") !== "google" || !back) {
        res.statusCode = 400;
        res.end("{}");
        return;
      }
      const key = "google:dev@raayo.test";
      if (!accounts.has(key)) accounts.set(key, randomUUID());
      const token = await issue(accounts.get(key)!);
      res.statusCode = 302;
      res.setHeader(
        "location",
        `${back}#access_token=${token}&refresh_token=r_${encodeURIComponent(key)}&expires_in=600&token_type=bearer`,
      );
      res.end();
      return;
    }
    if (
      req.url?.startsWith("/auth/v1/token") ||
      req.url === "/auth/v1/logout"
    ) {
      if (req.headers.apikey !== "sb_publishable_controlled_test") {
        res.statusCode = 401;
        res.end("{}");
        return;
      }
      if (req.url === "/auth/v1/logout") {
        res.statusCode = 204;
        res.end();
        return;
      }
      const body = await readBody(req);
      const email = req.url.includes("grant_type=password")
        ? body.email
        : body.refresh_token?.slice(2);
      if (
        !email ||
        (req.url.includes("grant_type=password") &&
          body.password !== "correct-horse-battery-staple")
      ) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error_code: "invalid_credentials" }));
        return;
      }
      if (!accounts.has(email)) accounts.set(email, randomUUID());
      const token = await issue(accounts.get(email)!);
      res.end(
        JSON.stringify({
          access_token: token,
          refresh_token: `r_${email}`,
          expires_in: 600,
          user: { email },
        }),
      );
      return;
    }
    if (req.url === "/auth/v1/.well-known/jwks.json") {
      state.jwksRequests++;
      res.statusCode = state.jwksStatus;
      res.end(JSON.stringify({ keys: state.keys }));
      return;
    }
    if (req.url !== "/auth/v1/user") {
      res.statusCode = 404;
      res.end("{}");
      return;
    }
    state.userRequests++;
    if (state.stall) return;
    res.statusCode = state.userStatus;
    if (state.userStatus !== 200) {
      res.end(JSON.stringify({ error: "private-provider-error" }));
      return;
    }
    if (state.oversized) {
      res.end("x".repeat(70000));
      return;
    }
    try {
      if (req.headers.apikey !== "sb_publishable_controlled_test")
        throw Error();
      const { payload } = await jwtVerify(
        req.headers.authorization?.slice(7) ?? "",
        createLocalJWKSet({ keys: state.keys }),
      );
      const user = users.get(payload.sub!);
      if (!user) {
        res.statusCode = 404;
        res.end("{}");
        return;
      }
      res.end(JSON.stringify(user));
    } catch {
      res.statusCode = 401;
      res.end("{}");
    }
  });
  await new Promise<void>((resolve) =>
    server.listen(options.port ?? 0, "127.0.0.1", resolve),
  );
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("TEST_LISTEN_FAILED");
  const origin = `http://127.0.0.1:${address.port}`;
  const issuer = `${origin}/auth/v1`;
  return {
    state,
    users,
    publicKeys,
    issuer,
    env: {
      SUPABASE_URL: origin,
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_controlled_test",
    },
    issue,
    accounts,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) =>
        server.close((e) => (e ? reject(e) : resolve())),
      );
    },
  };
  async function issue(
    subject: string = randomUUID(),
    overrides: Record<string, unknown> = {},
    keyIndex = 0,
    rogue = false,
  ) {
    if (!users.has(subject))
      users.set(subject, {
        id: subject,
        aud: "authenticated",
        role: "authenticated",
        is_anonymous: false,
        email: "test@example.invalid",
        email_confirmed_at: "2026-01-01T00:00:00Z",
        user_metadata: { role: "ADMIN" },
      });
    const now = Math.floor(Date.now() / 1000);
    const pair = rogue ? await generateKeyPair("ES256") : keyPairs[keyIndex]!;
    return new SignJWT({
      iss: issuer,
      aud: "authenticated",
      sub: subject,
      role: "authenticated",
      session_id: randomUUID(),
      is_anonymous: false,
      iat: now,
      exp: now + 600,
      ...overrides,
    })
      .setProtectedHeader({
        alg: keyIndex === 2 ? "RS256" : "ES256",
        kid: `key-${keyIndex}`,
        typ: "JWT",
      })
      .sign(pair.privateKey);
  }
}
