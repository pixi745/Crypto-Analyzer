import { describe, expect, it } from "vitest";
import { computeExecution, isBreakout } from "../src/engine/execution.ts";
import { mulScalar, toFixed } from "../src/engine/fixed-point.ts";
import { atrFixed } from "../src/engine/indicators.ts";
import { synthesizeCandles } from "../src/engine/synthetic.ts";
import { DEFAULT_SCANNER, type Pivot } from "../src/engine/types.ts";

describe("execution vectors", () => {
  it("places SL at L_conf - 1.5 ATR and TP2 at the 1.618 extension", () => {
    const candles = synthesizeCandles(
      { start: 0, timeframe: "1h", seedPrice: 100, pattern: "bullish_hl" },
      220,
    ).filter((c) => c.closed);
    const lastLow: Pivot = {
      index: 80,
      time: candles[80]!.openTime,
      price: candles[80]!.low,
      kind: "low",
      confirmed: true,
    };
    const priorHigh: Pivot = {
      index: 40,
      time: candles[40]!.openTime,
      price: candles[40]!.high,
      kind: "high",
      confirmed: true,
    };
    const plan = computeExecution(candles, [priorHigh, lastLow], DEFAULT_SCANNER);
    expect(plan).not.toBeNull();
    const atr = atrFixed(candles, 14);
    expect(plan!.stopLoss).toBe(lastLow.price - mulScalar(atr, 1.5));
    expect(plan!.takeProfit1).toBe(priorHigh.price);
    const range =
      priorHigh.price > lastLow.price ? priorHigh.price - lastLow.price : plan!.entry - lastLow.price;
    expect(plan!.takeProfit2).toBe(lastLow.price + mulScalar(range, 1.618));
  });

  it("triggers a buy only after the entry threshold is breached", () => {
    const plan = {
      entry: toFixed("100"),
      stopLoss: toFixed("90"),
      takeProfit1: toFixed("110"),
      takeProfit2: toFixed("120"),
      atr: toFixed("2"),
      riskReward1: 1,
      riskReward2: 2,
    };
    expect(isBreakout(toFixed("100"), plan)).toBe(false);
    expect(isBreakout(toFixed("100.01"), plan)).toBe(true);
  });
});
