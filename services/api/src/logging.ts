import pino, { type DestinationStream } from "pino";
import type { Config } from "./config.js";

export function createLogger(config: Config, destination?: DestinationStream) {
  const options = {
    level: config.LOG_LEVEL,
    redact: [
      "authorization",
      "cookie",
      "password",
      "token",
      "databaseUrl",
      "DATABASE_URL",
      "MIGRATION_DATABASE_URL",
      "SUPABASE_PUBLISHABLE_KEY",
      "access_token",
      "refresh_token",
      "apikey",
      "req.headers.authorization",
      "req.headers.cookie",
      'res.headers["set-cookie"]',
    ],
    serializers: {
      req: (req: { method?: string; id?: string }) => ({
        method: req.method,
        id: req.id,
      }),
      res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
      // Raw errors can contain connection strings, SQL values or authorization headers.
      err: () => ({
        type: "Error",
        message: "Internal error details withheld",
      }),
    },
  };
  return destination ? pino(options, destination) : pino(options);
}
