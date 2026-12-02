"use client";

import {
  CandlestickSeries,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  type MouseEventParams,
  type UTCTimestamp,
  createChart,
} from "lightweight-charts";
import { useEffect, useRef } from "react";

import { candleOptions, chartOptions, readPalette, withAlpha } from "@/components/chart/chartTheme";
import { type ChartBar, diffBars, isUpBar } from "@/lib/market/candles";
import { decimalsFor } from "@/lib/market/format";

const VISIBLE_BARS = 140;
const VOLUME_ALPHA = 0.35;

interface ChartApi {
  readonly chart: IChartApi;
  readonly candles: ISeriesApi<"Candlestick">;
  readonly volume: ISeriesApi<"Histogram">;
}

interface PriceChartProps {
  readonly bars: readonly ChartBar[];
  readonly priceIncrement: string;
  /** Hovered bar, or `null` when the crosshair leaves the chart. */
  readonly onHover: (bar: ChartBar | null) => void;
}

function candlePoint({ time, open, high, low, close }: ChartBar) {
  return { time: time as UTCTimestamp, open, high, low, close };
}

function volumePoints(bars: readonly ChartBar[]) {
  const { up, down } = readPalette();
  return bars.map((bar) => ({
    time: bar.time as UTCTimestamp,
    value: bar.volume,
    color: withAlpha(isUpBar(bar) ? up : down, VOLUME_ALPHA),
  }));
}

/** Candlesticks + volume histogram (lightweight-charts v5). Created once; data swapped in place. */
export function PriceChart({ bars, priceIncrement, onHover }: PriceChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<ChartApi | null>(null);
  const barsRef = useRef(bars);
  const onHoverRef = useRef(onHover);

  useEffect(() => {
    onHoverRef.current = onHover;
  }, [onHover]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const palette = readPalette();
    const chart = createChart(container, chartOptions(palette));
    const candles = chart.addSeries(CandlestickSeries, candleOptions(palette));
    const volume = chart.addSeries(HistogramSeries, {
      priceScaleId: "volume",
      priceFormat: { type: "volume" },
      lastValueVisible: false,
      priceLineVisible: false,
    });
    chart.priceScale("volume").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    candles.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.22 } });

    const onMove = (param: MouseEventParams) => {
      const hovered = param.time === undefined ? null : barsRef.current.find((b) => b.time === param.time);
      onHoverRef.current(hovered ?? null);
    };
    chart.subscribeCrosshairMove(onMove);

    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    const onScheme = () => {
      const next = readPalette();
      chart.applyOptions(chartOptions(next));
      candles.applyOptions(candleOptions(next));
      volume.setData(volumePoints(barsRef.current));
    };
    scheme.addEventListener("change", onScheme);

    apiRef.current = { chart, candles, volume };
    return () => {
      scheme.removeEventListener("change", onScheme);
      chart.unsubscribeCrosshairMove(onMove);
      chart.remove();
      apiRef.current = null;
    };
  }, []);

  useEffect(() => {
    const previous = barsRef.current;
    barsRef.current = bars;
    const api = apiRef.current;
    if (!api) return;
    const change = previous === bars ? { kind: "reset" as const } : diffBars(previous, bars);
    if (change.kind === "update") {
      // Live ticks: only the forming bar (and maybe a new one) changed, so patch in place.
      const points = volumePoints(change.bars);
      change.bars.forEach((bar, index) => {
        api.candles.update(candlePoint(bar));
        api.volume.update(points[index]);
      });
      return;
    }
    api.candles.setData(bars.map(candlePoint));
    api.volume.setData(volumePoints(bars));
    api.chart.timeScale().setVisibleLogicalRange({ from: bars.length - VISIBLE_BARS, to: bars.length + 4 });
  }, [bars]);

  useEffect(() => {
    const minMove = Number(priceIncrement);
    apiRef.current?.candles.applyOptions({
      priceFormat: {
        type: "price",
        precision: decimalsFor(priceIncrement),
        minMove: Number.isFinite(minMove) && minMove > 0 ? minMove : 0.01,
      },
    });
  }, [priceIncrement]);

  return <div ref={containerRef} className="absolute inset-0" data-testid="price-chart" />;
}
