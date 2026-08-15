import { describe, expect, it } from "vitest";
import { ema, rsi, sma } from "../src/engine/indicators.ts";

describe("indicators", () => {
  it("computes SMA / EMA / RSI on a monotonic series", () => {
    const values = Array.from({ length: 30 }, (_, i) => 100 + i);
    expect(sma(values, 5)[9]).toBe(107);
    expect(ema(values, 5)[9]).toBeGreaterThan(107);
    const index = rsi(values, 14);
    expect(index[29]).toBeGreaterThan(70);
  });
});
