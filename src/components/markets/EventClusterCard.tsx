import { Glyph } from "@/components/ui/Glyph";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/cn";
import { accentGradients } from "@/lib/accents";
import { Card } from "@/components/ui/Card";
import { TrendDelta } from "@/components/ui/TrendDelta";
import { clusterMarketId, liveDelta, marketsStore } from "@/engine/markets";
import { useStore } from "@/engine/store";
import { openPrediction } from "@/engine/ui";
import type { Accent, ClusterTheme, EventCluster } from "@/types";

interface EventClusterCardProps {
  cluster: EventCluster;
}

const themeAccents: Record<ClusterTheme, Accent> = {
  cricket: "emerald",
  elections: "violet",
  bollywood: "rose",
};

function ClusterCover({ cluster }: { cluster: EventCluster }) {
  return (
    <div
      className={cn(
        "relative flex h-[88px] flex-col justify-center overflow-hidden bg-gradient-to-br px-4",
        accentGradients[themeAccents[cluster.theme]],
      )}
    >
      {/* Decorative shapes standing in for editorial cover art. */}
      <div className="absolute -top-10 -right-6 size-28 rounded-full bg-white/10" />
      <div className="absolute -right-12 bottom-[-3.5rem] size-32 rounded-full bg-white/10" />
      <span className="absolute right-5 text-4xl opacity-25" aria-hidden>
        <Glyph name={cluster.glyph} />
      </span>
      <p className="relative flex items-center gap-2 text-sm font-bold tracking-wide text-white uppercase">
        <span aria-hidden><Glyph name={cluster.glyph} /></span>
        {cluster.title}
      </p>
      <p className="relative mt-1 text-xs font-medium text-white/80">
        {cluster.activeMarkets} Active Markets
      </p>
    </div>
  );
}

export function EventClusterCard({ cluster }: EventClusterCardProps) {
  const markets = useStore(marketsStore);

  return (
    <Card hoverable className="overflow-hidden">
      <ClusterCover cluster={cluster} />
      <div className="px-4 pt-1 pb-4">
        <ul className="divide-y divide-slate-100">
          {cluster.markets.map((market) => {
            const id = clusterMarketId(cluster.id, market.title);
            const live = markets[id];
            const probability = live?.probability ?? market.probability;
            const delta = live ? liveDelta(live) : market.delta;
            return (
              <li key={market.title}>
                <button
                  type="button"
                  onClick={() =>
                    openPrediction({ id, title: market.title, probability })
                  }
                  className="flex w-full cursor-pointer items-center gap-2 rounded-md py-2.5 text-left transition-colors hover:bg-slate-50/80"
                >
                  <p className="flex-1 pr-1 text-[13px] leading-snug text-slate-600">
                    {market.title}
                  </p>
                  <span className="text-sm font-bold text-slate-900">
                    {probability}%
                  </span>
                  <TrendDelta delta={delta} className="min-w-12 justify-end text-xs" />
                </button>
              </li>
            );
          })}
        </ul>
        <div className="border-t border-slate-100 pt-3">
          <Link
            to={`/search?${new URLSearchParams({ q: cluster.title, type: "Event" })}`}
            className="group flex cursor-pointer items-center gap-1.5 text-[13px] font-semibold text-brand-600 transition-colors hover:text-brand-800"
          >
            Explore event
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>
    </Card>
  );
}
