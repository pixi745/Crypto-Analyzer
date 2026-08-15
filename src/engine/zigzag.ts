import { maxBig, minBig, pctChange } from "./fixed-point.ts";
import type { Candle, Pivot, ZigZagConfig } from "./types.ts";
import { DEFAULT_ZIGZAG } from "./types.ts";

export type SeekDirection = "seek_high" | "seek_low";

export interface ZigZagSnapshot {
  direction: SeekDirection;
  candidate: Pivot | null;
  confirmed: readonly Pivot[];
}

/**
 * Non-repainting ZigZag.
 *
 * Candidates may migrate as a new extreme prints. Confirmed nodes are
 * append-only: once the anti-repaint lock fires they are frozen forever.
 */
export class ZigZagEngine {
  private readonly confirmed: Pivot[] = [];
  private candidate: Pivot | null = null;
  private direction: SeekDirection = "seek_low";
  private processed = 0;

  constructor(private readonly config: ZigZagConfig = DEFAULT_ZIGZAG) {}

  get snapshot(): ZigZagSnapshot {
    return {
      direction: this.direction,
      candidate: this.candidate,
      confirmed: this.confirmed,
    };
  }

  reset(): void {
    this.confirmed.length = 0;
    this.candidate = null;
    this.direction = "seek_low";
    this.processed = 0;
  }

  /**
   * Replay a closed-candle series from scratch. Forming (unclosed) bars
   * must not be passed in — they may update a candidate via
   * {@link previewCandidate} but can never lock a node.
   */
  replay(closed: Candle[]): ZigZagSnapshot {
    this.reset();
    for (let i = 0; i < closed.length; i += 1) this.onClosedCandle(closed, i);
    return this.snapshot;
  }

  onClosedCandle(closed: Candle[], index: number): Pivot | null {
    if (index < this.processed) return null;
    this.processed = index + 1;
    if (this.direction === "seek_low") return this.advanceLow(closed, index);
    return this.advanceHigh(closed, index);
  }

  /**
   * Live tick / forming-bar preview. May move the pending candidate but
   * never confirms a node (anti-repaint lock requires a closed candle).
   */
  previewCandidate(closed: Candle[], forming: Candle): Pivot | null {
    const index = closed.length;
    if (this.direction === "seek_low") {
      if (this.isSwingLowCandidate(closed, forming, index)) {
        this.candidate = this.makePivot(index, forming.openTime, forming.low, "low", false);
      }
    } else if (this.isSwingHighCandidate(closed, forming, index)) {
      this.candidate = this.makePivot(index, forming.openTime, forming.high, "high", false);
    }
    return this.candidate;
  }

  private advanceLow(closed: Candle[], index: number): Pivot | null {
    const candle = closed[index]!;
    if (this.isSwingLowCandidate(closed, candle, index)) {
      this.candidate = this.makePivot(index, candle.openTime, candle.low, "low", false);
    }
    if (!this.candidate || this.candidate.kind !== "low") return null;
    if (!this.deviationMet(this.candidate.price, candle.high, "up")) return null;
    if (!this.lockLow(closed, index)) return null;

    const locked = { ...this.candidate, confirmed: true };
    this.confirmed.push(locked);
    this.direction = "seek_high";
    this.candidate = this.makePivot(index, candle.openTime, candle.high, "high", false);
    return locked;
  }

  private advanceHigh(closed: Candle[], index: number): Pivot | null {
    const candle = closed[index]!;
    if (this.isSwingHighCandidate(closed, candle, index)) {
      this.candidate = this.makePivot(index, candle.openTime, candle.high, "high", false);
    }
    if (!this.candidate || this.candidate.kind !== "high") return null;
    if (!this.deviationMet(this.candidate.price, candle.low, "down")) return null;
    if (!this.lockHigh(closed, index)) return null;

    const locked = { ...this.candidate, confirmed: true };
    this.confirmed.push(locked);
    this.direction = "seek_low";
    this.candidate = this.makePivot(index, candle.openTime, candle.low, "low", false);
    return locked;
  }

  /**
   * Swing high candidate: high[i] is the absolute maximum in lookback window p
   * on the left side (and the current bar). Right-side bars are ignored so
   * the candidate can be flagged in real time without future leak.
   */
  isSwingHighCandidate(closed: Candle[], candle: Candle, index: number): boolean {
    if (this.candidate && this.candidate.kind === "high" && candle.high < this.candidate.price) {
      return false;
    }
    const start = Math.max(0, index - this.config.lookback);
    for (let i = start; i < index; i += 1) {
      if (closed[i]!.high > candle.high) return false;
    }
    return true;
  }

  isSwingLowCandidate(closed: Candle[], candle: Candle, index: number): boolean {
    if (this.candidate && this.candidate.kind === "low" && candle.low > this.candidate.price) {
      return false;
    }
    const start = Math.max(0, index - this.config.lookback);
    for (let i = start; i < index; i += 1) {
      if (closed[i]!.low < candle.low) return false;
    }
    return true;
  }

  /**
   * Directional leg shift is registered only when |ΔP| / P_from ≥ D.
   */
  deviationMet(from: bigint, to: bigint, way: "up" | "down"): boolean {
    const change = pctChange(from, to);
    return way === "up" ? change >= this.config.deviation : -change >= this.config.deviation;
  }

  /**
   * Anti-repaint lock for a candidate low:
   *   1. Price has already advanced ≥ D% (checked by caller).
   *   2. close[k] > max(high[k-3], high[k-2], high[k-1]).
   *   3. The candidate is at least `lookback` bars old so it is a local min.
   */
  lockLow(closed: Candle[], index: number): boolean {
    if (!this.candidate || index - this.candidate.index < this.config.lookback) return false;
    const prior = this.priorHighs(closed, index);
    if (!prior) return false;
    return closed[index]!.close > maxBig(prior);
  }

  lockHigh(closed: Candle[], index: number): boolean {
    if (!this.candidate || index - this.candidate.index < this.config.lookback) return false;
    const prior = this.priorLows(closed, index);
    if (!prior) return false;
    return closed[index]!.close < minBig(prior);
  }

  private priorHighs(closed: Candle[], index: number): bigint[] | null {
    const n = this.config.confirmBars;
    if (index < n) return null;
    const highs: bigint[] = [];
    for (let i = index - n; i < index; i += 1) highs.push(closed[i]!.high);
    return highs;
  }

  private priorLows(closed: Candle[], index: number): bigint[] | null {
    const n = this.config.confirmBars;
    if (index < n) return null;
    const lows: bigint[] = [];
    for (let i = index - n; i < index; i += 1) lows.push(closed[i]!.low);
    return lows;
  }

  private makePivot(
    index: number,
    time: number,
    price: bigint,
    kind: Pivot["kind"],
    confirmed: boolean,
  ): Pivot {
    return { index, time, price, kind, confirmed };
  }
}

export function lastConfirmedOf(pivots: readonly Pivot[], kind: Pivot["kind"]): Pivot | undefined {
  for (let i = pivots.length - 1; i >= 0; i -= 1) {
    if (pivots[i]!.kind === kind && pivots[i]!.confirmed) return pivots[i];
  }
  return undefined;
}

export function confirmedOf(pivots: readonly Pivot[], kind: Pivot["kind"]): Pivot[] {
  return pivots.filter((p) => p.confirmed && p.kind === kind);
}

export function threeBarHigh(closed: Candle[], index: number, bars = 3): bigint | null {
  if (index < bars) return null;
  const highs: bigint[] = [];
  for (let i = index - bars; i < index; i += 1) highs.push(closed[i]!.high);
  return maxBig(highs);
}
