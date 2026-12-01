import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  SeriesType,
  Time,
  UTCTimestamp,
} from "lightweight-charts";

import { withAlpha } from "@/components/chart/chartTheme";
import type {
  ChartDrawing,
  DrawingAnchor,
  DrawingLineStyle,
  DrawingStyle,
  DrawingToolId,
} from "@/lib/api/types";
import { getToolDefinition } from "@/lib/drawings/catalog";
import {
  FIB_LEVELS,
  type ScreenPoint,
  type TimeCoordAdapter,
  computeAnchoredVwap,
  computeLinearRegression,
  computePositionMetrics,
  computeVolumeProfile,
  projectTimeToX,
} from "@/lib/drawings/geometry";
import type { ChartBar } from "@/lib/market/candles";

export interface DraftDrawing {
  readonly tool: DrawingToolId;
  readonly anchors: readonly DrawingAnchor[];
  readonly style: DrawingStyle;
  readonly label: string | null;
}

export interface PrimitiveRenderState {
  readonly bars: readonly ChartBar[];
  readonly drawings: readonly ChartDrawing[];
  readonly draft: DraftDrawing | null;
  readonly selectedId: string | null;
  readonly hoveredId: string | null;
  readonly eraserActive: boolean;
  readonly spotlightTrail: readonly ScreenPoint[];
  readonly magicSnap: { readonly x: number; readonly y: number; readonly label: string } | null;
}

const DEFAULT_RENDER_STATE: PrimitiveRenderState = {
  bars: [],
  drawings: [],
  draft: null,
  selectedId: null,
  hoveredId: null,
  eraserActive: false,
  spotlightTrail: [],
  magicSnap: null,
};

function dashFor(style: DrawingLineStyle): number[] {
  if (style === "dashed") return [6, 4];
  if (style === "dotted") return [2, 3];
  return [];
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  bgColor: string,
  textColor = "#ffffff",
) {
  ctx.save();
  ctx.font = "11px Inter, system-ui, sans-serif";
  const metrics = ctx.measureText(text);
  const padX = 6;
  const w = metrics.width + padX * 2;
  const h = 20;
  const clampedX = Math.max(4, x);
  const clampedY = Math.max(h / 2 + 4, y);
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(clampedX, clampedY - h / 2, w, h, 4);
  ctx.fill();
  ctx.fillStyle = textColor;
  ctx.textBaseline = "middle";
  ctx.fillText(text, clampedX + padX, clampedY);
  ctx.restore();
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  from: ScreenPoint,
  to: ScreenPoint,
  size = 9,
) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - size * Math.cos(angle - Math.PI / 6), to.y - size * Math.sin(angle - Math.PI / 6));
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - size * Math.cos(angle + Math.PI / 6), to.y - size * Math.sin(angle + Math.PI / 6));
  ctx.stroke();
}

function fillPolygon(ctx: CanvasRenderingContext2D, pts: readonly ScreenPoint[], fillStyle: string) {
  if (pts.length < 3) return;
  ctx.save();
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function strokePolyline(ctx: CanvasRenderingContext2D, pts: readonly ScreenPoint[], close = false) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  if (close) ctx.closePath();
  ctx.stroke();
}

function renderOneDrawing(
  ctx: CanvasRenderingContext2D,
  item: {
    readonly tool: DrawingToolId;
    readonly anchors: readonly DrawingAnchor[];
    readonly style: DrawingStyle;
    readonly label: string | null;
  },
  pts: readonly ScreenPoint[],
  bars: readonly ChartBar[],
  toPoint: (anchor: DrawingAnchor) => ScreenPoint | null,
  priceToY: (price: number) => number | null,
  timeToX: (time: number) => number | null,
  width: number,
  height: number,
  isSelected: boolean,
  isEraseHover: boolean,
) {
  if (pts.length === 0) return;

  const strokeColor = isEraseHover ? "#d93a40" : item.style.color;
  const fillColor = withAlpha(
    item.style.fill_color ?? item.style.color,
    item.style.fill_opacity ?? 0.14,
  );
  const p0 = pts[0];
  const p1 = pts[1];
  const p2 = pts[2];
  const a0 = item.anchors[0];
  const a1 = item.anchors[1];

  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineWidth = isEraseHover ? item.style.line_width + 1 : item.style.line_width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.setLineDash(dashFor(item.style.line_style));

  switch (item.tool) {
    case "horizontal_line": {
      ctx.beginPath();
      ctx.moveTo(0, p0.y);
      ctx.lineTo(width, p0.y);
      ctx.stroke();
      if (item.label) drawBadge(ctx, item.label, 12, p0.y - 14, strokeColor);
      break;
    }
    case "horizontal_ray": {
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(width, p0.y);
      ctx.stroke();
      break;
    }
    case "vertical_line": {
      ctx.beginPath();
      ctx.moveTo(p0.x, 0);
      ctx.lineTo(p0.x, height);
      ctx.stroke();
      break;
    }
    case "crossline": {
      ctx.beginPath();
      ctx.moveTo(0, p0.y);
      ctx.lineTo(width, p0.y);
      ctx.moveTo(p0.x, 0);
      ctx.lineTo(p0.x, height);
      ctx.stroke();
      break;
    }
    case "trendline":
    case "info_line":
    case "trend_angle": {
      if (!p1) break;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      if (item.tool === "info_line" && a0 && a1) {
        const dp = Number(a1.price) - Number(a0.price);
        const pct = Number(a0.price) !== 0 ? (dp / Number(a0.price)) * 100 : 0;
        drawBadge(
          ctx,
          `${dp >= 0 ? "+" : ""}${dp.toFixed(2)} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%)`,
          (p0.x + p1.x) / 2 + 8,
          (p0.y + p1.y) / 2,
          strokeColor,
        );
      }
      if (item.tool === "trend_angle") {
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p0.x + 60, p0.y);
        ctx.stroke();
        const deg = (-Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
        drawBadge(ctx, `${deg.toFixed(1)}°`, p0.x + 48, p0.y - 14, strokeColor);
        ctx.restore();
      }
      break;
    }
    case "ray":
    case "extended_line": {
      if (!p1) break;
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const len = Math.hypot(dx, dy);
      if (len > 0) {
        const scale = (width + height) / len;
        ctx.beginPath();
        if (item.tool === "extended_line") {
          ctx.moveTo(p0.x - dx * scale, p0.y - dy * scale);
        } else {
          ctx.moveTo(p0.x, p0.y);
        }
        ctx.lineTo(p0.x + dx * scale, p0.y + dy * scale);
        ctx.stroke();
      }
      break;
    }
    case "parallel_channel":
    case "flat_top_bottom":
    case "disjoint_channel": {
      if (!p1) break;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      if (p2) {
        const dy = p2.y - (p0.y + p1.y) / 2;
        const offsetY = item.tool === "disjoint_channel" ? p2.y - p1.y : dy;
        const q0 = { x: p0.x, y: item.tool === "flat_top_bottom" ? p2.y : p0.y + offsetY };
        const q1 = { x: p1.x, y: item.tool === "flat_top_bottom" ? p2.y : p1.y + offsetY };
        fillPolygon(ctx, [p0, p1, q1, q0], fillColor);
        ctx.beginPath();
        ctx.moveTo(q0.x, q0.y);
        ctx.lineTo(q1.x, q1.y);
        ctx.stroke();
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo((p0.x + q0.x) / 2, (p0.y + q0.y) / 2);
        ctx.lineTo((p1.x + q1.x) / 2, (p1.y + q1.y) / 2);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case "regression_trend": {
      if (!a0 || !a1) break;
      const reg = computeLinearRegression(bars, a0.time, a1.time);
      if (!reg) {
        if (p1) strokePolyline(ctx, [p0, p1]);
        break;
      }
      const xStart = timeToX(reg.startTime);
      const xEnd = timeToX(reg.endTime);
      const yMidStart = priceToY(reg.startMid);
      const yMidEnd = priceToY(reg.endMid);
      const yUpStart = priceToY(reg.startMid + reg.stdDev * 2);
      const yUpEnd = priceToY(reg.endMid + reg.stdDev * 2);
      const yDnStart = priceToY(reg.startMid - reg.stdDev * 2);
      const yDnEnd = priceToY(reg.endMid - reg.stdDev * 2);
      if (
        xStart !== null &&
        xEnd !== null &&
        yMidStart !== null &&
        yMidEnd !== null &&
        yUpStart !== null &&
        yUpEnd !== null &&
        yDnStart !== null &&
        yDnEnd !== null
      ) {
        fillPolygon(
          ctx,
          [
            { x: xStart, y: yUpStart },
            { x: xEnd, y: yUpEnd },
            { x: xEnd, y: yDnEnd },
            { x: xStart, y: yDnStart },
          ],
          fillColor,
        );
        strokePolyline(ctx, [
          { x: xStart, y: yUpStart },
          { x: xEnd, y: yUpEnd },
        ]);
        strokePolyline(ctx, [
          { x: xStart, y: yDnStart },
          { x: xEnd, y: yDnEnd },
        ]);
        ctx.save();
        ctx.setLineDash([4, 3]);
        strokePolyline(ctx, [
          { x: xStart, y: yMidStart },
          { x: xEnd, y: yMidEnd },
        ]);
        ctx.restore();
      }
      break;
    }
    case "pitchfork":
    case "schiff_pitchfork":
    case "modified_schiff_pitchfork":
    case "inside_pitchfork": {
      if (!p1) break;
      if (!p2) {
        strokePolyline(ctx, [p0, p1]);
        break;
      }
      const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      const origin =
        item.tool === "schiff_pitchfork"
          ? { x: p0.x, y: (p0.y + p1.y) / 2 }
          : item.tool === "modified_schiff_pitchfork"
            ? { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 }
            : item.tool === "inside_pitchfork"
              ? { x: (p0.x + mid.x) / 2, y: (p0.y + mid.y) / 2 }
              : p0;
      const dx = mid.x - origin.x;
      const dy = mid.y - origin.y;
      const len = Math.hypot(dx, dy) || 1;
      const scale = (width + height) / len;
      strokePolyline(ctx, [p1, p2]);
      strokePolyline(ctx, [origin, { x: origin.x + dx * scale, y: origin.y + dy * scale }]);
      strokePolyline(ctx, [p1, { x: p1.x + dx * scale, y: p1.y + dy * scale }]);
      strokePolyline(ctx, [p2, { x: p2.x + dx * scale, y: p2.y + dy * scale }]);
      break;
    }
    case "fib_retracement":
    case "trend_based_fib_extension":
    case "fib_channel": {
      if (!p1 || !a0 || !a1) break;
      const leftX = Math.min(p0.x, p1.x);
      const rightX = Math.max(p0.x, p1.x, leftX + 120);
      const price0 = Number(a0.price);
      const price1 = Number(a1.price);
      const diff = price1 - price0;
      ctx.save();
      ctx.font = "10px JetBrains Mono, monospace";
      for (let i = 0; i < FIB_LEVELS.length; i += 1) {
        const lvl = FIB_LEVELS[i];
        const lvlPrice = price1 - diff * lvl;
        const y = priceToY(lvlPrice);
        if (y === null) continue;
        if (i < FIB_LEVELS.length - 1) {
          const nextY = priceToY(price1 - diff * FIB_LEVELS[i + 1]);
          if (nextY !== null) {
            ctx.fillStyle = fillColor;
            ctx.fillRect(leftX, Math.min(y, nextY), rightX - leftX, Math.abs(nextY - y));
          }
        }
        ctx.beginPath();
        ctx.moveTo(leftX, y);
        ctx.lineTo(rightX, y);
        ctx.stroke();
        ctx.fillStyle = strokeColor;
        ctx.fillText(`${lvl} (${lvlPrice.toFixed(2)})`, leftX + 4, y - 4);
      }
      ctx.setLineDash([3, 3]);
      strokePolyline(ctx, pts);
      ctx.restore();
      break;
    }
    case "fib_time_zone":
    case "trend_based_fib_time":
    case "cyclic_lines":
    case "time_cycles": {
      if (!p1) break;
      const span = Math.max(Math.abs(p1.x - p0.x), 8);
      const multipliers =
        item.tool === "cyclic_lines" || item.tool === "time_cycles"
          ? [0, 1, 2, 3, 4, 5, 6]
          : [0, 1, 2, 3, 5, 8, 13];
      for (const m of multipliers) {
        const x = p0.x + m * span;
        if (x > width) break;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      if (item.tool === "time_cycles") {
        ctx.beginPath();
        ctx.arc(p0.x + span / 2, p0.y, span / 2, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case "fib_speed_resistance_fan":
    case "gann_fan":
    case "pitchfan":
    case "fib_wedge": {
      if (!p1) break;
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      for (const ratio of [0.25, 0.382, 0.5, 0.618, 1]) {
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p0.x + dx * 2, p0.y + dy * ratio * 2);
        ctx.stroke();
      }
      break;
    }
    case "fib_circles":
    case "fib_spiral":
    case "fib_speed_resistance_arcs": {
      if (!p1) break;
      const baseR = Math.max(Math.hypot(p1.x - p0.x, p1.y - p0.y), 4);
      for (const ratio of [0.382, 0.5, 0.618, 1]) {
        ctx.beginPath();
        if (item.tool === "fib_speed_resistance_arcs") {
          ctx.arc(p0.x, p0.y, baseR * ratio, 0, Math.PI);
        } else {
          ctx.arc(p0.x, p0.y, baseR * ratio, 0, Math.PI * 2);
        }
        ctx.stroke();
      }
      break;
    }
    case "gann_box":
    case "gann_square":
    case "gann_square_fixed": {
      if (!p1) break;
      const x = Math.min(p0.x, p1.x);
      const y = Math.min(p0.y, p1.y);
      const w = Math.abs(p1.x - p0.x);
      const h = Math.abs(p1.y - p0.y);
      ctx.fillStyle = fillColor;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y + h);
      ctx.moveTo(x, y + h);
      ctx.lineTo(x + w, y);
      ctx.moveTo(x + w / 2, y);
      ctx.lineTo(x + w / 2, y + h);
      ctx.moveTo(x, y + h / 2);
      ctx.lineTo(x + w, y + h / 2);
      ctx.stroke();
      break;
    }
    case "long_position":
    case "short_position":
    case "position_forecast": {
      if (!p1 || !a0 || !a1) break;
      const isShort = item.tool === "short_position";
      const metrics = computePositionMetrics(isShort, Number(a0.price), Number(a1.price));
      const yEntry = priceToY(metrics.entry);
      const yTarget = priceToY(metrics.target);
      const yStop = priceToY(metrics.stop);
      if (yEntry === null || yTarget === null || yStop === null) break;
      const leftX = Math.min(p0.x, p1.x);
      const boxW = Math.max(Math.abs(p1.x - p0.x), 80);

      ctx.fillStyle = "rgba(15, 157, 132, 0.22)";
      ctx.fillRect(leftX, Math.min(yEntry, yTarget), boxW, Math.abs(yTarget - yEntry));
      ctx.fillStyle = "rgba(217, 58, 64, 0.22)";
      ctx.fillRect(leftX, Math.min(yEntry, yStop), boxW, Math.abs(yStop - yEntry));

      ctx.strokeStyle = isShort ? "#d93a40" : "#0f9d84";
      ctx.beginPath();
      ctx.moveTo(leftX, yEntry);
      ctx.lineTo(leftX + boxW, yEntry);
      ctx.stroke();

      drawBadge(
        ctx,
        `${isShort ? "Short" : "Long"} R:R ${metrics.rrRatio.toFixed(2)} (${metrics.rewardPct.toFixed(1)}%)`,
        leftX + 6,
        yEntry - 14,
        isShort ? "#d93a40" : "#0f9d84",
      );
      break;
    }
    case "anchored_vwap": {
      if (!a0) break;
      const vwap = computeAnchoredVwap(bars, a0.time);
      const linePts: ScreenPoint[] = [];
      for (const v of vwap) {
        const vx = timeToX(v.time);
        const vy = priceToY(v.value);
        if (vx !== null && vy !== null) linePts.push({ x: vx, y: vy });
      }
      if (linePts.length >= 2) {
        strokePolyline(ctx, linePts);
      } else {
        ctx.beginPath();
        ctx.arc(p0.x, p0.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      drawBadge(ctx, "AVWAP", p0.x + 8, p0.y - 12, strokeColor);
      break;
    }
    case "fixed_range_volume_profile":
    case "anchored_volume_profile": {
      if (!a0) break;
      const endTime = a1 ? a1.time : (bars[bars.length - 1]?.time ?? a0.time);
      const leftX = Math.min(p0.x, p1 ? p1.x : width - 60);
      const rightX = Math.max(p0.x, p1 ? p1.x : width - 60);
      const boxW = Math.max(rightX - leftX, 90);
      const buckets = computeVolumeProfile(bars, a0.time, endTime, 16);
      for (const b of buckets) {
        const y1 = priceToY(b.priceHigh);
        const y2 = priceToY(b.priceLow);
        if (y1 === null || y2 === null) continue;
        const barH = Math.max(Math.abs(y2 - y1) - 1, 1);
        ctx.fillStyle = fillColor;
        ctx.fillRect(leftX, Math.min(y1, y2), boxW * 0.65 * b.ratio, barH);
      }
      ctx.beginPath();
      ctx.moveTo(leftX, 20);
      ctx.lineTo(leftX, height - 20);
      ctx.stroke();
      break;
    }
    case "price_range":
    case "date_range":
    case "date_and_price_range": {
      if (!p1 || !a0 || !a1) break;
      const x = Math.min(p0.x, p1.x);
      const y = Math.min(p0.y, p1.y);
      const w = Math.abs(p1.x - p0.x);
      const h = Math.abs(p1.y - p0.y);
      ctx.fillStyle = fillColor;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      const dp = Number(a1.price) - Number(a0.price);
      const pct = Number(a0.price) !== 0 ? (dp / Number(a0.price)) * 100 : 0;
      const mins = Math.round(Math.abs(a1.time - a0.time) / 60);
      const summary =
        item.tool === "date_range"
          ? `${mins}m`
          : item.tool === "price_range"
            ? `${dp >= 0 ? "+" : ""}${dp.toFixed(2)} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%)`
            : `${dp >= 0 ? "+" : ""}${dp.toFixed(2)} · ${mins}m`;
      drawBadge(ctx, summary, x + 6, y + h / 2, strokeColor);
      break;
    }
    case "rectangle": {
      if (!p1) break;
      const x = Math.min(p0.x, p1.x);
      const y = Math.min(p0.y, p1.y);
      const w = Math.abs(p1.x - p0.x);
      const h = Math.abs(p1.y - p0.y);
      ctx.fillStyle = fillColor;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      break;
    }
    case "rotated_rectangle": {
      if (!p1) break;
      if (!p2) {
        strokePolyline(ctx, [p0, p1]);
        break;
      }
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const poly = [p0, p1, p2, { x: p0.x + dx, y: p0.y + dy }];
      fillPolygon(ctx, poly, fillColor);
      strokePolyline(ctx, poly, true);
      break;
    }
    case "circle":
    case "ellipse":
    case "arc": {
      if (!p1) break;
      const rx = Math.abs(p1.x - p0.x);
      const ry = item.tool === "circle" ? Math.hypot(p1.x - p0.x, p1.y - p0.y) : Math.abs(p1.y - p0.y);
      const r = item.tool === "circle" ? ry : Math.max(rx, 4);
      ctx.beginPath();
      if (item.tool === "circle") {
        ctx.arc(p0.x, p0.y, r, 0, Math.PI * 2);
      } else if (item.tool === "arc") {
        ctx.ellipse(p0.x, p0.y, Math.max(rx, 6), Math.max(ry, 6), 0, 0, Math.PI);
      } else {
        ctx.ellipse(p0.x, p0.y, Math.max(rx, 6), Math.max(ry, 6), 0, 0, Math.PI * 2);
      }
      if (item.tool !== "arc") {
        ctx.fillStyle = fillColor;
        ctx.fill();
      }
      ctx.stroke();
      break;
    }
    case "triangle":
    case "triangle_pattern": {
      if (pts.length >= 3) {
        fillPolygon(ctx, pts, fillColor);
        strokePolyline(ctx, pts, true);
      } else {
        strokePolyline(ctx, pts);
      }
      break;
    }
    case "arrow":
    case "arrow_marker": {
      if (!p1) break;
      strokePolyline(ctx, [p0, p1]);
      drawArrowHead(ctx, p0, p1, item.tool === "arrow_marker" ? 12 : 9);
      break;
    }
    case "arrow_mark_up":
    case "arrow_mark_down": {
      const dir = item.tool === "arrow_mark_up" ? -1 : 1;
      const tail = { x: p0.x, y: p0.y - dir * 18 };
      strokePolyline(ctx, [tail, p0]);
      drawArrowHead(ctx, tail, p0, 8);
      break;
    }
    case "curve":
    case "double_curve":
    case "sine_line": {
      if (!p1) break;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      if (p2) {
        ctx.quadraticCurveTo(p1.x, p1.y, p2.x, p2.y);
      } else {
        const cx = (p0.x + p1.x) / 2;
        ctx.bezierCurveTo(cx, p0.y - 40, cx, p1.y + 40, p1.x, p1.y);
      }
      ctx.stroke();
      break;
    }
    case "highlighter": {
      ctx.save();
      ctx.globalAlpha = item.style.fill_opacity ?? 0.3;
      strokePolyline(ctx, pts);
      ctx.restore();
      break;
    }
    case "text":
    case "note":
    case "price_note":
    case "pin":
    case "table":
    case "callout":
    case "comment":
    case "price_label":
    case "signpost":
    case "flag_mark":
    case "image":
    case "post":
    case "idea": {
      const def = getToolDefinition(item.tool);
      const text = item.label || def.label;
      if (p1) {
        strokePolyline(ctx, [p0, p1]);
      }
      const badgePt = p1 ?? p0;
      drawBadge(ctx, text, badgePt.x + 6, badgePt.y, strokeColor);
      break;
    }
    default: {
      // Polylines, Brushes, XABCD, Cypher, Elliott Waves, Bars pattern, Ghost feed, Sector
      strokePolyline(ctx, pts);
      const waveLabels =
        item.tool === "xabcd_pattern" || item.tool === "cypher_pattern"
          ? ["X", "A", "B", "C", "D"]
          : item.tool === "abcd_pattern"
            ? ["A", "B", "C", "D"]
            : item.tool === "elliott_impulse_wave"
              ? ["0", "1", "2", "3", "4", "5"]
              : item.tool === "elliott_correction_wave"
                ? ["0", "A", "B", "C"]
                : item.tool === "elliott_triangle_wave"
                  ? ["0", "A", "B", "C", "D", "E"]
                  : null;
      if (waveLabels) {
        ctx.save();
        ctx.font = "11px Inter, system-ui, sans-serif";
        ctx.fillStyle = strokeColor;
        pts.forEach((pt, idx) => {
          const lbl = waveLabels[idx];
          if (lbl) ctx.fillText(lbl, pt.x + 4, pt.y - 6);
        });
        ctx.restore();
      }
      break;
    }
  }

  if (isSelected) {
    ctx.setLineDash([]);
    for (const pt of pts) {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();

  void toPoint;
}

class DrawingPaneRenderer implements IPrimitivePaneRenderer {
  constructor(
    private readonly state: PrimitiveRenderState,
    private readonly chart: IChartApi | null,
    private readonly series: ISeriesApi<SeriesType> | null,
  ) {}

  draw(target: Parameters<IPrimitivePaneRenderer["draw"]>[0]): void {
    const chart = this.chart;
    const series = this.series;
    if (!chart || !series) return;

    const timeScale = chart.timeScale();
    const adapter: TimeCoordAdapter = {
      timeToX: (time) => timeScale.timeToCoordinate(time as UTCTimestamp),
      xToTime: (x) => {
        const t = timeScale.coordinateToTime(x);
        return typeof t === "number" ? t : null;
      },
      logicalToX: (logical) => timeScale.logicalToCoordinate(logical as never),
      xToLogical: (x) => timeScale.coordinateToLogical(x),
    };

    const timeToX = (time: number) => projectTimeToX(time, this.state.bars, adapter);
    const priceToY = (price: number) => series.priceToCoordinate(price);
    const toPoint = (anchor: DrawingAnchor): ScreenPoint | null => {
      const x = timeToX(anchor.time);
      const y = priceToY(Number(anchor.price));
      if (x === null || y === null) return null;
      return { x, y };
    };

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      for (const drawing of this.state.drawings) {
        if (!drawing.visible) continue;
        const pts = drawing.anchors
          .map(toPoint)
          .filter((pt): pt is ScreenPoint => pt !== null);
        renderOneDrawing(
          context,
          drawing,
          pts,
          this.state.bars,
          toPoint,
          priceToY,
          timeToX,
          mediaSize.width,
          mediaSize.height,
          drawing.id === this.state.selectedId,
          this.state.eraserActive && drawing.id === this.state.hoveredId,
        );
      }

      if (this.state.draft && this.state.draft.anchors.length > 0) {
        const pts = this.state.draft.anchors
          .map(toPoint)
          .filter((pt): pt is ScreenPoint => pt !== null);
        renderOneDrawing(
          context,
          this.state.draft,
          pts,
          this.state.bars,
          toPoint,
          priceToY,
          timeToX,
          mediaSize.width,
          mediaSize.height,
          true,
          false,
        );
      }

      if (this.state.spotlightTrail.length > 0) {
        context.save();
        for (let i = 0; i < this.state.spotlightTrail.length; i += 1) {
          const pt = this.state.spotlightTrail[i];
          const alpha = ((i + 1) / this.state.spotlightTrail.length) * 0.65;
          context.fillStyle = `rgba(217, 58, 64, ${alpha.toFixed(2)})`;
          context.beginPath();
          context.arc(pt.x, pt.y, i === this.state.spotlightTrail.length - 1 ? 6 : 3, 0, Math.PI * 2);
          context.fill();
        }
        context.restore();
      }

      if (this.state.magicSnap) {
        context.save();
        context.strokeStyle = "#2962ff";
        context.lineWidth = 1.5;
        context.beginPath();
        context.arc(this.state.magicSnap.x, this.state.magicSnap.y, 6, 0, Math.PI * 2);
        context.stroke();
        drawBadge(
          context,
          this.state.magicSnap.label,
          this.state.magicSnap.x + 10,
          this.state.magicSnap.y - 10,
          "#2962ff",
        );
        context.restore();
      }
    });
  }
}

class DrawingPaneView implements IPrimitivePaneView {
  constructor(private readonly primitive: DrawingPrimitive) {}

  zOrder(): "top" {
    return "top";
  }

  renderer(): IPrimitivePaneRenderer {
    return new DrawingPaneRenderer(
      this.primitive.state,
      this.primitive.chart,
      this.primitive.series,
    );
  }
}

/** `lightweight-charts` v5 series primitive rendering persisted drawings and live drafts. */
export class DrawingPrimitive implements ISeriesPrimitive<Time> {
  chart: IChartApi | null = null;
  series: ISeriesApi<SeriesType> | null = null;
  state: PrimitiveRenderState = DEFAULT_RENDER_STATE;

  private requestUpdate?: () => void;
  private readonly view = new DrawingPaneView(this);

  attached(param: SeriesAttachedParameter<Time, SeriesType>): void {
    this.chart = param.chart;
    this.series = param.series;
    this.requestUpdate = param.requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdate = undefined;
  }

  setState(next: PrimitiveRenderState): void {
    this.state = next;
    this.requestUpdate?.();
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view];
  }
}
