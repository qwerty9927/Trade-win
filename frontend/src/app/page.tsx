import Link from "next/link";
import { Suspense } from "react";

import { BackendStatus } from "@/components/common/BackendStatus";
import { DEFAULT_SYMBOL, chartHref } from "@/lib/market/chartParams";
import { DEFAULT_INTERVAL } from "@/lib/market/intervals";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-24 sm:px-8">
      <h1 className="text-3xl font-semibold tracking-tight">Trade-win</h1>
      <p className="text-muted">Next.js frontend · Rust (Axum) backend · MongoDB</p>
      <Link
        href={chartHref({ symbol: DEFAULT_SYMBOL, interval: DEFAULT_INTERVAL })}
        className="w-fit rounded bg-accent px-4 py-2 text-sm font-semibold text-accent-fg"
      >
        Open chart →
      </Link>
      <Suspense fallback={<p className="text-sm text-zinc-500">Checking backend…</p>}>
        <BackendStatus />
      </Suspense>
    </main>
  );
}
