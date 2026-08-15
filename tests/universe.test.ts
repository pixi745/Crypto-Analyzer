import { describe, expect, it } from "vitest";
import { isSpotUsdt } from "../src/ingest/binance.ts";

describe("spot universe filter", () => {
  it("keeps major crypto pairs and drops stables / leveraged tokens", () => {
    expect(isSpotUsdt("BTCUSDT")).toBe(true);
    expect(isSpotUsdt("ETHUSDT")).toBe(true);
    expect(isSpotUsdt("USDCUSDT")).toBe(false);
    expect(isSpotUsdt("FDUSDUSDT")).toBe(false);
    expect(isSpotUsdt("BTCUPUSDT")).toBe(false);
    expect(isSpotUsdt("ETHBULLUSDT")).toBe(false);
    expect(isSpotUsdt("BTCBTC")).toBe(false);
  });
});
