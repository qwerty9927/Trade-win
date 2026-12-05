"use client";

import { NumberInput } from "@/components/ui/NumberInput";
import type { FuturesSettings } from "@/features/pnl/utils/futuresPnl";

type Props = {
  readonly settings: FuturesSettings;
  readonly onChange: (settings: FuturesSettings) => void;
};

/**
 * Leverage, maintenance margin rate and total funding inputs of a USDⓈ-M perpetual.
 * Any number is accepted; the calculator's result explains a value it can't use.
 */
export function FuturesFields({ settings, onChange }: Props) {
  const commit = (key: keyof FuturesSettings) => (value: number) => {
    onChange({ ...settings, [key]: value });
    return true;
  };

  return (
    <div className="grid gap-2">
      <NumberInput id="pnl-leverage" label="Leverage ×" value={settings.leverage} onCommit={commit("leverage")} />
      <span title="Maintenance margin rate of the position's bracket (Binance BTCUSDT's first bracket is 0.4%)">
        <NumberInput
          id="pnl-maintenance"
          label="Maint. margin %"
          value={settings.maintenanceRatePct}
          onCommit={commit("maintenanceRatePct")}
        />
      </span>
      <span title="Sum of the funding rates over the holding time. Positive: longs pay shorts.">
        <NumberInput
          id="pnl-funding"
          label="Funding % (total)"
          value={settings.fundingRatePct}
          onCommit={commit("fundingRatePct")}
        />
      </span>
    </div>
  );
}
