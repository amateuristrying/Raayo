import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type pg from "pg";
import { z } from "zod";
import { ApiError, errorSchema } from "../errors.js";
import type { Principal, createAuthenticator } from "./auth.js";
import { ownProfile, profileDto, profilePatch } from "./profiles.js";

declare module "fastify" {
  interface FastifyRequest {
    principal: Principal | null;
  }
}
export function authenticationHook(
  authenticate: ReturnType<typeof createAuthenticator>,
) {
  return async (request: FastifyRequest) => {
    request.principal = await authenticate(request.headers.authorization);
  };
}
export function trustedPrincipal(request: FastifyRequest): Principal {
  if (!request.principal)
    throw new ApiError(401, "AUTH_REQUIRED", "Authentication is required");
  return request.principal;
}

export function registerIdentityRoutes(
  instance: FastifyInstance,
  authenticate: ReturnType<typeof createAuthenticator>,
  pool?: pg.Pool,
) {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  app.decorateRequest("principal", null);
  const access = authenticationHook(authenticate);
  const schema = {
    tags: ["Identity"],
    security: [{ bearerAuth: [] }],
    querystring: z.object({}).strict(),
    response: {
      200: profileDto,
      400: errorSchema,
      401: errorSchema,
      403: errorSchema,
      429: errorSchema,
      500: errorSchema,
      503: errorSchema,
    },
  };
  const profile = (
    request: FastifyRequest,
    patch?: z.infer<typeof profilePatch>,
  ) => {
    const principal = trustedPrincipal(request);
    if (!pool)
      throw new ApiError(503, "DATABASE_UNAVAILABLE", "Service is not ready");
    return ownProfile(pool, principal, patch);
  };
  app.get("/me", { onRequest: access, schema }, async (request) =>
    profile(request),
  );
  app.patch(
    "/me",
    { onRequest: access, schema: { ...schema, body: profilePatch } },
    async (request) => profile(request, request.body),
  );
}
