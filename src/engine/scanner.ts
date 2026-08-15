import { scoreConfluence } from "./confluence.ts";
import { computeExecution, isBreakout } from "./execution.ts";
import { OhlcvAggregator, upsertForming } from "./ohlcv.ts";
import type {
  Candle,
  ExchangeId,
  ScannerConfig,
  ScannerSignal,
  SignalStatus,
  Tick,
  Timeframe,
} from "./types.ts";
import { DEFAULT_SCANNER } from "./types.ts";
import { ZigZagEngine } from "./zigzag.ts";

export class SymbolScanner {
  readonly aggregator: OhlcvAggregator;
  readonly zigzag: ZigZagEngine;
  private lastSignal: ScannerSignal;

  constructor(
    readonly exchange: ExchangeId,
    readonly symbol: string,
    readonly timeframe: Timeframe,
    readonly config: ScannerConfig = DEFAULT_SCANNER,
  ) {
    this.aggregator = new OhlcvAggregator(timeframe);
    this.zigzag = new ZigZagEngine(config.zigzag);
    this.lastSignal = this.buildSignal();
  }

  seed(candles: Candle[]): ScannerSignal {
    this.aggregator.seed(candles);
    this.zigzag.replay(this.aggregator.closedCandles());
    const forming = this.aggregator.snapshot().find((c) => !c.closed);
    if (forming) this.zigzag.previewCandidate(this.aggregator.closedCandles(), forming);
    this.lastSignal = this.buildSignal(forming);
    return this.lastSignal;
  }

  onTick(tick: Tick): ScannerSignal {
    const { closed, forming } = this.aggregator.ingest(tick);
    if (closed) {
      const closedBars = this.aggregator.closedCandles();
      this.zigzag.onClosedCandle(closedBars, closedBars.length - 1);
    }
    this.zigzag.previewCandidate(this.aggregator.closedCandles(), forming);
    this.lastSignal = this.buildSignal();
    return this.lastSignal;
  }

  onClosedKline(candle: Candle): ScannerSignal {
    const existing = this.aggregator.closedCandles();
    const last = existing[existing.length - 1];
    if (!last || last.openTime < candle.openTime) {
      this.aggregator.buffer.push({ ...candle, closed: true });
      const closedBars = this.aggregator.closedCandles();
      this.zigzag.onClosedCandle(closedBars, closedBars.length - 1);
    }
    this.lastSignal = this.buildSignal();
    return this.lastSignal;
  }

  onFormingKline(candle: Candle): ScannerSignal {
    this.zigzag.previewCandidate(this.aggregator.closedCandles(), candle);
    this.lastSignal = this.buildSignal(candle);
    return this.lastSignal;
  }

  get signal(): ScannerSignal {
    return this.lastSignal;
  }

  candles(): Candle[] {
    return this.aggregator.snapshot();
  }

  private buildSignal(forming?: Candle): ScannerSignal {
    const closed = this.aggregator.closedCandles();
    const series = upsertForming(closed, forming ?? this.aggregator.snapshot().at(-1) ?? null);
    const { candidate, confirmed } = this.zigzag.snapshot;
    const breakdown = scoreConfluence(closed, confirmed, this.config);
    const execution = computeExecution(closed, confirmed, this.config);
    const last = series.at(-1);
    const lastPrice = last?.close ?? 0n;
    const lastLow = [...confirmed].reverse().find((p) => p.kind === "low");
    const status = resolveStatus({
      score: breakdown.total,
      threshold: this.config.scoreThreshold,
      candidate,
      hasConfirmedLow: Boolean(lastLow),
      breakout: isBreakout(lastPrice, execution),
    });

    return {
      exchange: this.exchange,
      symbol: this.symbol,
      timeframe: this.timeframe,
      score: breakdown.total,
      breakdown,
      status,
      lastPrice,
      candidate,
      confirmed: [...confirmed],
      execution,
      updatedAt: Date.now(),
    };
  }
}

export function resolveStatus(input: {
  score: number;
  threshold: number;
  candidate: ScannerSignal["candidate"];
  hasConfirmedLow: boolean;
  breakout: boolean;
}): SignalStatus {
  if (input.score >= input.threshold && input.hasConfirmedLow && input.breakout) {
    return "bullish_breakout_confirmed";
  }
  if (input.score >= input.threshold && input.hasConfirmedLow) {
    return "wait_for_breakout";
  }
  if (input.candidate?.kind === "low" && !input.candidate.confirmed) {
    return "swing_low_forming";
  }
  return "scanning";
}

export class ScannerBook {
  private readonly scanners = new Map<string, SymbolScanner>();

  key(exchange: ExchangeId, symbol: string, timeframe: Timeframe): string {
    return `${exchange}:${symbol}:${timeframe}`;
  }

  getOrCreate(
    exchange: ExchangeId,
    symbol: string,
    timeframe: Timeframe,
    config: ScannerConfig = DEFAULT_SCANNER,
  ): SymbolScanner {
    const id = this.key(exchange, symbol, timeframe);
    let scanner = this.scanners.get(id);
    if (!scanner) {
      scanner = new SymbolScanner(exchange, symbol, timeframe, config);
      this.scanners.set(id, scanner);
    }
    return scanner;
  }

  all(): SymbolScanner[] {
    return [...this.scanners.values()];
  }

  signals(): ScannerSignal[] {
    return this.all()
      .map((s) => s.signal)
      .sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol));
  }
}
