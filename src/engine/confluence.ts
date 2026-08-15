import { fromFixed, pctChange, toFixed, withinPct } from "./fixed-point.ts";
import { candleCloses, candleVolumes, ema, lastDefined, rsi, sma } from "./indicators.ts";
import type { Candle, ConfluenceBreakdown, Pivot, ScannerConfig } from "./types.ts";
import { DEFAULT_SCANNER } from "./types.ts";
import { confirmedOf } from "./zigzag.ts";

const W_STRUCTURE = 0.35;
const W_RSI = 0.25;
const W_VOLUME = 0.2;
const W_EMA = 0.2;

export function scoreStructure(confirmed: readonly Pivot[]): number {
  const lows = confirmedOf(confirmed, "low");
  if (lows.length < 2) return 0;
  const prior = lows[lows.length - 2]!;
  const current = lows[lows.length - 1]!;
  if (current.price > prior.price) return 100;
  const gap = Math.abs(pctChange(prior.price, current.price));
  if (gap <= DEFAULT_SCANNER.doubleBottomPct) return 85;
  return 0;
}

export function scoreRsi(
  candles: Candle[],
  confirmed: readonly Pivot[],
  period = 14,
): number {
  const series = rsi(candleCloses(candles), period);
  const lows = confirmedOf(confirmed, "low");
  if (lows.length >= 2) {
    const p1 = lows[lows.length - 2]!;
    const p2 = lows[lows.length - 1]!;
    const r1 = series[p1.index];
    const r2 = series[p2.index];
    if (r1 !== undefined && r2 !== undefined && Number.isFinite(r1) && Number.isFinite(r2)) {
      if (p2.price < p1.price && r2 > r1) return 100;
    }
  }

  const last = lastDefined(series);
  const prev = series.length >= 2 ? series[series.length - 2] : undefined;
  if (last !== undefined && last < 30 && prev !== undefined && last > prev) return 60;
  if (last !== undefined && last < 30) return 40;
  return 0;
}

export function scoreVolume(candles: Candle[], pivot: Pivot | undefined, period = 20): number {
  if (!pivot) return 0;
  const volumes = candleVolumes(candles);
  const averages = sma(volumes, period);
  const avg = averages[pivot.index];
  const rev = volumes[pivot.index];
  if (avg === undefined || rev === undefined || !Number.isFinite(avg) || avg <= 0) return 0;
  const ratio = rev / avg;
  if (ratio >= 2) return 100;
  if (ratio >= 1.2) return ratio * 50;
  return 0;
}

export function scoreEma(
  candles: Candle[],
  pivot: Pivot | undefined,
  fast = 50,
  slow = 200,
  touchPct = 0.003,
): number {
  if (!pivot) return 0;
  const closes = candleCloses(candles);
  const ema50 = ema(closes, fast);
  const ema200 = ema(closes, slow);
  const price = fromFixed(pivot.price);
  const a = ema50[pivot.index];
  const b = ema200[pivot.index];
  if (a !== undefined && Number.isFinite(a) && withinPct(pivot.price, toFixed(a), touchPct)) {
    return 100;
  }
  if (b !== undefined && Number.isFinite(b) && withinPct(pivot.price, toFixed(b), touchPct)) {
    return 100;
  }
  // Soft score if the latest close is hugging the EMA even if the pivot bar isn't.
  const last50 = lastDefined(ema50);
  const last200 = lastDefined(ema200);
  const lastClose = closes[closes.length - 1];
  if (lastClose !== undefined) {
    if (last50 !== undefined && Math.abs(lastClose - last50) / last50 <= touchPct) return 80;
    if (last200 !== undefined && Math.abs(lastClose - last200) / last200 <= touchPct) return 80;
  }
  void price;
  return 0;
}

export function scoreConfluence(
  candles: Candle[],
  confirmed: readonly Pivot[],
  config: ScannerConfig = DEFAULT_SCANNER,
): ConfluenceBreakdown {
  const lastLow = confirmedOf(confirmed, "low").at(-1);
  const structure = scoreStructure(confirmed);
  const rsiScore = scoreRsi(candles, confirmed, config.rsiPeriod);
  const volume = scoreVolume(candles, lastLow, config.volumeSmaPeriod);
  const emaScore = scoreEma(candles, lastLow, config.emaFast, config.emaSlow, config.emaTouchPct);
  const total = Math.round(
    structure * W_STRUCTURE + rsiScore * W_RSI + volume * W_VOLUME + emaScore * W_EMA,
  );
  return {
    structure,
    rsi: rsiScore,
    volume,
    ema: emaScore,
    total: Math.max(0, Math.min(100, total)),
  };
}
