import { randomUUID } from "node:crypto";
import Fastify, { LogController, type FastifyBaseLogger } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import { z } from "zod";
import type { Logger } from "pino";
import type { Config } from "./config.js";
import { createPool, databaseFromPool, type Database } from "./db.js";
import { ApiError, errorBody, errorSchema, registerErrors } from "./errors.js";
import { createLogger } from "./logging.js";
import { createAuthenticator } from "./identity/auth.js";
import {
  authenticationHook,
  registerIdentityRoutes,
} from "./identity/routes.js";
import { registerTradingRoutes } from "./trading/routes.js";
import { registerCatalogRoutes } from "./catalog/routes.js";

export async function buildApp(
  config: Config,
  options: { database?: Database; logger?: Logger } = {},
) {
  const app = Fastify({
    loggerInstance: (options.logger ??
      createLogger(config)) as FastifyBaseLogger,
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    trustProxy: false,
    bodyLimit: config.BODY_LIMIT_BYTES,
    connectionTimeout: 10000,
    requestTimeout: 15000,
    handlerTimeout: 12000,
    keepAliveTimeout: 5000,
    forceCloseConnections: "idle",
    logController: new LogController({ disableRequestLogging: true }),
  }).withTypeProvider<ZodTypeProvider>();
  const pool = options.database ? undefined : createPool(config);
  pool?.on("error", () =>
    app.log.error(
      { code: "DATABASE_CONNECTION_ERROR" },
      "Idle database connection failed",
    ),
  );
  const database = options.database ?? databaseFromPool(pool!);
  app.addHook("onClose", () => database.close());
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrors(app);
  app.addHook("onRequest", async (request, reply) => {
    reply
      .header("x-request-id", request.id)
      .header("cache-control", "no-store");
    request.log.info(
      {
        method: request.method,
        route: request.routeOptions.url ?? "unmatched",
      },
      "Request received",
    );
  });
  app.addHook("onResponse", async (request, reply) => {
    request.log.info(
      { statusCode: reply.statusCode, elapsedMs: reply.elapsedTime },
      "Request completed",
    );
  });
  await app.register(helmet);
  app.addHook("onRequest", async (request) => {
    const origin = request.headers.origin;
    if (origin && !config.CORS_ORIGINS.includes(origin))
      throw new ApiError(403, "ORIGIN_DENIED", "Origin is not allowed");
    if (
      request.method === "OPTIONS" &&
      (!origin || !request.headers["access-control-request-method"])
    ) {
      throw new ApiError(400, "INVALID_REQUEST", "Request validation failed");
    }
  });
  await app.register(cors, {
    origin: config.CORS_ORIGINS,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key"],
    exposedHeaders: ["X-Request-Id"],
    credentials: false,
    maxAge: 600,
  });
  await app.register(rateLimit, {
    max: config.RATE_LIMIT_MAX,
    timeWindow: "1 minute",
  });
  await app.register(swagger, {
    openapi: {
      info: { title: "Raayo API", version: "0.1.0" },
      components: {
        securitySchemes: {
          bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
        },
      },
    },
    transform: jsonSchemaTransform,
  });
  const commonErrors = {
    400: errorSchema,
    403: errorSchema,
    429: errorSchema,
    500: errorSchema,
  };
  app.get(
    "/health/live",
    {
      schema: {
        tags: ["Health"],
        response: {
          ...commonErrors,
          200: z.object({ status: z.literal("ok") }),
        },
      },
    },
    async () => ({ status: "ok" as const }),
  );
  app.get(
    "/health/ready",
    {
      schema: {
        tags: ["Health"],
        response: {
          ...commonErrors,
          200: z.object({ status: z.literal("ready") }),
          503: errorSchema,
        },
      },
    },
    async (request, reply) => {
      if (!(await database.ready())) {
        return reply
          .code(503)
          .send(
            errorBody(
              "DATABASE_UNAVAILABLE",
              "Service is not ready",
              request.id,
            ),
          );
      }
      return reply.send({ status: "ready" as const });
    },
  );
  await app.register(
    async (api) => {
      const authenticate = createAuthenticator(config);
      registerIdentityRoutes(api, authenticate, pool);
      registerCatalogRoutes(api, pool);
      registerTradingRoutes(api, authenticationHook(authenticate), pool);
      api.get("/openapi.json", { schema: { hide: true } }, async () =>
        app.swagger(),
      );
    },
    { prefix: "/api/v1" },
  );
  return app;
}
