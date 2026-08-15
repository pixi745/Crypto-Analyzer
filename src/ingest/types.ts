import type { Candle, ExchangeId, Tick, Timeframe } from "../engine/types.ts";

export interface MarketSymbol {
  exchange: ExchangeId;
  symbol: string;
  base: string;
  quote: string;
  quoteVolume: number;
}

export interface StreamHandlers {
  onTick?: (tick: Tick) => void;
  onKline?: (exchange: ExchangeId, symbol: string, timeframe: Timeframe, candle: Candle) => void;
  onStatus?: (status: ConnectionStatus) => void;
  onError?: (error: Error) => void;
}

export interface ConnectionStatus {
  exchange: ExchangeId;
  connected: boolean;
  streams: number;
  lastHeartbeat: number;
  reconnects: number;
}

export interface ReconnectOptions {
  initialMs: number;
  maxMs: number;
  factor: number;
}

export const DEFAULT_RECONNECT: ReconnectOptions = {
  initialMs: 500,
  maxMs: 15_000,
  factor: 1.8,
};
