import { createRemoteJWKSet, jwtVerify, customFetch, errors } from "jose";
import { z } from "zod";
import type { Config } from "../config.js";
import { ApiError } from "../errors.js";

export type Principal = Readonly<{
  issuer: string;
  subject: string;
  sessionId: string;
}>;
const invalid = () =>
  new ApiError(401, "INVALID_CREDENTIALS", "Valid authentication is required");
const unavailable = () =>
  new ApiError(
    503,
    "AUTH_UNAVAILABLE",
    "Authentication is temporarily unavailable",
  );
const ineligible = () =>
  new ApiError(403, "ACCOUNT_INELIGIBLE", "Account is not eligible for access");

async function boundedResponse(response: Response): Promise<Response> {
  const reader = response.body?.getReader();
  if (!reader) throw unavailable();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 65536) throw unavailable();
      chunks.push(chunk.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return new Response(Buffer.concat(chunks), {
    status: response.status,
    headers: response.headers,
  });
}

const claims = z.object({
  sub: z.uuid(),
  session_id: z.uuid(),
  role: z.literal("authenticated"),
  is_anonymous: z.literal(false),
  iat: z.number().int().nonnegative(),
  exp: z.number().int(),
});
const providerUser = z.object({
  id: z.uuid(),
  aud: z.literal("authenticated"),
  role: z.literal("authenticated"),
  is_anonymous: z.literal(false),
  // Supabase sends "" for whichever of email/phone an account doesn't use.
  email: z
    .union([z.email(), z.literal("")])
    .nullable()
    .optional(),
  email_confirmed_at: z.iso.datetime({ offset: true }).nullable().optional(),
  phone: z
    .union([z.string().regex(/^\d{6,15}$/), z.literal("")])
    .nullable()
    .optional(),
  phone_confirmed_at: z.iso.datetime({ offset: true }).nullable().optional(),
  banned_until: z.iso.datetime({ offset: true }).nullable().optional(),
  deleted_at: z.iso.datetime({ offset: true }).nullable().optional(),
});

export function createAuthenticator(config: Config) {
  const issuer = config.SUPABASE_URL
    ? `${config.SUPABASE_URL}/auth/v1`
    : undefined;
  const keys = issuer
    ? createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`), {
        timeoutDuration: config.AUTH_TIMEOUT_MS,
        cacheMaxAge: 60000,
        cooldownDuration: 5000,
        [customFetch]: async (url, options) =>
          boundedResponse(await fetch(url, { ...options, redirect: "error" })),
      })
    : undefined;
  return async function authenticate(
    authorization: string | undefined,
  ): Promise<Principal> {
    if (!issuer || !keys || !config.SUPABASE_PUBLISHABLE_KEY)
      throw unavailable();
    if (!authorization)
      throw new ApiError(401, "AUTH_REQUIRED", "Authentication is required");
    const match =
      /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(
        authorization,
      );
    if (!match || authorization.length > 8192) throw invalid();
    const token = match[1]!;
    let identity: z.infer<typeof claims>;
    try {
      const verified = await jwtVerify(token, keys, {
        issuer,
        audience: "authenticated",
        algorithms: ["ES256", "RS256"],
        requiredClaims: [
          "sub",
          "exp",
          "iat",
          "session_id",
          "role",
          "is_anonymous",
        ],
        clockTolerance: 5,
      });
      identity = claims.parse(verified.payload);
      if (
        !verified.protectedHeader.kid ||
        identity.iat > Date.now() / 1000 + 5 ||
        identity.exp <= identity.iat ||
        identity.session_id === "00000000-0000-0000-0000-000000000000"
      )
        throw invalid();
    } catch (error) {
      if (
        error instanceof errors.JOSEError &&
        ["ERR_JOSE_GENERIC", "ERR_JWKS_INVALID", "ERR_JWK_INVALID"].includes(
          error.code,
        )
      )
        throw unavailable();
      if (
        error instanceof errors.JWKSTimeout ||
        !(
          error instanceof errors.JOSEError ||
          error instanceof z.ZodError ||
          error instanceof ApiError
        )
      )
        throw unavailable();
      if (error instanceof ApiError && error.status === 503) throw error;
      // Invalid/unknown keys and all token details remain private.
      throw invalid();
    }
    try {
      const response = await boundedResponse(
        await fetch(`${issuer}/user`, {
          headers: {
            apikey: config.SUPABASE_PUBLISHABLE_KEY,
            authorization: `Bearer ${token}`,
          },
          signal: AbortSignal.timeout(config.AUTH_TIMEOUT_MS),
          redirect: "error",
        }),
      );
      if ([401, 403, 404].includes(response.status)) throw invalid();
      if (response.status !== 200) throw unavailable();
      const result = providerUser.safeParse(await response.json());
      if (!result.success) throw ineligible();
      const user = result.data;
      if (user.id !== identity.sub) throw invalid();
      // Eligible with a confirmed email (web) or a confirmed phone (app SMS sign-in).
      const confirmed = (
        value: string | null | undefined,
        at: string | null | undefined,
      ) => Boolean(value) && Boolean(at) && Date.parse(at!) <= Date.now();
      if (
        !(
          confirmed(user.email, user.email_confirmed_at) ||
          confirmed(user.phone, user.phone_confirmed_at)
        ) ||
        user.deleted_at ||
        (user.banned_until && Date.parse(user.banned_until) > Date.now())
      )
        throw ineligible();
      return Object.freeze({
        issuer,
        subject: identity.sub,
        sessionId: identity.session_id,
      });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw unavailable();
    }
  };
}
