import { describe, expect, it } from "vitest";
import { scoreConfluence, scoreStructure, scoreVolume } from "../src/engine/confluence.ts";
import { toFixed } from "../src/engine/fixed-point.ts";
import { synthesizeCandles } from "../src/engine/synthetic.ts";
import type { Candle, Pivot } from "../src/engine/types.ts";

function low(index: number, price: number): Pivot {
  return { index, time: index, price: toFixed(price), kind: "low", confirmed: true };
}

function bar(index: number, volume: number): Candle {
  return {
    openTime: index,
    closeTime: index + 1,
    open: toFixed(100),
    high: toFixed(101),
    low: toFixed(99),
    close: toFixed(100),
    volume: toFixed(volume),
    closed: true,
  };
}

describe("confluence scoring", () => {
  it("scores a higher-low 100 and a double-bottom 85", () => {
    expect(scoreStructure([low(1, 100), low(8, 104)])).toBe(100);
    expect(scoreStructure([low(1, 100), low(8, 99.6)])).toBe(85);
    expect(scoreStructure([low(1, 100), low(8, 90)])).toBe(0);
  });

  it("maps volume ratio onto the specified piecewise curve", () => {
    const candles = Array.from({ length: 24 }, (_, i) => bar(i, i === 23 ? 40 : 10));
    expect(scoreVolume(candles, low(23, 100), 20)).toBe(100);
    const mid = Array.from({ length: 24 }, (_, i) => bar(i, i === 23 ? 15 : 10));
    expect(scoreVolume(mid, low(23, 100), 20)).toBeCloseTo((15 / 10.25) * 50);
    const weak = Array.from({ length: 24 }, (_, i) => bar(i, 10));
    expect(scoreVolume(weak, low(23, 100), 20)).toBe(0);
  });

  it("keeps the weighted total inside 0-100", () => {
    const candles = synthesizeCandles(
      { start: 0, timeframe: "1h", seedPrice: 64_250, pattern: "bullish_hl" },
      240,
    ).filter((c) => c.closed);
    const breakdown = scoreConfluence(candles, [low(40, 60_000), low(180, 61_200)]);
    expect(breakdown.total).toBeGreaterThanOrEqual(0);
    expect(breakdown.total).toBeLessThanOrEqual(100);
    const weighted =
      breakdown.structure * 0.35 + breakdown.rsi * 0.25 + breakdown.volume * 0.2 + breakdown.ema * 0.2;
    expect(breakdown.total).toBe(Math.round(weighted));
  });
});
