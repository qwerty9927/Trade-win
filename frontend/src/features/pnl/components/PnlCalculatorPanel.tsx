"use client";

import { useState } from "react";

import { NumberInput } from "@/components/ui/NumberInput";
import { FuturesFields } from "@/features/pnl/components/FuturesFields";
import { FuturesResults } from "@/features/pnl/components/FuturesResults";
import { MyFuturesPosition } from "@/features/pnl/components/MyFuturesPosition";
import { QuantityRow, ResultNotice, Row, ScenarioRow, Segmented } from "@/features/pnl/components/PanelControls";
import type { FuturesPositionStore } from "@/features/pnl/hooks/useFuturesPosition";
import { type FuturesSettings, computeFuturesPnl, qtyForMargin } from "@/features/pnl/utils/futuresPnl";
import {
  type TradeOutcome,
  type TradeSide,
  computeTradePnl,
  qtyForAmount,
} from "@/features/pnl/utils/tradePnl";
import { formatChange, formatPercent, formatPrice } from "@/lib/utils/format";

type SizeMode = "qty" | "amount";
type Market = "spot" | "futures";

type PlannedPosition = {
  readonly side: TradeSide;
  readonly entry: number;
  readonly target: number;
  readonly stop: number;
};

/** Everything besides the trade itself that decides its P&L. */
type Pricing = {
  readonly market: Market;
  readonly feeRatePct: number;
  readonly futures: FuturesSettings;
};

type Trade = {
  readonly side: TradeSide;
  readonly entry: number;
  readonly exit: number;
  readonly qty: number;
};

type Props = {
  readonly symbol: string;
  readonly priceIncrement: string | undefined;
  readonly lastPrice: number | null;
  readonly defaultFeeRatePct: number;
  /** Levels of the selected Long/Short Position drawing, if one is selected. */
  readonly plannedPosition: PlannedPosition | null;
  /** Your recorded futures fills and net position on this symbol. */
  readonly futuresPosition: FuturesPositionStore;
};

const SIDES: readonly TradeSide[] = ["long", "short"];
const MARKETS: readonly { readonly value: Market; readonly label: string }[] = [
  { value: "spot", label: "Spot" },
  { value: "futures", label: "Futures" },
];
/** Binance BTCUSDT's first bracket: up to 125×, 0.4% maintenance margin rate. */
const DEFAULT_FUTURES: FuturesSettings = { leverage: 10, maintenanceRatePct: 0.4, fundingRatePct: 0 };
const DISCLAIMERS: Readonly<Record<Market, string>> = {
  spot: "Estimate only; fees are a flat % of each side. Not tax advice.",
  futures:
    "Estimate only: last price stands in for Binance's mark price; isolated margin, one bracket. Not investment advice.",
};

/** Calculator for the P&L of one spot or USDⓈ-M futures trade on the current symbol. */
export function PnlCalculatorPanel({
  symbol,
  priceIncrement,
  lastPrice,
  defaultFeeRatePct,
  plannedPosition,
  futuresPosition,
}: Props) {
  const [base, quote] = symbol.split("-");
  const [market, setMarket] = useState<Market>("spot");
  const [side, setSide] = useState<TradeSide>("long");
  const [entry, setEntry] = useState<number | null>(null);
  const [typedExit, setTypedExit] = useState<number | null>(null);
  const [exitLive, setExitLive] = useState(true);
  const [sizeMode, setSizeMode] = useState<SizeMode>("qty");
  const [size, setSize] = useState<number | null>(null);
  const [feeRatePct, setFeeRatePct] = useState(defaultFeeRatePct);
  const [futures, setFutures] = useState(DEFAULT_FUTURES);

  const pricing: Pricing = { market, feeRatePct, futures };
  const exit = exitLive ? lastPrice : typedExit;
  const qty = resolveQty(pricing, sizeMode, size, entry);
  const trade = entry !== null && exit !== null && qty !== null ? { side, entry, exit, qty } : null;
  const price = (value: number | string) => formatPrice(value, priceIncrement);
  // Scenarios price the drawing's own trade (its side and entry) at the panel's size and settings.
  const plannedQty = plannedPosition ? resolveQty(pricing, sizeMode, size, plannedPosition.entry) : null;
  const scenario = (planned: PlannedPosition, exitPrice: number) =>
    plannedQty === null
      ? null
      : scenarioNet(pricing, { side: planned.side, entry: planned.entry, exit: exitPrice, qty: plannedQty });
  const shownQty = sizeMode === "amount" ? qty : null;
  const spotOutcome = market === "spot" && trade ? computeTradePnl({ ...trade, feeRatePct }) : null;
  const futuresOutcome = market === "futures" && trade ? computeFuturesPnl({ ...trade, feeRatePct, ...futures }) : null;
  const amountLabel = market === "futures" ? `Margin (${quote})` : `Amount (${quote})`;

  const fillFromDrawing = (planned: PlannedPosition) => {
    setSide(planned.side);
    setEntry(planned.entry);
    setTypedExit(planned.target);
    setExitLive(false);
  };

  return (
    <section aria-label="Profit and loss calculator" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 text-xs">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">P&amp;L calculator</h2>
        <span className="text-[11px] text-muted">{symbol}</span>
      </div>

      <div className="flex flex-wrap gap-2">
        <Segmented label="Market" options={MARKETS} value={market} onChange={setMarket} />
        <Segmented
          label="Side"
          options={SIDES.map((value) => ({ value, label: value === "long" ? "Long" : "Short" }))}
          value={side}
          onChange={setSide}
        />
      </div>

      <div className="grid gap-2">
        <NumberInput
          id="pnl-entry"
          label={`Entry (${quote})`}
          value={entry}
          widthClassName="w-24"
          placeholder={lastPrice !== null ? String(lastPrice) : undefined}
          onCommit={(n) => commitPositive(n, setEntry)}
        />
        <div className="flex items-center justify-between gap-2">
          <NumberInput
            id="pnl-exit"
            label={`Exit (${quote})`}
            value={exit}
            widthClassName="w-24"
            onFocus={() => {
              setTypedExit(exit);
              setExitLive(false);
            }}
            onCommit={(n) => commitPositive(n, setTypedExit)}
          />
          <button
            type="button"
            aria-pressed={exitLive}
            aria-label="Use last price as exit"
            disabled={lastPrice === null}
            title="Follow the last price"
            onClick={() => setExitLive(true)}
            className={`rounded border px-1.5 py-0.5 text-[11px] disabled:opacity-40 ${
              exitLive ? "border-foreground bg-foreground text-background" : "border-line text-subtle hover:bg-surface-2 hover:text-foreground"
            }`}
          >
            Live
          </button>
        </div>
        <div className="flex items-center justify-between gap-2">
          <NumberInput
            id="pnl-size"
            label={sizeMode === "qty" ? `Size (${base})` : amountLabel}
            value={size}
            widthClassName="w-24"
            onCommit={(n) => commitPositive(n, setSize)}
          />
          <Segmented
            label="Size unit"
            options={[
              { value: "qty", label: base ?? "Qty" },
              { value: "amount", label: quote ?? "Amount" },
            ]}
            value={sizeMode}
            onChange={setSizeMode}
          />
        </div>
        <NumberInput
          id="pnl-fee"
          label="Fee %"
          value={feeRatePct}
          onCommit={(n) => {
            if (!(n >= 0 && n < 100)) return false;
            setFeeRatePct(n);
            return true;
          }}
        />
        {market === "futures" && <FuturesFields settings={futures} onChange={setFutures} />}
      </div>

      {plannedPosition && (
        <button
          type="button"
          onClick={() => fillFromDrawing(plannedPosition)}
          className="self-start rounded border border-line px-2 py-1 text-[11px] text-subtle hover:bg-surface-2 hover:text-foreground"
        >
          Fill from selected {plannedPosition.side} position
        </button>
      )}

      {market === "futures" ? (
        <FuturesResults outcome={futuresOutcome} qty={shownQty} base={base} price={price} />
      ) : (
        <SpotResults outcome={spotOutcome} qty={shownQty} base={base} price={price} />
      )}

      {plannedPosition && plannedQty !== null && (
        <dl aria-label="Selected position scenarios" className="grid grid-cols-2 gap-x-2 gap-y-1 border-t border-line pt-2">
          <dt className="text-[11px] text-muted">Selected {plannedPosition.side}</dt>
          <dd className="text-right font-mono text-[11px] text-muted tabular-nums">
            from {price(plannedPosition.entry)}
          </dd>
          <ScenarioRow
            label={`At target ${price(plannedPosition.target)}`}
            net={scenario(plannedPosition, plannedPosition.target)}
          />
          <ScenarioRow
            label={`At stop ${price(plannedPosition.stop)}`}
            net={scenario(plannedPosition, plannedPosition.stop)}
          />
        </dl>
      )}

      <MyFuturesPosition
        store={futuresPosition}
        base={base}
        quote={quote}
        lastPrice={lastPrice}
        maintenanceRatePct={futures.maintenanceRatePct}
        defaultLeverage={futures.leverage}
        price={price}
      />

      <p className="mt-auto text-[10px] text-muted">{DISCLAIMERS[market]}</p>
    </section>
  );
}

function resolveQty(pricing: Pricing, mode: SizeMode, size: number | null, entry: number | null): number | null {
  if (size === null) return null;
  if (mode === "qty") return size;
  if (entry === null) return null;
  return pricing.market === "futures"
    ? qtyForMargin(size, entry, pricing.futures.leverage)
    : qtyForAmount(size, entry, pricing.feeRatePct);
}

function scenarioNet(pricing: Pricing, trade: Trade): number | null {
  const outcome =
    pricing.market === "futures"
      ? computeFuturesPnl({ ...trade, feeRatePct: pricing.feeRatePct, ...pricing.futures })
      : computeTradePnl({ ...trade, feeRatePct: pricing.feeRatePct });
  return outcome.ok ? outcome.result.net : null;
}

function commitPositive(value: number, set: (n: number) => void): boolean {
  if (!(value > 0)) return false;
  set(value);
  return true;
}

type SpotResultsProps = {
  readonly outcome: TradeOutcome | null;
  readonly qty: number | null;
  readonly base: string | undefined;
  readonly price: (value: number) => string;
};

function SpotResults({ outcome, qty, base, price }: SpotResultsProps) {
  if (!outcome?.ok) return <ResultNotice error={outcome?.error ?? null} />;

  const { result } = outcome;
  const tone = result.net >= 0 ? "text-up-text" : "text-down-text";
  return (
    <div aria-live="polite" className="grid gap-2">
      <p className="flex items-baseline justify-between">
        <span className="text-subtle">Net P&amp;L</span>
        <span className={`font-mono text-lg font-semibold tabular-nums ${tone}`}>
          {formatChange(result.net)} <span className="text-xs">({formatPercent(result.returnPct)})</span>
        </span>
      </p>
      <dl className="grid grid-cols-2 gap-x-2 gap-y-1">
        {qty !== null && <QuantityRow qty={qty} base={base} />}
        <Row label="Position value" value={formatPrice(result.notional)} />
        <Row label="Gross P&L" value={formatChange(result.gross)} />
        <Row label="Fees" value={formatPrice(result.fees)} />
        <Row label="Break-even" value={price(result.breakEven)} />
      </dl>
    </div>
  );
}
