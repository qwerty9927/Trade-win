import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { ChartSkeleton } from "@/components/chart/overlays/ChartStates";
import { ChartView } from "@/components/chart/ChartView";
import { loadMarkets } from "@/lib/api/markets";
import { parseChartParams } from "@/lib/market/params";

export const metadata: Metadata = { title: "Chart · Trade-win" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Reads the URL and the market list at request time; streams in behind the skeleton. */
async function ChartWorkspace({ searchParams }: { readonly searchParams: SearchParams }) {
  // The market list is fetched per request (with a timeout): stop prerendering first.
  await connection();
  const [params, result] = await Promise.all([searchParams, loadMarkets()]);
  const { symbol, interval } = parseChartParams(params);
  return (
    <ChartView
      key={`${symbol}|${interval}`}
      markets={result.ok ? result.markets : []}
      marketsError={result.ok ? null : result.error}
      initialSymbol={symbol}
      initialInterval={interval}
    />
  );
}

export default function ChartPage({ searchParams }: { readonly searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <div className="relative h-dvh bg-surface">
          <ChartSkeleton />
        </div>
      }
    >
      <ChartWorkspace searchParams={searchParams} />
    </Suspense>
  );
}
