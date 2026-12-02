import {
  type CandlestickSeriesPartialOptions,
  ColorType,
  CrosshairMode,
  type DeepPartial,
  type ChartOptions,
  LineStyle,
} from "lightweight-charts";

/** Chart colours, read from the CSS tokens in globals.css so the chart follows the theme. */
export interface ChartPalette {
  readonly background: string;
  readonly text: string;
  readonly grid: string;
  readonly border: string;
  readonly crosshair: string;
  readonly up: string;
  readonly down: string;
}

export function readPalette(element: HTMLElement = document.documentElement): ChartPalette {
  const style = getComputedStyle(element);
  const token = (name: string) => style.getPropertyValue(name).trim();
  return {
    background: token("--background"),
    text: token("--muted"),
    grid: token("--grid"),
    border: token("--line"),
    crosshair: token("--crosshair"),
    up: token("--up"),
    down: token("--down"),
  };
}

/** `#26a69a` + 0.35 → `rgba(38, 166, 154, 0.35)`; non-hex colours are returned unchanged. */
export function withAlpha(hex: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return hex;
  const value = Number.parseInt(match[1], 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

export function chartOptions(p: ChartPalette): DeepPartial<ChartOptions> {
  return {
    autoSize: true,
    layout: {
      background: { type: ColorType.Solid, color: p.background },
      textColor: p.text,
      fontSize: 11,
      attributionLogo: false,
    },
    grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: { color: p.crosshair, style: LineStyle.Dashed, labelBackgroundColor: p.border },
      horzLine: { color: p.crosshair, style: LineStyle.Dashed, labelBackgroundColor: p.border },
    },
    rightPriceScale: { borderColor: p.border },
    timeScale: { borderColor: p.border, timeVisible: true, secondsVisible: false, rightOffset: 6 },
  };
}

export function candleOptions(p: ChartPalette): CandlestickSeriesPartialOptions {
  return {
    upColor: p.up,
    downColor: p.down,
    wickUpColor: p.up,
    wickDownColor: p.down,
    borderVisible: false,
  };
}
