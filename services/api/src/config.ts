import { z } from "zod";

const integer = (min: number, max: number, fallback: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback);
function parseUrl(value: string): URL | undefined {
  try {
    const url = new URL(value);
    decodeURIComponent(url.username);
    decodeURIComponent(url.password);
    decodeURIComponent(url.pathname);
    return url;
  } catch {
    return undefined;
  }
}
const databaseUrl = z.string().refine((value) => {
  const url = parseUrl(value);
  return (
    url !== undefined &&
    ["postgres:", "postgresql:"].includes(url.protocol) &&
    Boolean(url.username) &&
    Boolean(url.hostname) &&
    url.pathname.length > 1 &&
    !url.search &&
    !url.hash
  );
});
const schema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    HOST: z.string().min(1).default("127.0.0.1"),
    PORT: integer(1, 65535, 3001),
    LOG_LEVEL: z
      .enum(["silent", "fatal", "error", "warn", "info", "debug"])
      .default("info"),
    DATABASE_URL: databaseUrl,
    DATABASE_TLS: z.enum(["disable", "verify-full"]).default("verify-full"),
    DATABASE_POOL_MAX: integer(1, 20, 5),
    DATABASE_TIMEOUT_MS: integer(100, 5000, 1000),
    CORS_ORIGINS: z
      .string()
      .min(1)
      .transform((value) => value.split(",").map((part) => part.trim()))
      .pipe(
        z
          .array(
            z
              .string()
              .url()
              .refine((value) => {
                const url = parseUrl(value);
                return (
                  url !== undefined &&
                  ["http:", "https:"].includes(url.protocol) &&
                  url.origin === value
                );
              }),
          )
          .min(1)
          .max(10),
      ),
    BODY_LIMIT_BYTES: integer(1024, 1048576, 32768),
    RATE_LIMIT_MAX: integer(1, 10000, 120),
    SHUTDOWN_TIMEOUT_MS: integer(1000, 30000, 10000),
    SUPABASE_URL: z.string().url().optional(),
    SUPABASE_PUBLISHABLE_KEY: z
      .string()
      .regex(/^sb_publishable_[A-Za-z0-9_-]+$/)
      .optional(),
    AUTH_TIMEOUT_MS: integer(100, 3000, 2000),
  })
  .superRefine((config, ctx) => {
    if (
      Boolean(config.SUPABASE_URL) !== Boolean(config.SUPABASE_PUBLISHABLE_KEY)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["SUPABASE_URL"],
        message: "Both auth settings are required",
      });
    }
    if (config.SUPABASE_URL) {
      const url = parseUrl(config.SUPABASE_URL);
      if (
        !url ||
        url.origin !== config.SUPABASE_URL ||
        url.username ||
        url.password ||
        !(
          url.protocol === "https:" ||
          (config.NODE_ENV !== "production" &&
            url.protocol === "http:" &&
            ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
        )
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["SUPABASE_URL"],
          message: "Expected HTTPS project origin or local development origin",
        });
      }
    }
    const host = parseUrl(config.DATABASE_URL)?.hostname ?? "";
    if (
      config.DATABASE_TLS === "disable" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(host)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_TLS"],
        message: "Remote databases require verified TLS",
      });
    }
    if (
      config.NODE_ENV === "production" &&
      config.CORS_ORIGINS.some((origin) => !origin.startsWith("https://"))
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["CORS_ORIGINS"],
        message: "Production origins require HTTPS",
      });
    }
  });

export type Config = z.infer<typeof schema>;

export class ConfigurationError extends Error {
  constructor(fields: string[]) {
    super(`Invalid configuration fields: ${[...new Set(fields)].join(", ")}`);
    this.name = "ConfigurationError";
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success)
    throw new ConfigurationError(
      parsed.error.issues.map((issue) =>
        String(issue.path[0] ?? "environment"),
      ),
    );
  return parsed.data;
}

export function migrationUrl(env: NodeJS.ProcessEnv = process.env): string {
  const parsed = databaseUrl.safeParse(env.MIGRATION_DATABASE_URL);
  if (!parsed.success) throw new ConfigurationError(["MIGRATION_DATABASE_URL"]);
  const application = databaseUrl.safeParse(env.DATABASE_URL);
  if (!application.success) throw new ConfigurationError(["DATABASE_URL"]);
  const target = new URL(parsed.data);
  const source = new URL(application.data);
  if (
    decodeURIComponent(source.username) === decodeURIComponent(target.username)
  ) {
    throw new ConfigurationError([
      "MIGRATION_DATABASE_URL (use a separate database role)",
    ]);
  }
  if (
    source.hostname !== target.hostname ||
    source.port !== target.port ||
    source.pathname !== target.pathname
  ) {
    throw new ConfigurationError([
      "MIGRATION_DATABASE_URL (must target the application database)",
    ]);
  }
  return parsed.data;
}
