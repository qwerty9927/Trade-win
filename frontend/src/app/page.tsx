import { Suspense } from "react";

import { BackendStatus } from "@/components/BackendStatus";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-24 sm:px-8">
      <h1 className="text-3xl font-semibold tracking-tight">Trade-win</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        Next.js frontend · FastAPI backend · MongoDB
      </p>
      <Suspense fallback={<p className="text-sm text-zinc-500">Checking backend…</p>}>
        <BackendStatus />
      </Suspense>
    </main>
  );
}
