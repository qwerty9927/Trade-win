import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";

import { renderOneDrawing } from "@/features/drawings/render/renderDrawing";
import { createTimeCoordAdapter } from "@/features/drawings/render/timeCoordAdapter";
import type { ChartDrawing, DrawingAnchor } from "@/features/drawings/types/drawing";
import type { RenderableDrawing } from "@/features/drawings/types/render";
import { type ScreenPoint, projectTimeToX } from "@/features/drawings/utils/geometry";
import {
  DEFAULT_POSITION_ACCOUNT,
  type PositionAccount,
} from "@/features/drawings/utils/positionMath";
import type { ChartBar } from "@/lib/market/candles";

export type DraftDrawing = RenderableDrawing;

export interface PrimitiveRenderState {
  readonly bars: readonly ChartBar[];
  readonly drawings: readonly ChartDrawing[];
  readonly draft: DraftDrawing | null;
  readonly selectedId: string | null;
  readonly hoveredId: string | null;
  readonly eraserActive: boolean;
  readonly positionAccount: PositionAccount;
}

const DEFAULT_RENDER_STATE: PrimitiveRenderState = {
  bars: [],
  drawings: [],
  draft: null,
  selectedId: null,
  hoveredId: null,
  eraserActive: false,
  positionAccount: DEFAULT_POSITION_ACCOUNT,
};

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

    const adapter = createTimeCoordAdapter(chart.timeScale());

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
          priceToY,
          timeToX,
          mediaSize.width,
          mediaSize.height,
          drawing.id === this.state.selectedId,
          this.state.eraserActive && drawing.id === this.state.hoveredId,
          this.state.positionAccount,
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
          priceToY,
          timeToX,
          mediaSize.width,
          mediaSize.height,
          true,
          false,
          this.state.positionAccount,
        );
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
