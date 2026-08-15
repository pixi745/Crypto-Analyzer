import { describe, expect, it } from "vitest";
import { toFixed } from "../src/engine/fixed-point.ts";
import { OhlcvAggregator } from "../src/engine/ohlcv.ts";
import type { Tick } from "../src/engine/types.ts";

function tick(price: string, qty: string, timestamp: number): Tick {
  return {
    exchange: "binance",
    symbol: "BTCUSDT",
    price: toFixed(price),
    qty: toFixed(qty),
    timestamp,
    tradeId: timestamp,
  };
}

describe("OHLCV aggregator", () => {
  it("rolls a closed 1m bar and starts a new forming bar", () => {
    const agg = new OhlcvAggregator("1m", 16);
    const first = agg.ingest(tick("100", "1", 60_000));
    expect(first.closed).toBeNull();
    agg.ingest(tick("104", "2", 60_500));
    const rolled = agg.ingest(tick("99", "3", 120_000));
    expect(rolled.closed?.high).toBe(toFixed("104"));
    expect(rolled.closed?.low).toBe(toFixed("100"));
    expect(rolled.closed?.volume).toBe(toFixed("3"));
    expect(rolled.forming.open).toBe(toFixed("99"));
    expect(agg.closedCandles()).toHaveLength(1);
  });
});
