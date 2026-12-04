import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Bookmark, CircleCheck, CircleSlash, Clock, RefreshCw, Star } from "lucide-react";
import { PageHero } from "@/components/common/PageHero";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CountUp } from "@/components/ui/CountUp";
import { SaveButton } from "@/components/account/AccountUi";
import { openSignIn } from "@/lib/authDialog";
import { showToast } from "@/engine/toasts";
import { usePageReveal } from "@/hooks/usePageReveal";
import { cn } from "@/lib/cn";
import { api, ApiRequestError } from "@/lib/api";
import { isReviewer, loadAccount, setBalance, useAccount } from "@/lib/account";
import { useSession } from "@/lib/auth";
import type { Event, Page } from "@/lib/catalog";

const pts = (n: number) => n.toLocaleString("en-IN");
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function useApi<T>(path: string | null, auth = true) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, { auth, signal: controller.signal }).then(
      (data) => setState({ data }),
      (e: unknown) => !controller.signal.aborted && setState((s) => ({ ...s, error: (e as Error).message })),
    );
    return () => controller.abort();
  }, [path, auth, attempt]);
  return { ...state, reload: useCallback(() => setAttempt((n) => n + 1), []) };
}

function Shell({ title, subtitle, children, metrics }: { title: string; subtitle: string; children: ReactNode; metrics?: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  usePageReveal(root);
  return (
    <div ref={root} className="app-page min-w-0 flex-1 px-6 py-5">
      <main className="mx-auto flex max-w-5xl flex-col gap-6">
        <div className="anim-hero flex flex-wrap items-end justify-between gap-4">
          <PageHero title={title} subtitle={subtitle} metrics={[]} />
          {metrics}
        </div>
        {children}
      </main>
    </div>
  );
}

function SignedOut({ what }: { what: string }) {
  return (
    <Card className="anim-rise flex flex-col items-start gap-3 p-6">
      <p className="text-sm text-slate-600">Sign in to see {what}.</p>
      <Button onClick={() => openSignIn()}>Sign in</Button>
    </Card>
  );
}

function Problem({ error, retry }: { error: string; retry: () => void }) {
  return (
    <div role="alert" className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
      {error}
      <button type="button" onClick={retry} className="inline-flex items-center gap-1.5 font-semibold text-brand-700">
        <RefreshCw className="size-4" /> Retry
      </button>
    </div>
  );
}

function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-20 animate-pulse rounded-2xl bg-slate-100" style={{ animationDelay: `${i * 120}ms` }} />
      ))}
    </div>
  );
}

/* ── Portfolio ──────────────────────────────────────────────────────────── */

interface Position {
  marketId: string; marketSlug: string; question: string; marketStatus: string; locksAt: string;
  outcomeId: string; outcomeLabel: string; shares: number; cost: number;
  probability: number | null; estimatedValue: number | null;
  resolution: { kind: "OUTCOME" | "VOID"; outcomeId: string | null; payout: number } | null;
}
interface Portfolio {
  balance: number;
  positions: Position[];
  summary: { openPositions: number; invested: number; estimatedValue: number; settledPayout: number };
}
interface Activity {
  items: { id: string; sequence: number; kind: string; amount: number; createdAt: string;
    market: { slug: string; question: string } | null; outcomeLabel: string | null; shares: number | null }[];
  nextBefore: number | null;
}
const activityLabel: Record<string, string> = {
  SIGNUP_GRANT: "Welcome points", PREDICTION: "Prediction", PAYOUT: "Payout", REFUND: "Refund",
};

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="anim-metric">
      <CountUp value={value} grouped className={cn("block text-2xl font-bold tabular-nums text-slate-900", tone)} />
      <span className="text-xs font-medium text-slate-400">{label}</span>
    </div>
  );
}

export function LivePortfolioPage() {
  const session = useSession();
  const portfolio = useApi<Portfolio>(session ? "me/portfolio" : null);
  const [activity, setActivity] = useState<Activity["items"]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [tab, setTab] = useState<"open" | "settled" | "activity">("open");
  const loadActivity = useCallback(async (before?: number) => {
    const page = await api<Activity>(`me/activity?limit=30${before ? `&before=${before}` : ""}`, { auth: true });
    setActivity((a) => (before ? [...a, ...page.items] : page.items));
    setNext(page.nextBefore);
  }, []);
  useEffect(() => {
    if (session) void loadActivity().catch(() => {});
  }, [session, loadActivity]);
  useEffect(() => {
    if (portfolio.data) setBalance(portfolio.data.balance);
  }, [portfolio.data]);

  if (!session) return <Shell title="Portfolio" subtitle="Your predictions, points and results."><SignedOut what="your portfolio" /></Shell>;
  const data = portfolio.data;
  const open = data?.positions.filter((p) => !p.resolution) ?? [];
  const settled = data?.positions.filter((p) => p.resolution) ?? [];
  return (
    <Shell
      title="Portfolio"
      subtitle="Your predictions, points and results. Values are estimates at current prices."
      metrics={data && (
        <div className="flex gap-8">
          <Stat label="Points available" value={data.balance} tone="text-brand-700" />
          <Stat label="In open predictions" value={data.summary.invested} />
          <Stat label="Estimated value" value={data.summary.estimatedValue} />
          <Stat label="Won back" value={data.summary.settledPayout} />
        </div>
      )}
    >
      <div className="anim-rise flex gap-2" role="tablist">
        {(["open", "settled", "activity"] as const).map((t) => (
          <button
            key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={cn("rounded-xl px-4 py-2 text-sm font-semibold capitalize transition-colors", tab === t ? "bg-brand-700 text-white" : "bg-white text-slate-600 hover:bg-slate-100")}
          >
            {t === "open" ? `Open (${open.length})` : t === "settled" ? `Settled (${settled.length})` : "Activity"}
          </button>
        ))}
      </div>
      {portfolio.error && !data ? (
        <Problem error={portfolio.error} retry={portfolio.reload} />
      ) : !data ? (
        <Skeleton />
      ) : tab === "activity" ? (
        <Card className="divide-y divide-slate-100">
          {activity.map((a) => (
            <div key={a.id} className="anim-item flex items-center gap-4 px-5 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">
                  {activityLabel[a.kind] ?? a.kind}
                  {a.outcomeLabel && <span className="font-normal text-slate-500"> · {a.outcomeLabel}</span>}
                </p>
                {a.market && (
                  <Link to={`/markets/${a.market.slug}`} className="block truncate text-xs text-slate-500 hover:text-brand-700">
                    {a.market.question}
                  </Link>
                )}
              </div>
              <span className="text-xs text-slate-400">{day(a.createdAt)}</span>
              <span className={cn("w-24 text-right text-sm font-bold tabular-nums", a.amount > 0 ? "text-emerald-600" : "text-slate-700")}>
                {a.amount > 0 ? "+" : ""}{pts(a.amount)}
              </span>
            </div>
          ))}
          {next && (
            <button type="button" onClick={() => void loadActivity(next)} className="w-full py-3 text-sm font-semibold text-brand-700">
              Load more
            </button>
          )}
        </Card>
      ) : (tab === "open" ? open : settled).length === 0 ? (
        <Card className="anim-rise flex flex-col items-start gap-3 p-6">
          <p className="text-sm text-slate-600">
            {tab === "open" ? "No open predictions yet." : "Nothing has settled yet."}
          </p>
          <Link to="/explore" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700">
            Browse markets <ArrowRight className="size-4" />
          </Link>
        </Card>
      ) : (
        <div className="space-y-3">
          {(tab === "open" ? open : settled).map((p) => <PositionCard key={`${p.marketId}:${p.outcomeId}`} p={p} />)}
        </div>
      )}
    </Shell>
  );
}

function PositionCard({ p }: { p: Position }) {
  const won = p.resolution?.kind === "OUTCOME" && p.resolution.outcomeId === p.outcomeId;
  return (
    <Link to={`/markets/${p.marketSlug}`} className="anim-item block">
      <Card hoverable className="flex items-center gap-4 p-4">
        <span className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-xl",
          !p.resolution ? "bg-brand-50 text-brand-700" : won || p.resolution.kind === "VOID" ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-400",
        )}>
          {!p.resolution ? <Clock className="size-5" /> : p.resolution.kind === "VOID" ? <CircleSlash className="size-5" /> : won ? <CircleCheck className="size-5" /> : <CircleSlash className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-slate-900">{p.question}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {p.outcomeLabel} · {(p.shares / 1e6).toFixed(2)} shares · cost {pts(p.cost)} pts
          </p>
        </div>
        <div className="shrink-0 text-right">
          {p.resolution ? (
            <>
              <p className="text-sm font-bold tabular-nums text-slate-900">{pts(p.resolution.payout)} pts</p>
              <p className="text-xs text-slate-400">{p.resolution.kind === "VOID" ? "Refunded" : won ? "Won" : "Lost"}</p>
            </>
          ) : (
            <>
              <p className="text-sm font-bold tabular-nums text-slate-900">{p.probability === null ? "—" : `${Math.round(p.probability * 100)}%`}</p>
              <p className="text-xs text-slate-400">~{pts(Math.round(p.estimatedValue ?? 0))} pts now</p>
            </>
          )}
        </div>
      </Card>
    </Link>
  );
}

/* ── Bookmarks and watchlist ────────────────────────────────────────────── */

export function SavedPage({ kind }: { kind: "bookmarks" | "watchlist" }) {
  const session = useSession();
  const { saved, status } = useAccount();
  const items = saved.filter((s) => (kind === "bookmarks" ? s.type === "market" : s.type !== "market"));
  const title = kind === "bookmarks" ? "Bookmarks" : "Watchlist";
  return (
    <Shell
      title={title}
      subtitle={kind === "bookmarks" ? "Markets you saved to come back to." : "Events and categories you follow."}
    >
      {!session ? (
        <SignedOut what={`your ${title.toLowerCase()}`} />
      ) : status === "loading" ? (
        <Skeleton />
      ) : items.length === 0 ? (
        <Card className="anim-rise flex flex-col items-start gap-3 p-6">
          <p className="text-sm text-slate-600">
            {kind === "bookmarks" ? "Use Bookmark on any market to keep it here." : "Use Watch on an event or category to follow it."}
          </p>
          <Link to={kind === "bookmarks" ? "/explore" : "/events"} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700">
            Browse {kind === "bookmarks" ? "markets" : "events"} <ArrowRight className="size-4" />
          </Link>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {items.map((item) => (
            <Card key={`${item.type}:${item.id}`} className="anim-item flex items-start gap-3 p-4">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                {item.type === "market" ? <Bookmark className="size-4" /> : <Star className="size-4" />}
              </span>
              <div className="min-w-0 flex-1">
                <Link
                  to={`/${item.type === "market" ? "markets" : item.type === "event" ? "events" : "categories"}/${item.slug}`}
                  className="line-clamp-2 text-sm font-semibold text-slate-900 hover:text-brand-700"
                >
                  {item.title}
                </Link>
                <p className="mt-1 text-xs capitalize text-slate-400">
                  {item.type}{item.status ? ` · ${item.status.toLowerCase()}` : ""} · saved {day(item.savedAt)}
                </p>
              </div>
              <SaveButton type={item.type} item={item} />
            </Card>
          ))}
        </div>
      )}
    </Shell>
  );
}

/* ── Proposing a market ─────────────────────────────────────────────────── */

const field = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition-colors focus:border-brand-400";
const inDays = (n: number) => {
  const d = new Date(Date.now() + n * 86400000);
  d.setMinutes(0, 0, 0);
  return d.toISOString().slice(0, 16);
};

export function CreateMarketPage() {
  const session = useSession();
  const navigate = useNavigate();
  const events = useApi<Page<Event>>("events?limit=50", false);
  const [type, setType] = useState<"binary" | "multi_outcome">("binary");
  const [outcomes, setOutcomes] = useState(["", "", ""]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "").trim();
    setBusy(true);
    setError(null);
    try {
      const created = await api<{ id: string; slug: string }>("market-drafts", {
        method: "POST",
        auth: true,
        body: {
          eventId: get("eventId"),
          question: get("question"),
          marketType: type,
          ...(type === "multi_outcome" ? { outcomes: outcomes.map((o) => o.trim()).filter(Boolean) } : {}),
          locksAt: new Date(get("locksAt")).toISOString(),
          resolutionDeadline: new Date(get("deadline")).toISOString(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
          criteria: get("criteria"),
          source: { authority: get("authority"), url: get("sourceUrl") },
          submit: true,
        },
      });
      showToast("Submitted for review. A reviewer will check the rules and source.");
      navigate("/my-markets", { state: { highlight: created.id } });
    } catch (err) {
      setError(err instanceof ApiRequestError && err.status === 400
        ? "Check the form: questions need 10+ characters, criteria 20+, an HTTPS source, and trading must stay open at least an hour."
        : (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell title="Propose a market" subtitle="Ask a clear question with an objective source. Reviewers approve every market before it goes live.">
      {!session ? (
        <SignedOut what="the market form" />
      ) : (
        <Card className="anim-rise p-6">
          <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className="text-xs font-semibold text-slate-500">Event</span>
              <select name="eventId" required className={field} defaultValue="">
                <option value="" disabled>{events.data ? "Choose a published event" : "Loading events..."}</option>
                {events.data?.items.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
              </select>
            </label>
            <label className="sm:col-span-2">
              <span className="text-xs font-semibold text-slate-500">Question</span>
              <input name="question" required minLength={10} maxLength={300} placeholder="Will ... happen by ...?" className={field} />
            </label>
            <fieldset className="sm:col-span-2">
              <legend className="text-xs font-semibold text-slate-500">Answer type</legend>
              <div className="mt-1 flex gap-2">
                {([["binary", "Yes / No"], ["multi_outcome", "Multiple choice"]] as const).map(([v, l]) => (
                  <button key={v} type="button" aria-pressed={type === v} onClick={() => setType(v)}
                    className={cn("rounded-xl px-4 py-2 text-sm font-semibold transition-colors", type === v ? "bg-brand-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
                    {l}
                  </button>
                ))}
              </div>
            </fieldset>
            {type === "multi_outcome" && (
              <div className="space-y-2 sm:col-span-2">
                {outcomes.map((o, i) => (
                  <input key={i} value={o} maxLength={80} required={i < 2} aria-label={`Outcome ${i + 1}`}
                    placeholder={`Outcome ${i + 1}`} className={field}
                    onChange={(e) => setOutcomes((list) => list.map((x, j) => (j === i ? e.target.value : x)))} />
                ))}
                {outcomes.length < 20 && (
                  <button type="button" onClick={() => setOutcomes((l) => [...l, ""])} className="text-sm font-semibold text-brand-700">
                    Add outcome
                  </button>
                )}
              </div>
            )}
            <label>
              <span className="text-xs font-semibold text-slate-500">Predictions close</span>
              <input name="locksAt" type="datetime-local" required defaultValue={inDays(7)} className={field} />
            </label>
            <label>
              <span className="text-xs font-semibold text-slate-500">Resolve by</span>
              <input name="deadline" type="datetime-local" required defaultValue={inDays(10)} className={field} />
            </label>
            <label className="sm:col-span-2">
              <span className="text-xs font-semibold text-slate-500">Resolution criteria</span>
              <textarea name="criteria" required minLength={20} maxLength={4000} rows={4}
                placeholder="Exactly what counts as each outcome, and which announcement decides it."
                className={field} />
            </label>
            <label>
              <span className="text-xs font-semibold text-slate-500">Source authority</span>
              <input name="authority" required minLength={2} maxLength={200} placeholder="e.g. Election Commission of India" className={field} />
            </label>
            <label>
              <span className="text-xs font-semibold text-slate-500">Source link (HTTPS)</span>
              <input name="sourceUrl" type="url" required pattern="https://.*" placeholder="https://" className={field} />
            </label>
            {error && <p role="alert" className="text-sm text-red-600 sm:col-span-2">{error}</p>}
            <div className="sm:col-span-2">
              <Button type="submit" disabled={busy}>{busy ? "Submitting..." : "Submit for review"}</Button>
            </div>
          </form>
        </Card>
      )}
    </Shell>
  );
}

/* ── My markets and the review queue ────────────────────────────────────── */

interface MarketSummary {
  id: string; slug: string; question: string; marketType: string; status: string;
  eventTitle: string; eventPublished: boolean; locksAt: string | null; creatorName: string | null;
  outcomes: { id: string; label: string }[]; criteria: string | null;
  sources: { authority: string; url: string }[]; lastReason: string | null;
}
const statusTone: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-600", PENDING_REVIEW: "bg-amber-50 text-amber-700", LIVE: "bg-emerald-50 text-emerald-700",
  LOCKED: "bg-sky-50 text-sky-700", RESOLVING: "bg-sky-50 text-sky-700", RESOLVED: "bg-brand-50 text-brand-700", CANCELLED: "bg-slate-100 text-slate-400",
};
function StatusChip({ status }: { status: string }) {
  return (
    <span className={cn("rounded-lg px-2 py-0.5 text-[11px] font-bold tracking-wide uppercase", statusTone[status] ?? "bg-slate-100")}>
      {status.replace("_", " ").toLowerCase()}
    </span>
  );
}

async function review(id: string, action: string, expectedStatus: string, reason: string, extra: object = {}) {
  await api(`markets/${id}/review`, { method: "POST", auth: true, body: { action, expectedStatus, reason, ...extra } });
}

export function MyMarketsPage() {
  const session = useSession();
  const mine = useApi<{ items: MarketSummary[] }>(session ? "me/markets" : null);
  return (
    <Shell title="My markets" subtitle="Questions you proposed and where they are in review.">
      {!session ? <SignedOut what="your markets" /> : mine.error ? <Problem error={mine.error} retry={mine.reload} /> : !mine.data ? <Skeleton /> : (
        <div className="space-y-3">
          {mine.data.items.length === 0 && (
            <Card className="anim-rise p-6 text-sm text-slate-600">
              You haven't proposed any markets. <Link to="/create" className="font-semibold text-brand-700">Propose one</Link>
            </Card>
          )}
          {mine.data.items.map((m) => (
            <Card key={m.id} className="anim-item space-y-2 p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="text-[15px] font-semibold text-slate-900">{m.question}</p>
                <StatusChip status={m.status} />
              </div>
              <p className="text-xs text-slate-500">{m.eventTitle}</p>
              {m.lastReason && m.status === "DRAFT" && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Reviewer note: {m.lastReason}</p>
              )}
              <div className="flex gap-3 text-sm font-semibold">
                {m.status === "LIVE" && <Link to={`/markets/${m.slug}`} className="text-brand-700">Open market</Link>}
                {m.status === "DRAFT" && (
                  <button type="button" className="text-brand-700" onClick={async () => {
                    try { await review(m.id, "SUBMIT", "DRAFT", "Resubmitted after changes"); mine.reload(); }
                    catch (e) { showToast((e as Error).message, "error"); }
                  }}>Resubmit</button>
                )}
                {(m.status === "DRAFT" || m.status === "PENDING_REVIEW") && (
                  <button type="button" className="text-slate-500" onClick={async () => {
                    try { await review(m.id, "CANCEL", m.status, "Withdrawn by author"); mine.reload(); }
                    catch (e) { showToast((e as Error).message, "error"); }
                  }}>Withdraw</button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </Shell>
  );
}

interface Queue {
  markets: MarketSummary[];
  categories: { id: string; slug: string; name: string; state: string; version: number }[];
  events: { id: string; slug: string; title: string; state: string; version: number; scheduledDate: string | null }[];
}

export function ReviewPage() {
  const session = useSession();
  const { profile } = useAccount();
  const queue = useApi<Queue>(session && isReviewer(profile) ? "review/queue" : null);
  const [tab, setTab] = useState<"markets" | "catalog">("markets");
  const act = async (fn: () => Promise<unknown>, done: string) => {
    try { await fn(); showToast(done); queue.reload(); void loadAccount(); }
    catch (e) { showToast((e as Error).message, "error"); }
  };
  if (!session) return <Shell title="Review" subtitle="Approve, lock and resolve markets."><SignedOut what="the review queue" /></Shell>;
  if (!isReviewer(profile))
    return <Shell title="Review" subtitle="Approve, lock and resolve markets."><Card className="p-6 text-sm text-slate-600">Only reviewers can open the review queue.</Card></Shell>;
  const pending = queue.data?.markets.filter((m) => m.status === "PENDING_REVIEW") ?? [];
  const active = queue.data?.markets.filter((m) => m.status !== "PENDING_REVIEW") ?? [];
  return (
    <Shell title="Review" subtitle="Approve clear questions, lock trading when events begin, and resolve with evidence. You cannot review your own markets.">
      <div className="anim-rise flex gap-2">
        {(["markets", "catalog"] as const).map((t) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}
            className={cn("rounded-xl px-4 py-2 text-sm font-semibold capitalize", tab === t ? "bg-brand-700 text-white" : "bg-white text-slate-600 hover:bg-slate-100")}>
            {t === "markets" ? `Markets (${pending.length} pending)` : "Events & categories"}
          </button>
        ))}
      </div>
      {queue.error ? <Problem error={queue.error} retry={queue.reload} /> : !queue.data ? <Skeleton /> : tab === "markets" ? (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="text-sm font-bold tracking-wide text-slate-400 uppercase">Awaiting review</h2>
            {pending.length === 0 && <p className="text-sm text-slate-500">Nothing to review.</p>}
            {pending.map((m) => (
              <Card key={m.id} className="anim-item space-y-3 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[15px] font-semibold text-slate-900">{m.question}</p>
                    <p className="text-xs text-slate-500">{m.eventTitle}{!m.eventPublished && " (event not published)"} · by {m.creatorName ?? "a user"}</p>
                  </div>
                  <StatusChip status={m.status} />
                </div>
                <p className="text-sm text-slate-600">Outcomes: {m.outcomes.map((o) => o.label).join(" · ")}</p>
                {m.criteria && <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{m.criteria}</p>}
                <p className="text-xs text-slate-500">
                  Source: {m.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">{s.authority}</a>)}
                  {m.locksAt && ` · closes ${day(m.locksAt)}`}
                </p>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => act(() => review(m.id, "APPROVE", "PENDING_REVIEW", "Approved: clear criteria and source"), "Market is live.")}>Approve</Button>
                  <Button size="sm" variant="ghost" onClick={() => {
                    const reason = window.prompt("What should the author change?");
                    if (reason?.trim()) void act(() => review(m.id, "REJECT", "PENDING_REVIEW", reason.trim()), "Sent back to the author.");
                  }}>Request changes</Button>
                </div>
              </Card>
            ))}
          </section>
          <section className="space-y-3">
            <h2 className="text-sm font-bold tracking-wide text-slate-400 uppercase">Live and closing</h2>
            {active.map((m) => <ActiveMarket key={m.id} m={m} act={act} />)}
          </section>
        </div>
      ) : (
        <CatalogAdmin queue={queue.data} act={act} />
      )}
    </Shell>
  );
}

function ActiveMarket({ m, act }: { m: MarketSummary; act: (fn: () => Promise<unknown>, done: string) => Promise<void> }) {
  const [resolving, setResolving] = useState(false);
  const [outcome, setOutcome] = useState<string>(m.outcomes[0]?.id ?? "void");
  const [reason, setReason] = useState("");
  const [evidence, setEvidence] = useState("https://");
  return (
    <Card className="anim-item space-y-3 p-5">
      <div className="flex items-start justify-between gap-3">
        <Link to={`/markets/${m.slug}`} className="text-[15px] font-semibold text-slate-900 hover:text-brand-700">{m.question}</Link>
        <StatusChip status={m.status} />
      </div>
      <div className="flex gap-2">
        {m.status === "LIVE" && (
          <Button size="sm" variant="ghost" onClick={() => act(() => review(m.id, "LOCK", "LIVE", "Locked by reviewer"), "Predictions closed.")}>Lock now</Button>
        )}
        <Button size="sm" variant="soft" onClick={() => setResolving((v) => !v)}>Resolve</Button>
      </div>
      {resolving && (
        <form
          className="animate-fade-in grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            void act(() => api(`review/markets/${m.id}/resolve`, {
              method: "POST", auth: true,
              body: { outcomeId: outcome === "void" ? null : outcome, reason, evidenceUrl: evidence },
            }), outcome === "void" ? "Market voided and refunded." : "Market resolved and paid out.");
          }}
        >
          <label className="text-xs font-semibold text-slate-500">Result
            <select value={outcome} onChange={(e) => setOutcome(e.target.value)} className={field}>
              {m.outcomes.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              <option value="void">Void (refund everyone)</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-500">Evidence link
            <input type="url" required pattern="https://.*" value={evidence} onChange={(e) => setEvidence(e.target.value)} className={field} />
          </label>
          <label className="text-xs font-semibold text-slate-500 sm:col-span-2">Reason
            <input required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What the source says" className={field} />
          </label>
          <p className="text-xs text-amber-700 sm:col-span-2">Resolution is final and pays out immediately. Trading must be closed first.</p>
          <div><Button size="sm" type="submit">Confirm resolution</Button></div>
        </form>
      )}
    </Card>
  );
}

function CatalogAdmin({ queue, act }: { queue: Queue; act: (fn: () => Promise<unknown>, done: string) => Promise<void> }) {
  const publish = (recordType: "category" | "event", r: { id: string; state: string; version: number }) =>
    act(() => api("review/publication", {
      method: "POST", auth: true,
      body: { recordType, recordId: r.id, action: r.state === "PUBLISHED" ? "WITHDRAW" : "PUBLISH", expectedVersion: r.version,
        reason: r.state === "PUBLISHED" ? "Withdrawn by reviewer" : "Published by reviewer" },
    }), r.state === "PUBLISHED" ? "Withdrawn." : "Published.");
  const Row = ({ title, r, type }: { title: string; r: { id: string; state: string; version: number }; type: "category" | "event" }) => (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <span className="min-w-0 truncate text-sm font-medium text-slate-800">{title}</span>
      <span className="flex items-center gap-3">
        <StatusChip status={r.state} />
        <button type="button" onClick={() => void publish(type, r)} className="text-sm font-semibold text-brand-700">
          {r.state === "PUBLISHED" ? "Withdraw" : "Publish"}
        </button>
      </span>
    </div>
  );
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="space-y-3">
        <form className="flex gap-2" onSubmit={(e) => {
          e.preventDefault();
          const input = e.currentTarget.elements.namedItem("name") as HTMLInputElement;
          void act(() => api("review/categories", { method: "POST", auth: true, body: { name: input.value } }), "Category created (private).");
          input.value = "";
        }}>
          <input name="name" required minLength={2} placeholder="New category" className={cn(field, "mt-0")} />
          <Button type="submit" size="md">Add</Button>
        </form>
        <Card className="divide-y divide-slate-100">{queue.categories.map((c) => <Row key={c.id} title={c.name} r={c} type="category" />)}</Card>
      </section>
      <section className="space-y-3">
        <form className="flex gap-2" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const date = String(f.get("date") ?? "");
          void act(() => api("review/events", { method: "POST", auth: true, body: {
            title: String(f.get("title")), ...(date ? { scheduledDate: date } : {}),
            categoryIds: f.get("category") ? [String(f.get("category"))] : [],
          } }), "Event created (private).");
          e.currentTarget.reset();
        }}>
          <input name="title" required minLength={4} placeholder="New event" className={cn(field, "mt-0")} />
          <input name="date" type="date" aria-label="Event date" className={cn(field, "mt-0 w-40")} />
          <select name="category" aria-label="Category" className={cn(field, "mt-0 w-40")} defaultValue="">
            <option value="">No category</option>
            {queue.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <Button type="submit" size="md">Add</Button>
        </form>
        <Card className="divide-y divide-slate-100">{queue.events.map((ev) => <Row key={ev.id} title={ev.title} r={ev} type="event" />)}</Card>
      </section>
    </div>
  );
}
