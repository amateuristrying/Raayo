import { useEffect, useRef, useState } from "react";
import { CircleCheck, CircleSlash, Lock, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { showToast } from "@/engine/toasts";
import { cn } from "@/lib/cn";
import { api, ApiRequestError, newIdempotencyKey } from "@/lib/api";
import { setBalance, useAccount } from "@/lib/account";
import { useSession } from "@/lib/auth";
import type { MarketDetail } from "@/lib/catalog";
import { openSignIn } from "@/lib/authDialog";

interface Quote {
  points: number;
  shares: number;
  probabilityBefore: number;
  probabilityAfter: number;
  potentialPayout: number;
}
const QUICK = [50, 100, 250, 500];
const pct = (p: number) => `${(p * 100).toFixed(p >= 0.995 || p <= 0.005 ? 1 : 0)}%`;
const pts = (n: number) => n.toLocaleString("en-IN");

export function TradePanel({ market, onTraded }: { market: MarketDetail; onTraded: () => void }) {
  const session = useSession();
  const { balance } = useAccount();
  const trading = market.status === "LIVE" && Date.parse(market.locksAt) > Date.now() && market.book !== null;
  const [selected, setSelected] = useState(market.outcomes[0]!.id);
  const [points, setPoints] = useState(100);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const intent = useRef<{ signature: string; key: string } | null>(null);
  const outcome = market.outcomes.find((o) => o.id === selected)!;

  useEffect(() => {
    if (!trading || !Number.isInteger(points) || points < 1) {
      setQuote(null);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api<Quote>(`markets/${market.slug}/quote`, {
        method: "POST",
        body: { outcomeId: selected, points },
        signal: controller.signal,
      }).then(
        (q) => { setQuote(q); setQuoteError(null); },
        (e: unknown) => {
          if (controller.signal.aborted) return;
          setQuote(null);
          setQuoteError(e instanceof ApiRequestError ? e.message : "Could not price this prediction.");
        },
      );
    }, 220);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [market.slug, market.book?.version, selected, points, trading]);

  const confirm = async () => {
    if (!session) return openSignIn("Sign in to make a prediction. New accounts get 1,000 points.");
    if (!quote) return;
    const minShares = Math.max(1, Math.floor(quote.shares * 0.98));
    const signature = `${market.id}|${selected}|${points}|${minShares}`;
    // The same intent keeps its key, so a retry after a network error can never double-spend.
    if (intent.current?.signature !== signature) intent.current = { signature, key: newIdempotencyKey() };
    setBusy(true);
    try {
      const result = await api<{ points: number; balance: number; shares: number }>("predictions", {
        method: "POST",
        auth: true,
        idempotencyKey: intent.current.key,
        body: { marketId: market.id, outcomeId: selected, points, minShares },
      });
      intent.current = null;
      setBalance(result.balance);
      setDone(true);
      window.setTimeout(() => setDone(false), 2200);
      showToast(`Prediction placed: ${outcome.label} for ${pts(result.points)} pts`);
      onTraded();
    } catch (e) {
      const error = e as ApiRequestError;
      if (error.code === "PRICE_MOVED") intent.current = null;
      showToast(error.message, "error");
      if (error.status === 409) onTraded();
    } finally {
      setBusy(false);
    }
  };

  const winner = market.resolution?.outcomeId;
  return (
    <section className="anim-rise rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card" aria-label="Predict">
      {market.resolution ? (
        <div className={cn("mb-4 flex items-start gap-3 rounded-xl px-4 py-3", market.resolution.kind === "VOID" ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-900")}>
          {market.resolution.kind === "VOID" ? <CircleSlash className="mt-0.5 size-5 shrink-0" /> : <CircleCheck className="mt-0.5 size-5 shrink-0" />}
          <div className="min-w-0 text-sm">
            <p className="font-semibold">
              {market.resolution.kind === "VOID"
                ? "Voided. Every prediction was refunded."
                : `Resolved: ${market.outcomes.find((o) => o.id === winner)?.label}`}
            </p>
            <p className="mt-0.5 break-words opacity-80">{market.resolution.reason}</p>
          </div>
        </div>
      ) : !trading ? (
        <p className="mb-4 flex items-center gap-2 rounded-xl bg-slate-100 px-4 py-3 text-sm font-medium text-slate-600">
          <Lock className="size-4" /> Predictions are closed while this market awaits resolution.
        </p>
      ) : null}

      <ul className="space-y-2" role="radiogroup" aria-label="Outcomes">
        {market.outcomes.map((o) => {
          const p = o.probability;
          const active = trading && o.id === selected;
          return (
            <li key={o.id}>
              <button
                type="button" role="radio" aria-checked={active} disabled={!trading}
                onClick={() => setSelected(o.id)}
                className={cn(
                  "group relative w-full overflow-hidden rounded-xl border px-4 py-3 text-left transition-all duration-200",
                  active ? "border-brand-500 ring-2 ring-brand-200" : "border-slate-200 enabled:hover:border-brand-300",
                  winner === o.id && "border-emerald-400",
                )}
              >
                <span
                  aria-hidden
                  className={cn("absolute inset-y-0 left-0 transition-[width] duration-700 ease-out", active ? "bg-brand-100" : "bg-slate-100", winner === o.id && "bg-emerald-100")}
                  style={{ width: `${(p ?? (winner === o.id ? 1 : 0)) * 100}%` }}
                />
                <span className="relative flex items-center justify-between gap-3">
                  <span className="font-semibold text-slate-900">{o.label}</span>
                  <span className="font-bold tabular-nums text-slate-700">{p === null ? (winner === o.id ? "Won" : "") : pct(p)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {trading && (
        <div className="mt-5 space-y-4">
          <div>
            <label htmlFor="points" className="text-xs font-semibold text-slate-500">Points to spend</label>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <input
                id="points" type="number" inputMode="numeric" min={1} max={100000} value={Number.isFinite(points) ? points : ""}
                onChange={(e) => setPoints(Math.floor(Number(e.target.value)))}
                className="h-10 w-28 rounded-xl border border-slate-200 px-3 text-sm font-semibold tabular-nums outline-none focus:border-brand-400"
              />
              {QUICK.map((q) => (
                <button
                  key={q} type="button" onClick={() => setPoints(q)}
                  className={cn("h-8 rounded-lg px-3 text-xs font-semibold transition-colors", points === q ? "bg-brand-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}
                >
                  {q}
                </button>
              ))}
            </div>
            {session && balance !== null && (
              <p className="mt-1.5 text-xs text-slate-400">Available: {pts(balance)} pts</p>
            )}
          </div>
          <div className="min-h-16 rounded-xl bg-slate-50 px-4 py-3 text-sm" aria-live="polite">
            {quote ? (
              <div className="space-y-1">
                <p className="text-slate-700">
                  <strong className="tabular-nums">{(quote.shares / 1e6).toFixed(2)}</strong> shares for{" "}
                  <strong className="tabular-nums">{pts(quote.points)}</strong> pts. Pays{" "}
                  <strong className="tabular-nums">{pts(quote.potentialPayout)}</strong> pts if {outcome.label} wins.
                </p>
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <TrendingUp className="size-3.5" />
                  Moves {outcome.label} from {pct(quote.probabilityBefore)} to {pct(quote.probabilityAfter)}
                </p>
              </div>
            ) : (
              <p className="text-slate-500">{quoteError ?? "Pricing..."}</p>
            )}
          </div>
          <Button
            className={cn("w-full transition-colors", done && "bg-emerald-600 hover:bg-emerald-600")}
            disabled={busy || (session !== null && (!quote || (balance !== null && quote.points > balance)))}
            onClick={confirm}
          >
            {done ? (
              <><CircleCheck className="size-4" /> Placed</>
            ) : busy ? "Placing..." : session ? `Predict ${outcome.label}` : "Sign in to predict"}
          </Button>
          <p className="text-center text-[11px] text-slate-400">
            Virtual points only. No cash value, deposits or withdrawals.
          </p>
        </div>
      )}
    </section>
  );
}
