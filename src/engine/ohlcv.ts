import { RingBuffer } from "./ring-buffer.ts";
import type { Candle, Tick, Timeframe } from "./types.ts";
import { TIMEFRAME_MS } from "./types.ts";

export function bucketStart(timestamp: number, timeframe: Timeframe): number {
  const size = TIMEFRAME_MS[timeframe];
  return Math.floor(timestamp / size) * size;
}

export function emptyCandle(openTime: number, timeframe: Timeframe, price: bigint): Candle {
  return {
    openTime,
    closeTime: openTime + TIMEFRAME_MS[timeframe] - 1,
    open: price,
    high: price,
    low: price,
    close: price,
    volume: 0n,
    closed: false,
  };
}

export function applyTick(candle: Candle, tick: Tick): Candle {
  return {
    ...candle,
    high: tick.price > candle.high ? tick.price : candle.high,
    low: tick.price < candle.low ? tick.price : candle.low,
    close: tick.price,
    volume: candle.volume + tick.qty,
  };
}

/**
 * Aggregates raw ticks into OHLCV bars without allocating a new ring slot
 * unless the timeframe bucket rolls.
 */
export class OhlcvAggregator {
  readonly buffer: RingBuffer<Candle>;
  private forming: Candle | null = null;

  constructor(
    readonly timeframe: Timeframe,
    capacity = 1024,
  ) {
    this.buffer = new RingBuffer<Candle>(capacity);
  }

  ingest(tick: Tick): { closed: Candle | null; forming: Candle } {
    const openTime = bucketStart(tick.timestamp, this.timeframe);
    if (!this.forming || this.forming.openTime !== openTime) {
      const closed = this.forming ? { ...this.forming, closed: true } : null;
      if (closed) this.buffer.push(closed);
      this.forming = emptyCandle(openTime, this.timeframe, tick.price);
      this.forming = applyTick(this.forming, tick);
      return { closed, forming: this.forming };
    }
    this.forming = applyTick(this.forming, tick);
    return { closed: null, forming: this.forming };
  }

  seed(candles: Candle[]): void {
    this.buffer.clear();
    this.forming = null;
    for (const candle of candles) {
      if (candle.closed) this.buffer.push(candle);
      else this.forming = { ...candle };
    }
  }

  snapshot(): Candle[] {
    const closed = this.buffer.toArray();
    return this.forming ? [...closed, this.forming] : closed;
  }

  closedCandles(): Candle[] {
    return this.buffer.toArray();
  }
}

export function upsertForming(closed: Candle[], forming: Candle | null): Candle[] {
  if (!forming) return closed;
  const last = closed[closed.length - 1];
  if (last && last.openTime === forming.openTime) {
    return [...closed.slice(0, -1), forming];
  }
  return [...closed, forming];
}
