/** Scaled fixed-point scale: 8 decimal places (int64-safe in JS bigint). */
export const PRICE_SCALE = 100_000_000n;
export const PRICE_SCALE_NUMBER = 100_000_000;

export type Timeframe = "1m" | "5m" | "15m" | "1h" | "4h";

export const TIMEFRAME_MS: Record<Timeframe, number> = {
  "1m": 60_000,
  "5m": 300_000,
  "15m": 900_000,
  "1h": 3_600_000,
  "4h": 14_400_000,
};

export const TIMEFRAME_BINANCE: Record<Timeframe, string> = {
  "1m": "1m",
  "5m": "5m",
  "15m": "15m",
  "1h": "1h",
  "4h": "4h",
};

export const TIMEFRAME_BYBIT: Record<Timeframe, string> = {
  "1m": "1",
  "5m": "5",
  "15m": "15",
  "1h": "60",
  "4h": "240",
};

export type ExchangeId = "binance" | "bybit";

export interface Tick {
  exchange: ExchangeId;
  symbol: string;
  price: bigint;
  qty: bigint;
  timestamp: number;
  tradeId: number;
}

export interface Candle {
  openTime: number;
  closeTime: number;
  open: bigint;
  high: bigint;
  low: bigint;
  close: bigint;
  volume: bigint;
  closed: boolean;
}

export type PivotKind = "high" | "low";

export interface Pivot {
  readonly index: number;
  readonly time: number;
  readonly price: bigint;
  readonly kind: PivotKind;
  readonly confirmed: boolean;
}

export interface ZigZagConfig {
  /** Lookback window p used to flag local extremes. */
  lookback: number;
  /** Deviation threshold D as a fraction (0.03 = 3%). */
  deviation: number;
  /** Preceding bars used by the anti-repaint lock (spec: 3). */
  confirmBars: number;
}

export const DEFAULT_ZIGZAG: ZigZagConfig = {
  lookback: 5,
  deviation: 0.03,
  confirmBars: 3,
};

export interface ConfluenceBreakdown {
  structure: number;
  rsi: number;
  volume: number;
  ema: number;
  total: number;
}

export type SignalStatus =
  | "scanning"
  | "swing_low_forming"
  | "wait_for_breakout"
  | "bullish_breakout_confirmed";

export interface ExecutionPlan {
  entry: bigint;
  stopLoss: bigint;
  takeProfit1: bigint;
  takeProfit2: bigint;
  atr: bigint;
  riskReward1: number;
  riskReward2: number;
}

export interface ScannerSignal {
  exchange: ExchangeId;
  symbol: string;
  timeframe: Timeframe;
  score: number;
  breakdown: ConfluenceBreakdown;
  status: SignalStatus;
  lastPrice: bigint;
  candidate: Pivot | null;
  confirmed: Pivot[];
  execution: ExecutionPlan | null;
  updatedAt: number;
}

export interface ScannerConfig {
  zigzag: ZigZagConfig;
  scoreThreshold: number;
  rsiPeriod: number;
  volumeSmaPeriod: number;
  emaFast: number;
  emaSlow: number;
  atrPeriod: number;
  atrStopMultiple: number;
  fibExtension: number;
  emaTouchPct: number;
  doubleBottomPct: number;
}

export const DEFAULT_SCANNER: ScannerConfig = {
  zigzag: DEFAULT_ZIGZAG,
  scoreThreshold: 80,
  rsiPeriod: 14,
  volumeSmaPeriod: 20,
  emaFast: 50,
  emaSlow: 200,
  atrPeriod: 14,
  atrStopMultiple: 1.5,
  fibExtension: 1.618,
  emaTouchPct: 0.003,
  doubleBottomPct: 0.005,
};
