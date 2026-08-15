import { describe, expect, it } from "vitest";
import { formatFixed, fromFixed, pctChange, toFixed, withinPct } from "../src/engine/fixed-point.ts";

describe("scaled fixed-point", () => {
  it("round-trips decimal strings without IEEE drift", () => {
    const price = toFixed("64250.12345678");
    expect(price).toBe(6425012345678n);
    expect(formatFixed(price, 8)).toBe("64250.12345678");
    expect(fromFixed(price)).toBeCloseTo(64250.12345678, 8);
  });

  it("computes percentage change from integer scale", () => {
    const low = toFixed("100");
    const high = toFixed("103");
    expect(pctChange(low, high)).toBeCloseTo(0.03, 12);
  });

  it("detects a 0.3% EMA touch band", () => {
    const pivot = toFixed("100");
    const ema = toFixed("100.25");
    expect(withinPct(pivot, ema, 0.003)).toBe(true);
    expect(withinPct(pivot, toFixed("100.40"), 0.003)).toBe(false);
  });
});
