import { connection } from "next/server";

import { ApiError, getHealth } from "@/lib/api/backendClient";

type Tone = "ok" | "warn" | "error";

const TONE_CLASSES: Record<Tone, string> = {
  ok: "bg-emerald-500",
  warn: "bg-amber-500",
  error: "bg-red-500",
};

async function loadStatus(): Promise<{ tone: Tone; label: string }> {
  try {
    const { data } = await getHealth();
    if (data?.database === "up") return { tone: "ok", label: "API and MongoDB online" };
    return { tone: "warn", label: "API online, MongoDB unreachable" };
  } catch (error) {
    const message = error instanceof ApiError ? error.message : "Unknown error";
    return { tone: "error", label: message };
  }
}

export async function BackendStatus() {
  // Backend health is live data: stop prerendering here and check per request.
  await connection();
  const { tone, label } = await loadStatus();
  return (
    <p className="flex items-center gap-2 text-sm" role="status">
      <span className={`size-2.5 rounded-full ${TONE_CLASSES[tone]}`} aria-hidden />
      {label}
    </p>
  );
}
