import { fromFixed } from "../engine/fixed-point.ts";
import type { SignalStatus } from "../engine/types.ts";

export function formatUsd(raw: string | bigint): string {
  const value = typeof raw === "bigint" ? fromFixed(raw) : Number(raw) / 1e8;
  if (!Number.isFinite(value)) return "—";
  if (value >= 1000) {
    return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (value >= 1) {
    return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  }
  return value.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 6 });
}

export function formatSymbol(symbol: string): string {
  if (symbol.endsWith("USDT")) return `${symbol.slice(0, -4)}/USDT`;
  return symbol;
}

export function statusLabel(status: SignalStatus): string {
  switch (status) {
    case "bullish_breakout_confirmed":
      return "Bullish Breakout Confirmed";
    case "wait_for_breakout":
      return "Wait for Breakout";
    case "swing_low_forming":
      return "Swing Low Forming";
    default:
      return "Scanning Structure";
  }
}

export function statusClass(status: SignalStatus): string {
  switch (status) {
    case "bullish_breakout_confirmed":
      return "bullish";
    case "wait_for_breakout":
      return "pending";
    case "swing_low_forming":
      return "forming";
    default:
      return "neutral";
  }
}

export function pairKey(exchange: string, symbol: string, timeframe: string): string {
  return `${exchange}:${symbol}:${timeframe}`;
}
