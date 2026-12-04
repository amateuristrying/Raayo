import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  Calendar,
  LayoutGrid,
  RefreshCw,
  Search,
} from "lucide-react";
import { PageHero } from "@/components/common/PageHero";
import { SaveButton } from "@/components/account/AccountUi";
import { TradePanel } from "@/components/account/TradePanel";
import {
  CatalogError,
  catalogGet,
  type Category,
  type Event,
  type EventDetail,
  type Market,
  type MarketDetail,
  type Page,
} from "@/lib/catalog";

function useCatalog<T>(path: string) {
  const [result, setResult] = useState<{
    path: string;
    data?: T;
    error?: string;
  }>({ path });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort("timeout"), 10000);
    // Keep showing the previous data while the same record refreshes.
    setResult((prev) => (prev.path === path ? prev : { path }));
    catalogGet<T>(path, controller.signal)
      .then(
        (data) => {
          if (!controller.signal.aborted) setResult({ path, data });
        },
        (error: unknown) => {
          if (
            !controller.signal.aborted ||
            controller.signal.reason === "timeout"
          )
            setResult({
              path,
              error:
                controller.signal.reason === "timeout"
                  ? "The request timed out. Please try again."
                  : error instanceof CatalogError
                    ? error.message
                    : "The catalog could not be loaded. Please try again.",
            });
        },
      )
      .finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [path, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...(result.path === path ? result : { path }), retry };
}
function Status({ error, retry }: { error?: string; retry: () => void }) {
  return (
    <div
      className="border-y border-slate-200 py-10"
      role={error ? "alert" : "status"}
    >
      <p className="text-sm text-slate-600">{error ?? "Loading catalog..."}</p>
      {error && (
        <button
          className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand-700"
          onClick={retry}
        >
          <RefreshCw size={16} /> Retry
        </button>
      )}
    </div>
  );
}
const cardClass =
  "group flex min-w-0 flex-col gap-3 rounded-lg border border-slate-200 bg-white p-5 transition-colors hover:border-brand-300 focus-visible:outline-2 focus-visible:outline-brand-600";
export function CatalogPage({
  kind,
  title,
}: {
  kind: "categories" | "events" | "markets";
  title: string;
}) {
  const [params, setParams] = useSearchParams();
  const path = `${kind}?${params.toString()}`;
  const { data, error, retry } =
    useCatalog<Page<Category | Event | Market>>(path);
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    setParams(q ? { q } : {});
  };
  return (
    <main className="flex min-w-0 flex-1 flex-col gap-6 px-6 py-5">
      <PageHero
        title={title}
        subtitle={
          kind === "categories"
            ? "The subjects shaping India's outlook."
            : kind === "events"
              ? "Real-world events, with the context behind each question."
              : "Questions, outcomes and the evidence that will decide them."
        }
        metrics={[]}
      />
      <form
        key={params.get("q") ?? ""}
        onSubmit={submit}
        className="flex max-w-xl items-center gap-3 border-b border-slate-300 pb-2"
      >
        <Search size={18} className="shrink-0 text-slate-400" />
        <input
          name="q"
          aria-label={`Search ${kind}`}
          maxLength={120}
          defaultValue={params.get("q") ?? ""}
          placeholder={`Search ${kind}`}
          className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none"
        />
        <button
          aria-label="Search"
          title="Search"
          className="p-2 text-brand-700"
        >
          <ArrowRight size={18} />
        </button>
      </form>
      <nav
        className="flex flex-wrap gap-5 text-sm font-medium text-brand-700"
        aria-label="Catalog sections"
      >
        <Link to="/explore">Markets</Link>
        <Link to="/events">Events</Link>
        <Link to="/categories">Categories</Link>
        {params.size > 0 && (
          <Link to={kind === "markets" ? "/explore" : `/${kind}`}>
            Clear filters
          </Link>
        )}
      </nav>
      {!data ? (
        <Status error={error} retry={retry} />
      ) : (
        <>
          {data.items.length === 0 ? (
            <p
              role="status"
              className="border-y border-slate-200 py-10 text-sm text-slate-600"
            >
              No published {kind} match this selection.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {data.items.map((item) => (
                <CatalogCard key={item.id} item={item} kind={kind} />
              ))}
            </div>
          )}
          {data.nextCursor && (
            <button
              className="inline-flex self-start items-center gap-2 text-sm font-semibold text-brand-700"
              onClick={() => {
                const next = new URLSearchParams(params);
                next.set("after", data.nextCursor!);
                setParams(next);
              }}
            >
              Next page <ArrowRight size={16} />
            </button>
          )}
        </>
      )}
    </main>
  );
}
function CatalogCard({
  item,
  kind,
}: {
  item: Category | Event | Market;
  kind: string;
}) {
  const name =
    "name" in item ? item.name : "title" in item ? item.title : item.question;
  return (
    <Link to={`/${kind}/${item.slug}`} className={cardClass}>
      <span className="flex items-center justify-between text-xs text-slate-500">
        {kind === "categories" ? (
          <LayoutGrid size={18} />
        ) : (
          <Calendar size={18} />
        )}
        {"status" in item && <span>{item.status.replaceAll("_", " ")}</span>}
      </span>
      <h2 className="break-words text-base font-semibold text-slate-900">
        {name}
      </h2>
      {"scheduledDate" in item && item.scheduledDate && (
        <p className="text-sm text-slate-500">{item.scheduledDate}</p>
      )}
      {"pricing" in item && item.pricing && item.pricing.top[0] && (
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between text-sm">
            <span className="truncate font-medium text-slate-700">
              {item.pricing.top[0].label}
            </span>
            <span className="font-bold tabular-nums text-brand-700">
              {Math.round(item.pricing.top[0].probability * 100)}%
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-brand-500 transition-[width] duration-700"
              style={{ width: `${item.pricing.top[0].probability * 100}%` }}
            />
          </div>
          <p className="text-xs text-slate-400">
            {item.pricing.volume.toLocaleString("en-IN")} pts traded ·{" "}
            {item.pricing.tradeCount} predictions
          </p>
        </div>
      )}
      <ArrowRight
        size={17}
        className="mt-auto text-brand-600 transition-transform group-hover:translate-x-1"
      />
    </Link>
  );
}
export function CategoryDetailPage() {
  const { slug = "" } = useParams();
  const { data, error, retry } = useCatalog<Category>(
    `categories/${encodeURIComponent(slug)}`,
  );
  if (!data)
    return (
      <main className="p-6">
        <Status error={error} retry={retry} />
      </main>
    );
  return (
    <main className="space-y-6 p-6">
      <PageHero
        title={data.name}
        subtitle="Explore the events and questions in this category."
        metrics={[]}
      />
      <SaveButton
        type="category"
        item={{ id: data.id, slug: data.slug, title: data.name }}
      />
      <Link
        className={cardClass}
        to={`/events?category=${encodeURIComponent(data.slug)}`}
      >
        Browse events <ArrowRight size={18} />
      </Link>
      <Link
        className={cardClass}
        to={`/explore?category=${encodeURIComponent(data.slug)}`}
      >
        Browse markets <ArrowRight size={18} />
      </Link>
    </main>
  );
}
export function EventDetailPage() {
  const { slug = "" } = useParams();
  const { data, error, retry } = useCatalog<EventDetail>(
    `events/${encodeURIComponent(slug)}`,
  );
  if (!data)
    return (
      <main className="p-6">
        <Status error={error} retry={retry} />
      </main>
    );
  return (
    <main className="space-y-6 p-6">
      <PageHero title={data.title} subtitle={data.status} metrics={[]} />
      <SaveButton
        type="event"
        item={{ id: data.id, slug: data.slug, title: data.title }}
      />
      {data.scheduledDate && (
        <p className="text-sm text-slate-600">
          {data.scheduledDate}
          {data.timezone ? ` · ${data.timezone}` : ""}
        </p>
      )}
      <nav
        className="flex flex-wrap gap-4 text-sm text-brand-700"
        aria-label="Event categories"
      >
        {data.categories.map((c) => (
          <Link key={c.id} to={`/categories/${c.slug}`}>
            {c.name}
          </Link>
        ))}
      </nav>
      {data.hasMoreCategories && (
        <p className="text-sm text-slate-500">
          Additional category associations are not shown.
        </p>
      )}
      <Link
        className={cardClass}
        to={`/explore?event=${encodeURIComponent(data.slug)}`}
      >
        Explore this event's markets <ArrowRight size={18} />
      </Link>
    </main>
  );
}
function safeSource(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password
      ? parsed.href
      : undefined;
  } catch {
    return undefined;
  }
}
export function MarketDetailPage() {
  const { slug = "" } = useParams();
  const { data, error, retry } = useCatalog<MarketDetail>(
    `markets/${encodeURIComponent(slug)}`,
  );
  const [tick, setTick] = useState(0);
  // Prices move as others predict: refresh quietly while the page is open.
  useEffect(() => {
    if (data?.status !== "LIVE") return;
    const id = window.setInterval(() => {
      if (!document.hidden) retry();
    }, 15000);
    return () => window.clearInterval(id);
  }, [data?.status, retry, tick]);
  if (!data)
    return (
      <main className="p-6">
        <Status error={error} retry={retry} />
      </main>
    );
  return (
    <main className="space-y-6 p-6">
      <Link
        className="text-sm font-medium text-brand-700"
        to={`/events/${data.eventSlug}`}
      >
        View event
      </Link>
      <PageHero
        title={data.question}
        subtitle={`${data.status} · ${data.marketType === "binary" ? "Binary" : "Multiple outcomes"}`}
        metrics={[]}
      />
      <div className="flex flex-wrap items-center gap-3">
        <SaveButton
          type="market"
          item={{
            id: data.id,
            slug: data.slug,
            title: data.question,
            status: data.status,
          }}
        />
        {data.book && (
          <span className="text-sm text-slate-500">
            {data.book.volume.toLocaleString("en-IN")} pts traded ·{" "}
            {data.book.tradeCount} predictions
          </span>
        )}
      </div>
      <div className="max-w-xl">
        <TradePanel
          market={data}
          onTraded={() => {
            retry();
            setTick((n) => n + 1);
          }}
        />
      </div>
      <section className="max-w-3xl space-y-4">
        <h2 className="text-lg font-semibold">Resolution rules</h2>
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700">
          {data.rules.criteria}
        </p>
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          {[
            ["Trading locks", data.locksAt],
            ["Resolution deadline", data.rules.resolutionDeadline],
            ["Timezone", data.rules.timezone],
            ["Rules version", String(data.rules.version)],
            ["Ambiguity", data.rules.ambiguityPolicy],
            ["Cancellation", data.rules.cancellationPolicy],
            ["Postponement", data.rules.postponementPolicy],
            ["Void / refund", data.rules.voidRefundPolicy],
          ].map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-slate-500">{label}</dt>
              <dd className="mt-1 break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="space-y-3 border-t border-slate-200 pt-5">
        <h2 className="text-lg font-semibold">Resolution sources</h2>
        <ul className="space-y-3">
          {data.sources.map((source) => (
            <li key={source.url}>
              <a
                className="break-words text-sm text-brand-700 underline"
                href={safeSource(source.url)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {source.authority}
              </a>
              {source.primary && (
                <span className="ml-2 text-xs text-slate-500">
                  Primary source
                </span>
              )}
            </li>
          ))}
        </ul>
        {data.hasMoreSources && (
          <p className="text-sm text-slate-500">
            Additional source references are not shown.
          </p>
        )}
      </section>
    </main>
  );
}
export function UnavailablePage() {
  return (
    <main className="space-y-4 p-6">
      <h1 className="text-2xl font-semibold">Not available yet</h1>
      <p className="text-sm text-slate-600">
        This account workflow is not connected. No saved demo balances or
        positions are treated as real account data.
      </p>
      <Link to="/explore" className="text-sm font-medium text-brand-700">
        Browse published markets
      </Link>
    </main>
  );
}
