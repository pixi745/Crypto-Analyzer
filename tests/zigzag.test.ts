import { describe, expect, it } from "vitest";
import { toFixed } from "../src/engine/fixed-point.ts";
import { synthesizeCandles } from "../src/engine/synthetic.ts";
import type { Candle } from "../src/engine/types.ts";
import { DEFAULT_ZIGZAG } from "../src/engine/types.ts";
import { ZigZagEngine, confirmedOf } from "../src/engine/zigzag.ts";

function candle(index: number, open: number, high: number, low: number, close: number): Candle {
  return {
    openTime: index * 60_000,
    closeTime: index * 60_000 + 59_999,
    open: toFixed(open),
    high: toFixed(high),
    low: toFixed(low),
    close: toFixed(close),
    volume: toFixed("10"),
    closed: true,
  };
}

/** Builds a clean V-bottom that satisfies D=3% and a 3-bar high break. */
function vBottom(): Candle[] {
  const bars: Candle[] = [];
  for (let i = 0; i < 6; i += 1) {
    const open = 110 - i;
    bars.push(candle(i, open, open + 0.2, open - 0.3, open - 0.8));
  }
  bars.push(candle(6, 104, 104.1, 96, 96.5));
  let price = 96.5;
  for (let i = 7; i < 16; i += 1) {
    const close = price + 1.2;
    bars.push(candle(i, price, close + 0.2, price - 0.1, close));
    price = close;
  }
  return bars;
}

describe("non-repainting ZigZag", () => {
  it("locks a candidate low only after D% advance and 3-bar high break", () => {
    const engine = new ZigZagEngine({ ...DEFAULT_ZIGZAG, lookback: 3, deviation: 0.03 });
    const bars = vBottom();
    engine.replay(bars);
    const lows = confirmedOf(engine.snapshot.confirmed, "low");
    expect(lows.length).toBeGreaterThanOrEqual(1);
    expect(lows[0]!.confirmed).toBe(true);
    expect(lows[0]!.price).toBe(toFixed(96));
  });

  it("never mutates a confirmed node when a deeper low prints later", () => {
    const engine = new ZigZagEngine({ ...DEFAULT_ZIGZAG, lookback: 3, deviation: 0.03 });
    const bars = vBottom();
    engine.replay(bars);
    const locked = engine.snapshot.confirmed.map((p) => ({ ...p }));
    const deeper = [
      ...bars,
      candle(bars.length, 110, 110.5, 90, 91),
      candle(bars.length + 1, 91, 91.4, 89.5, 90),
    ];
    engine.replay(deeper);
    for (const node of locked) {
      const match = engine.snapshot.confirmed.find((p) => p.time === node.time && p.kind === node.kind);
      expect(match).toBeDefined();
      expect(match!.price).toBe(node.price);
      expect(match!.index).toBe(node.index);
    }
  });

  it("lets the pending candidate migrate before the lock fires", () => {
    const engine = new ZigZagEngine({ ...DEFAULT_ZIGZAG, lookback: 2, deviation: 0.05 });
    const early: Candle[] = [
      candle(0, 100, 101, 99.5, 100.2),
      candle(1, 100.2, 100.4, 98.8, 99),
      candle(2, 99, 99.2, 97.5, 97.8),
    ];
    engine.replay(early);
    expect(engine.snapshot.candidate?.kind).toBe("low");
    const first = engine.snapshot.candidate!.price;
    engine.replay([...early, candle(3, 97.8, 98, 96.4, 96.7)]);
    expect(engine.snapshot.confirmed).toHaveLength(0);
    expect(engine.snapshot.candidate!.price).toBeLessThan(first);
  });

  it("does not lock when price fails the deviation filter", () => {
    const engine = new ZigZagEngine({ ...DEFAULT_ZIGZAG, lookback: 2, deviation: 0.08 });
    const bars = vBottom();
    engine.replay(bars.slice(0, 12));
    expect(confirmedOf(engine.snapshot.confirmed, "low")).toHaveLength(0);
  });

  it("produces locked lows on a synthetic higher-low series", () => {
    const candles = synthesizeCandles(
      { start: 0, timeframe: "1h", seedPrice: 100, pattern: "bullish_hl" },
      220,
    ).filter((c) => c.closed);
    const engine = new ZigZagEngine({ lookback: 5, deviation: 0.03, confirmBars: 3 });
    engine.replay(candles);
    expect(confirmedOf(engine.snapshot.confirmed, "low").length).toBeGreaterThan(0);
  });
});
