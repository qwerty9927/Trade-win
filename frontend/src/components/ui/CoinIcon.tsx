const HUES = [32, 210, 265, 150, 0, 190, 45, 320];

/** Stable hue per currency code so each coin keeps its colour. */
function hueFor(code: string): number {
  const sum = [...code].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return HUES[sum % HUES.length];
}

interface CoinIconProps {
  readonly code: string;
  readonly size?: "sm" | "md";
}

/** Round letter badge standing in for a coin logo. */
export function CoinIcon({ code, size = "sm" }: CoinIconProps) {
  const dimension = size === "sm" ? "size-4 text-[9px]" : "size-6 text-[11px]";
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${dimension}`}
      style={{ backgroundColor: `hsl(${hueFor(code)} 70% 48%)` }}
    >
      {code.charAt(0)}
    </span>
  );
}
