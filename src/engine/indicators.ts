import { fromFixed, toFixed } from "./fixed-point.ts";
import type { Candle } from "./types.ts";

export function sma(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(Number.NaN);
  if (period <= 0 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i]!;
    if (i >= period) sum -= values[i - period]!;
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function ema(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(Number.NaN);
  if (period <= 0 || values.length < period) return out;
  const k = 2 / (period + 1);
  let seed = 0;
  for (let i = 0; i < period; i += 1) seed += values[i]!;
  let prev = seed / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i += 1) {
    prev = values[i]! * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function rsi(closes: number[], period = 14): number[] {
  const out = new Array<number>(closes.length).fill(Number.NaN);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i += 1) {
    const delta = closes[i]! - closes[i - 1]!;
    if (delta >= 0) gain += delta;
    else loss -= delta;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = period + 1; i < closes.length; i += 1) {
    const delta = closes[i]! - closes[i - 1]!;
    const up = delta > 0 ? delta : 0;
    const down = delta < 0 ? -delta : 0;
    avgGain = (avgGain * (period - 1) + up) / period;
    avgLoss = (avgLoss * (period - 1) + down) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export function trueRange(candles: Candle[], index: number): number {
  const current = candles[index]!;
  const high = fromFixed(current.high);
  const low = fromFixed(current.low);
  if (index === 0) return high - low;
  const prevClose = fromFixed(candles[index - 1]!.close);
  return Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose));
}

export function atr(candles: Candle[], period = 14): number[] {
  const ranges = candles.map((_, i) => trueRange(candles, i));
  const out = new Array<number>(candles.length).fill(Number.NaN);
  if (candles.length < period) return out;
  let seed = 0;
  for (let i = 0; i < period; i += 1) seed += ranges[i]!;
  let prev = seed / period;
  out[period - 1] = prev;
  for (let i = period; i < candles.length; i += 1) {
    prev = (prev * (period - 1) + ranges[i]!) / period;
    out[i] = prev;
  }
  return out;
}

export function candleCloses(candles: Candle[]): number[] {
  return candles.map((c) => fromFixed(c.close));
}

export function candleHighs(candles: Candle[]): number[] {
  return candles.map((c) => fromFixed(c.high));
}

export function candleLows(candles: Candle[]): number[] {
  return candles.map((c) => fromFixed(c.low));
}

export function candleVolumes(candles: Candle[]): number[] {
  return candles.map((c) => fromFixed(c.volume));
}

export function lastDefined(values: number[]): number | undefined {
  for (let i = values.length - 1; i >= 0; i -= 1) {
    if (Number.isFinite(values[i])) return values[i];
  }
  return undefined;
}

export function atrFixed(candles: Candle[], period = 14): bigint {
  const series = atr(candles, period);
  const value = lastDefined(series);
  return value === undefined ? 0n : toFixed(value);
}
