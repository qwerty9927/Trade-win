import type { LiveStatus as Status } from "@/components/chart/hooks/useLiveFeed";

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

function label(status: Status, retryIn: number | null): string {
  if (status === "live") return "Live";
  if (status === "connecting") return "Connecting…";
  if (status === "offline") return "Offline";
  return retryIn === null ? "Reconnecting" : `Reconnecting · ${retryIn}s`;
}

/** Toolbar chip for the live feed (Figma frames 01, 04, 05, 06). */
export function LiveStatus({ status, retryIn }: Props) {
  return (
    <span
      role="status"
      aria-live="polite"
      className="inline-flex h-6 items-center gap-1.5 rounded-full bg-surface-2 px-2 text-[11px] text-subtle"
    >
      <span aria-hidden className={`size-1.5 rounded-full ${TONE[status]}`} />
      {label(status, retryIn)}
    </span>
  );
}
