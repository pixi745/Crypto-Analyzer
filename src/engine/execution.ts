import { mulScalar } from "./fixed-point.ts";
import { atrFixed } from "./indicators.ts";
import type { Candle, ExecutionPlan, Pivot, ScannerConfig } from "./types.ts";
import { DEFAULT_SCANNER } from "./types.ts";
import { confirmedOf, lastConfirmedOf, threeBarHigh } from "./zigzag.ts";

export function computeExecution(
  candles: Candle[],
  confirmed: readonly Pivot[],
  config: ScannerConfig = DEFAULT_SCANNER,
): ExecutionPlan | null {
  const lastLow = lastConfirmedOf(confirmed, "low");
  if (!lastLow) return null;

  const highs = confirmedOf(confirmed, "high");
  const priorHigh = highs.at(-1);
  const confirmIndex = Math.min(candles.length - 1, Math.max(lastLow.index + 1, config.zigzag.lookback));
  const entry = threeBarHigh(candles, Math.max(confirmIndex, config.zigzag.confirmBars))
    ?? lastLow.price;

  const atr = atrFixed(candles, config.atrPeriod);
  const stopLoss = lastLow.price - mulScalar(atr, config.atrStopMultiple);
  const structureHigh = priorHigh?.price ?? entry;
  const takeProfit1 = structureHigh;
  const range = structureHigh > lastLow.price ? structureHigh - lastLow.price : entry - lastLow.price;
  const takeProfit2 = lastLow.price + mulScalar(range, config.fibExtension);

  const risk = entry - stopLoss;
  const riskNum = Number(risk);
  const rr1 = riskNum > 0 ? Number(takeProfit1 - entry) / riskNum : 0;
  const rr2 = riskNum > 0 ? Number(takeProfit2 - entry) / riskNum : 0;

  return {
    entry,
    stopLoss,
    takeProfit1,
    takeProfit2,
    atr,
    riskReward1: rr1,
    riskReward2: rr2,
  };
}

export function isBreakout(price: bigint, plan: ExecutionPlan | null): boolean {
  return plan !== null && price > plan.entry;
}
