import { accessToken, sessionStore } from "./auth";

const apiBase = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  body?: unknown;
  auth?: boolean;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

/** JSON request to the Raayo API. Server error messages are fixed, safe strings. */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const send = async (token: string | null) => {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;
    if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
    try {
      return await fetch(`${apiBase}/api/v1/${path}`, {
        method: options.method ?? "GET",
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: options.signal,
        cache: "no-store",
        credentials: "omit",
      });
    } catch (error) {
      if (options.signal?.aborted) throw error;
      throw new ApiRequestError(0, "NETWORK", "Could not reach Raayo. Check your connection and try again.");
    }
  };
  let token = options.auth ? await accessToken() : null;
  if (options.auth && !token)
    throw new ApiRequestError(401, "AUTH_REQUIRED", "Sign in to continue.");
  let response = await send(token);
  if (response.status === 401 && options.auth) {
    token = await accessToken(true);
    if (!token) {
      sessionStore.set(null);
      throw new ApiRequestError(401, "AUTH_REQUIRED", "Your session ended. Sign in again.");
    }
    response = await send(token);
  }
  const data = (await response.json().catch(() => null)) as
    | (T & { error?: { code: string; message: string } })
    | null;
  if (!response.ok) {
    const error = data?.error;
    throw new ApiRequestError(
      response.status,
      error?.code ?? "UNAVAILABLE",
      response.status === 403 && error?.code === "ACCOUNT_INELIGIBLE"
        ? "Confirm your email address to use your account."
        : (error?.message ?? "Something went wrong. Please try again."),
    );
  }
  return data as T;
}

export const newIdempotencyKey = () =>
  `web_${crypto.randomUUID().replaceAll("-", "")}`;
