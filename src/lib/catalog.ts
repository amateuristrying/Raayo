export const demoMode =
  import.meta.env.DEV && import.meta.env.VITE_DEMO_MODE === "true";
const apiBase = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
export interface Category {
  id: string;
  slug: string;
  name: string;
}
export interface Event {
  id: string;
  slug: string;
  title: string;
  status: string;
  scheduledDate: string | null;
  startsAt: string | null;
  endsAt: string | null;
  timezone: string | null;
}
export interface Market {
  id: string;
  slug: string;
  eventId: string;
  eventSlug: string;
  question: string;
  marketType: string;
  status: string;
  opensAt: string;
  locksAt: string;
  resolutionDeadline: string;
  pricing: {
    volume: number;
    tradeCount: number;
    top: { outcomeId: string; label: string; probability: number }[];
  } | null;
}
export interface MarketDetail extends Market {
  outcomes: {
    id: string;
    identifier: string;
    label: string;
    position: number;
    probability: number | null;
  }[];
  book: {
    model: "LMSR_V1";
    liquidity: number;
    volume: number;
    tradeCount: number;
    version: number;
  } | null;
  resolution: {
    kind: "OUTCOME" | "VOID";
    outcomeId: string | null;
    reason: string;
    evidenceUrl: string;
    resolvedAt: string;
  } | null;
  rules: {
    version: number;
    criteria: string;
    resolutionDeadline: string;
    timezone: string;
    ambiguityPolicy: string;
    cancellationPolicy: string;
    postponementPolicy: string;
    voidRefundPolicy: string;
  };
  sources: { authority: string; url: string; primary: boolean }[];
  hasMoreSources: boolean;
}
export interface EventDetail extends Event {
  categories: Category[];
  hasMoreCategories: boolean;
}
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
export class CatalogError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(
      status === 404
        ? "This record is not available."
        : status === 400
          ? "These filters are not valid."
          : "The catalog could not be loaded. Please try again.",
    );
    this.status = status;
  }
}
export async function catalogGet<T>(
  path: string,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch(`${apiBase}/api/v1/${path}`, {
    signal,
    cache: "no-store",
    credentials: "omit",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new CatalogError(response.status);
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new CatalogError(503);
  return response.json() as Promise<T>;
}
