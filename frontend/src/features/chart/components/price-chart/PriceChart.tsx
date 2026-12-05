"use client";

import {
  CandlestickSeries,
  CrosshairMode,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  LineStyle,
  type LogicalRange,
  type MouseEventParams,
  type Time,
  type UTCTimestamp,
  createChart,
} from "lightweight-charts";
import { useEffect, useRef } from "react";

import { candleOptions, chartOptions, readPalette } from "@/features/chart/components/price-chart/chartTheme";
import { formatCrosshairTime, formatTickMark } from "@/features/chart/utils/timeZone";
import { useFillBoxLayer } from "@/features/chart/hooks/fillBoxLayer";
import {
  type AnyRailToolId,
  type ChartDrawing,
  type CreateDrawingPayload,
  DrawingPrimitive,
  isCursorTool,
  type PositionAccount,
  type UpdateDrawingPayload,
  useDrawingController,
} from "@/features/drawings";
import type { FillBox } from "@/features/pnl";
import { type ChartBar, diffBars, isUpBar } from "@/lib/market/candles";
import { withAlpha } from "@/lib/utils/color";
import { decimalsFor } from "@/lib/utils/format";

const VISIBLE_BARS = 140;
/** Ask for older bars once the view scrolls within this many bars of the oldest one. */
const LOAD_OLDER_WITHIN_BARS = 20;
const VOLUME_ALPHA = 0.35;

interface ChartApi {
  readonly chart: IChartApi;
  readonly candles: ISeriesApi<"Candlestick">;
  readonly volume: ISeriesApi<"Histogram">;
  readonly primitive: DrawingPrimitive;
}

/** Average entry of your recorded futures position, drawn as a plain dashed line. */
export type EntryLine = {
  readonly price: number;
  readonly side: "long" | "short";
};

interface PriceChartProps {
  readonly symbol: string;
  readonly bars: readonly ChartBar[];
  readonly priceIncrement: string;
  /** Hovered bar, or `null` when the crosshair leaves the chart. */
  readonly onHover: (bar: ChartBar | null) => void;
  readonly activeToolId: AnyRailToolId;
  readonly drawings: readonly ChartDrawing[];
  readonly selectedDrawingId: string | null;
  readonly onSelectDrawing: (id: string | null) => void;
  readonly onToolComplete: () => void;
  readonly onCreateDrawing: (payload: CreateDrawingPayload) => Promise<ChartDrawing | null>;
  readonly onUpdateDrawing: (
    id: string,
    payload: UpdateDrawingPayload,
  ) => Promise<ChartDrawing | null>;
  readonly onDeleteDrawing: (id: string) => Promise<void>;
  readonly onRequestAnnotationEdit: (drawingId: string) => void;
  readonly onRegisterCancelDraft: (fn: () => void) => void;
  readonly positionAccount: PositionAccount;
  /** Called when the view nears the oldest loaded bar, to load an older page. */
  readonly onNeedOlderBars: () => void;
  readonly entryLine: EntryLine | null;
  /** IANA zone the time axis and crosshair label times in; bar times stay UTC. */
  readonly timeZone: string;
  /** False for daily bars, whose labels show dates only. */
  readonly isIntraday: boolean;
  /** Read-only Long/Short boxes of your recorded fills that have TP/SL. */
  readonly fillBoxes: readonly FillBox[];
}

function candlePoint({ time, open, high, low, close }: ChartBar) {
  return { time: time as UTCTimestamp, open, high, low, close };
}

/** Candle times are always UTC seconds here; other `Time` shapes never reach the chart. */
function utcSecondsOf(time: Time): number {
  return typeof time === "number" ? time : 0;
}

function volumePoints(bars: readonly ChartBar[]) {
  const { up, down } = readPalette();
  return bars.map((bar) => ({
    time: bar.time as UTCTimestamp,
    value: bar.volume,
    color: withAlpha(isUpBar(bar) ? up : down, VOLUME_ALPHA),
  }));
}

/** Candlesticks + volume histogram + drawing primitive (lightweight-charts v5). */
export function PriceChart({
  symbol,
  bars,
  priceIncrement,
  onHover,
  activeToolId,
  drawings,
  selectedDrawingId,
  onSelectDrawing,
  onToolComplete,
  onCreateDrawing,
  onUpdateDrawing,
  onDeleteDrawing,
  onRequestAnnotationEdit,
  onRegisterCancelDraft,
  positionAccount,
  onNeedOlderBars,
  entryLine,
  timeZone,
  isIntraday,
  fillBoxes,
}: PriceChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<ChartApi | null>(null);
  const barsRef = useRef(bars);
  const onHoverRef = useRef(onHover);
  const onNeedOlderRef = useRef(onNeedOlderBars);

  useEffect(() => {
    onHoverRef.current = onHover;
  }, [onHover]);

  useEffect(() => {
    onNeedOlderRef.current = onNeedOlderBars;
  }, [onNeedOlderBars]);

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
    const primitive = new DrawingPrimitive();
    candles.attachPrimitive(primitive);

    chart.priceScale("volume").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    candles.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.22 } });

    const onMove = (param: MouseEventParams) => {
      const hovered =
        param.time === undefined ? null : barsRef.current.find((b) => b.time === param.time);
      onHoverRef.current(hovered ?? null);
    };
    chart.subscribeCrosshairMove(onMove);

    const onRange = (range: LogicalRange | null) => {
      if (range && barsRef.current.length > 0 && range.from < LOAD_OLDER_WITHIN_BARS) {
        onNeedOlderRef.current();
      }
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(onRange);

    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    const onScheme = () => {
      const next = readPalette();
      chart.applyOptions(chartOptions(next));
      candles.applyOptions(candleOptions(next));
      volume.setData(volumePoints(barsRef.current));
    };
    scheme.addEventListener("change", onScheme);

    apiRef.current = { chart, candles, volume, primitive };
    return () => {
      scheme.removeEventListener("change", onScheme);
      chart.unsubscribeCrosshairMove(onMove);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange);
      candles.detachPrimitive(primitive);
      chart.remove();
      apiRef.current = null;
    };
  }, []);

  const { hoveredId, cancelDraft } = useDrawingController({
    containerRef,
    apiRef,
    symbol,
    bars,
    priceIncrement,
    activeToolId,
    drawings,
    selectedId: selectedDrawingId,
    onSelectId: onSelectDrawing,
    onToolComplete,
    onCreateDrawing,
    onUpdateDrawing,
    onDeleteDrawing,
    onRequestAnnotationEdit,
    positionAccount,
  });

  useEffect(() => {
    onRegisterCancelDraft(cancelDraft);
  }, [cancelDraft, onRegisterCancelDraft]);

  useEffect(() => {
    const chart = apiRef.current?.chart;
    if (!chart) return;
    const hideCrosshair = activeToolId === "cursor_arrow" || activeToolId === "cursor_dot";
    chart.applyOptions({
      crosshair: { mode: hideCrosshair ? CrosshairMode.Hidden : CrosshairMode.Normal },
    });
  }, [activeToolId]);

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
    if (change.kind === "prepend") {
      // Older bars arrived in front: keep the view on the same bars instead of jumping to the end.
      const range = api.chart.timeScale().getVisibleLogicalRange();
      api.candles.setData(bars.map(candlePoint));
      api.volume.setData(volumePoints(bars));
      if (range) {
        api.chart.timeScale().setVisibleLogicalRange({
          from: range.from + change.added,
          to: range.to + change.added,
        });
      }
      return;
    }
    api.candles.setData(bars.map(candlePoint));
    api.volume.setData(volumePoints(bars));
    api.chart.timeScale().setVisibleLogicalRange({
      from: bars.length - VISIBLE_BARS,
      to: bars.length + 4,
    });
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

  useEffect(() => {
    // Only the labels change: bars, drawings and fill boxes keep their UTC times.
    apiRef.current?.chart.applyOptions({
      localization: {
        timeFormatter: (time: Time) => formatCrosshairTime(utcSecondsOf(time), timeZone, isIntraday),
      },
      timeScale: {
        tickMarkFormatter: (time: Time, tickMarkType: number) =>
          formatTickMark(utcSecondsOf(time), tickMarkType, timeZone, isIntraday),
      },
    });
  }, [timeZone, isIntraday]);

  useFillBoxLayer(apiRef, fillBoxes, bars);

  const entryPrice = entryLine?.price ?? null;
  const entrySide = entryLine?.side ?? null;
  useEffect(() => {
    const candles = apiRef.current?.candles;
    if (!candles || entryPrice === null || entrySide === null) return;
    const palette = readPalette();
    const line = candles.createPriceLine({
      price: entryPrice,
      color: entrySide === "long" ? palette.up : palette.down,
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: "Entry",
    });
    return () => {
      // The chart may already be gone on unmount; only an attached series still owns the line.
      if (apiRef.current?.candles === candles) candles.removePriceLine(line);
    };
  }, [entryPrice, entrySide]);

  const cursorClass = !isCursorTool(activeToolId)
    ? "cursor-crosshair"
    : activeToolId === "cursor_eraser" && hoveredId
      ? "cursor-pointer"
      : activeToolId === "cursor_arrow"
        ? "cursor-default"
        : "cursor-crosshair";

  return (
    <div
      ref={containerRef}
      className={`absolute inset-0 ${cursorClass}`}
      data-testid="price-chart"
    />
  );
}
