import { createStore, useStore } from "@/engine/store";

/*
 * Minimal Supabase Auth client over its public REST endpoints (no SDK).
 * Only the publishable key is used in the browser. The API verifies every
 * access token against Supabase itself, so nothing here is trusted server-side.
 */

const authUrl = (import.meta.env.VITE_SUPABASE_URL ?? "").replace(/\/$/, "");
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
export const authConfigured = Boolean(authUrl && publishableKey);

export interface Session {
  accessToken: string;
  refreshToken: string;
  /** Epoch milliseconds. */
  expiresAt: number;
  email: string;
}

export const sessionStore = createStore<Session | null>(null, "raayo:session");

export class AuthError extends Error {}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  user?: { email?: string };
}

async function call(path: string, body: unknown, token?: string) {
  if (!authConfigured)
    throw new AuthError("Sign-in is not configured for this environment.");
  let response: Response;
  try {
    response = await fetch(`${authUrl}/auth/v1/${path}`, {
      method: "POST",
      credentials: "omit",
      cache: "no-store",
      headers: {
        apikey: publishableKey,
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthError("Could not reach the sign-in service. Try again.");
  }
  const data = (await response.json().catch(() => ({}))) as TokenResponse & {
    error_code?: string;
    msg?: string;
  };
  if (!response.ok) {
    const code = data.error_code ?? "";
    throw new AuthError(
      code === "invalid_credentials"
        ? "That email and password don't match."
        : code === "email_not_confirmed"
          ? "Confirm your email first. Check your inbox for the link."
          : code === "user_already_exists" || code === "email_exists"
            ? "An account with this email already exists. Sign in instead."
            : code === "weak_password"
              ? "Choose a stronger password (at least 8 characters)."
              : response.status === 429
                ? "Too many attempts. Wait a minute and try again."
                : "Sign-in failed. Please try again.",
    );
  }
  return data;
}

function store(data: TokenResponse, email: string) {
  if (!data.access_token || !data.refresh_token || !data.expires_in)
    throw new AuthError("Sign-in failed. Please try again.");
  sessionStore.set({
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000,
    email: data.user?.email ?? email,
  });
}

export async function signIn(email: string, password: string) {
  store(await call("token?grant_type=password", { email, password }), email);
}

/** Returns true when the account still needs email confirmation. */
export async function signUp(email: string, password: string) {
  const data = await call("signup", { email, password });
  if (data.access_token) {
    store(data, email);
    return false;
  }
  return true;
}

let refreshing: Promise<Session | null> | null = null;
async function refresh(current: Session): Promise<Session | null> {
  refreshing ??= call("token?grant_type=refresh_token", {
    refresh_token: current.refreshToken,
  })
    .then((data) => {
      store(data, current.email);
      return sessionStore.get();
    })
    .catch(() => {
      sessionStore.set(null);
      return null;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** A valid access token, refreshed when it expires within a minute. */
export async function accessToken(force = false): Promise<string | null> {
  const current = sessionStore.get();
  if (!current) return null;
  if (!force && current.expiresAt - Date.now() > 60_000)
    return current.accessToken;
  return (await refresh(current))?.accessToken ?? null;
}

export async function signOut() {
  const current = sessionStore.get();
  sessionStore.set(null);
  if (current) await call("logout", {}, current.accessToken).catch(() => {});
}

export const useSession = () => useStore(sessionStore);
