import { describe, expect, it } from "vitest";
import { resolveStatus } from "../src/engine/scanner.ts";
import { toFixed } from "../src/engine/fixed-point.ts";

describe("signal status machine", () => {
  it("promotes a locked high-score low to wait, then confirmed breakout", () => {
    expect(
      resolveStatus({
        score: 88,
        threshold: 80,
        candidate: { index: 10, time: 0, price: 1n, kind: "low", confirmed: false },
        hasConfirmedLow: true,
        breakout: false,
      }),
    ).toBe("wait_for_breakout");

    expect(
      resolveStatus({
        score: 94,
        threshold: 80,
        candidate: null,
        hasConfirmedLow: true,
        breakout: true,
      }),
    ).toBe("bullish_breakout_confirmed");
  });

  it("labels an unlocked low as forming", () => {
    expect(
      resolveStatus({
        score: 40,
        threshold: 80,
        candidate: { index: 4, time: 0, price: toFixed("10"), kind: "low", confirmed: false },
        hasConfirmedLow: false,
        breakout: false,
      }),
    ).toBe("swing_low_forming");
  });
});
