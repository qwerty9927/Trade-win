/** Mirrors backend `MarketRead`. Decimals arrive as strings to keep precision. */
export interface Market {
  readonly id: string;
  readonly base: string;
  readonly quote: string;
  readonly base_name: string;
  readonly quote_name: string;
  readonly description: string;
  readonly price_increment: string;
}

/** Mirrors backend `CandleRead`; `time` is the bucket start in Unix seconds. */
export interface Candle {
  readonly time: number;
  readonly open: string;
  readonly high: string;
  readonly low: string;
  readonly close: string;
  readonly volume: string;
}

/** Mirrors backend `MarketStatsRead` (rolling 24h). */
export interface MarketStats {
  readonly open: string;
  readonly high: string;
  readonly low: string;
  readonly last: string;
  readonly volume: string;
  readonly change: string;
  readonly change_percent: string;
}

export interface Watchlist {
  readonly id: string;
  readonly name: string;
  readonly symbols: readonly string[];
  readonly created_at: string;
  readonly updated_at: string;
}

export interface CreateWatchlistPayload {
  readonly name: string;
  readonly symbols?: readonly string[];
}

export interface UpdateWatchlistPayload {
  readonly name?: string;
  readonly symbols?: readonly string[];
}
