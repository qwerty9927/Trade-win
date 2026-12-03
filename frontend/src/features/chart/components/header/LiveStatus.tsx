import type { LiveStatus as Status } from "@/features/chart/hooks/useLiveFeed";

const TONE: Record<Status, string> = {
  live: "bg-up",
  connecting: "bg-muted",
  reconnecting: "bg-accent",
  offline: "bg-down",
};

type Props = {
  readonly status: Status;
  /** Seconds until the next reconnect attempt, when known. */
  readonly retryIn: number | null;
};

const LABEL: Record<Status, string> = {
  live: "Live",
  connecting: "Connecting…",
  reconnecting: "Reconnecting",
  offline: "Offline",
};

/**
 * Toolbar chip for the live feed (Figma frames 01, 04, 05, 06). The reconnect countdown is
 * hidden on narrow screens, where the reconnect banner over the chart already shows it.
 */
export function LiveStatus({ status, retryIn }: Props) {
  const showCountdown = status === "reconnecting" && retryIn !== null;
  return (
    <span
      role="status"
      aria-live="polite"
      className="inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full bg-surface-2 px-2 text-[11px] text-subtle"
    >
      <span aria-hidden className={`size-1.5 rounded-full ${TONE[status]}`} />
      {LABEL[status]}
      {showCountdown && <span className="hidden sm:inline">{` · ${retryIn}s`}</span>}
    </span>
  );
}
