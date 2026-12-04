import type {
  FastifyInstance,
  RawServerDefault,
  RawRequestDefaultExpression,
  RawReplyDefaultExpression,
  FastifyBaseLogger,
} from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";

export const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string(),
  }),
});

export function errorBody(code: string, message: string, requestId: string) {
  return { error: { code, message, requestId } };
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function registerErrors(
  app: FastifyInstance<
    RawServerDefault,
    RawRequestDefaultExpression,
    RawReplyDefaultExpression,
    FastifyBaseLogger,
    ZodTypeProvider
  >,
) {
  app.setNotFoundHandler((request, reply) =>
    reply
      .code(404)
      .send(errorBody("NOT_FOUND", "Resource not found", request.id)),
  );
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiError) {
      if (error.status === 401) reply.header("www-authenticate", "Bearer");
      return reply
        .code(error.status)
        .send(errorBody(error.code, error.message, request.id));
    }
    const known = error as {
      code?: string;
      validation?: unknown;
      statusCode?: number;
    };
    const status = known.validation
      ? 400
      : ((
          {
            FST_ERR_CTP_INVALID_JSON_BODY: 400,
            FST_ERR_CTP_EMPTY_JSON_BODY: 400,
            FST_ERR_CTP_BODY_TOO_LARGE: 413,
            FST_ERR_CTP_INVALID_MEDIA_TYPE: 415,
            FST_ERR_HANDLER_TIMEOUT: 503,
          } as Record<string, number>
        )[known.code ?? ""] ?? (known.statusCode === 429 ? 429 : 500));
    const responses: Record<number, [string, string]> = {
      400: ["INVALID_REQUEST", "Request validation failed"],
      413: ["PAYLOAD_TOO_LARGE", "Request body exceeds the allowed size"],
      415: ["UNSUPPORTED_MEDIA_TYPE", "Unsupported content type"],
      429: ["RATE_LIMITED", "Too many requests"],
      500: ["INTERNAL_ERROR", "An unexpected error occurred"],
      503: ["REQUEST_TIMEOUT", "Request deadline exceeded"],
    };
    const [code, message] = responses[status]!;
    if (status === 500) request.log.error({ code }, "Request failed");
    return reply.code(status).send(errorBody(code, message, request.id));
  });
}
