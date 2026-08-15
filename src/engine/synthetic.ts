import { toFixed } from "./fixed-point.ts";
import type { Candle, Timeframe } from "./types.ts";
import { TIMEFRAME_MS } from "./types.ts";

export interface SyntheticSpec {
  start: number;
  timeframe: Timeframe;
  seedPrice: number;
  pattern: "bullish_hl" | "lower_low" | "double_bottom" | "choppy";
}

/**
 * Deterministic OHLCV factory used by tests and the offline demo so the
 * ZigZag lock, confluence weights, and execution vectors can be verified
 * without an exchange connection.
 */
export function synthesizeCandles(spec: SyntheticSpec, count = 220): Candle[] {
  const size = TIMEFRAME_MS[spec.timeframe];
  const candles: Candle[] = [];
  let price = spec.seedPrice;

  for (let i = 0; i < count; i += 1) {
    const phase = wave(spec.pattern, i, count);
    const drift = phase.drift;
    const noise = Math.sin(i * 1.7) * phase.noise;
    const open = price;
    const close = Math.max(0.01, open * (1 + drift + noise));
    const high = Math.max(open, close) * (1 + phase.wick);
    const low = Math.min(open, close) * (1 - phase.wick);
    const volume = phase.volume * (1 + 0.15 * Math.sin(i / 3));
    candles.push({
      openTime: spec.start + i * size,
      closeTime: spec.start + (i + 1) * size - 1,
      open: toFixed(open),
      high: toFixed(high),
      low: toFixed(low),
      close: toFixed(close),
      volume: toFixed(volume),
      closed: i < count - 1,
    });
    price = close;
  }
  return candles;
}

function wave(pattern: SyntheticSpec["pattern"], i: number, count: number) {
  const t = i / count;
  if (pattern === "bullish_hl") {
    const swing = Math.sin(t * Math.PI * 4) * 0.035;
    const trend = 0.0022;
    const volume = t > 0.72 && t < 0.8 ? 3.4 : 1.1;
    return { drift: trend + swing * 0.15, noise: 0.002, wick: 0.004, volume };
  }
  if (pattern === "lower_low") {
    return {
      drift: -0.0025 + Math.sin(t * Math.PI * 5) * 0.008,
      noise: 0.003,
      wick: 0.005,
      volume: 1,
    };
  }
  if (pattern === "double_bottom") {
    const valley = Math.abs(t - 0.35) < 0.04 || Math.abs(t - 0.7) < 0.04 ? -0.012 : 0.0015;
    return { drift: valley, noise: 0.0015, wick: 0.003, volume: Math.abs(t - 0.7) < 0.04 ? 2.6 : 1 };
  }
  return { drift: Math.sin(t * 40) * 0.004, noise: 0.004, wick: 0.006, volume: 1 };
}

export const DEMO_UNIVERSE = [
  { symbol: "BTCUSDT", seed: 64250, pattern: "bullish_hl" as const },
  { symbol: "ETHUSDT", seed: 3450, pattern: "double_bottom" as const },
  { symbol: "SOLUSDT", seed: 148.2, pattern: "bullish_hl" as const },
  { symbol: "BNBUSDT", seed: 582, pattern: "lower_low" as const },
  { symbol: "XRPUSDT", seed: 0.62, pattern: "choppy" as const },
  { symbol: "ADAUSDT", seed: 0.45, pattern: "double_bottom" as const },
  { symbol: "DOGEUSDT", seed: 0.14, pattern: "bullish_hl" as const },
  { symbol: "AVAXUSDT", seed: 36.4, pattern: "lower_low" as const },
  { symbol: "LINKUSDT", seed: 14.8, pattern: "bullish_hl" as const },
  { symbol: "DOTUSDT", seed: 6.9, pattern: "choppy" as const },
];
