import type { Candle, ExchangeId, ScannerConfig, ScannerSignal, Timeframe } from "../engine/types.ts";
import { DEFAULT_SCANNER } from "../engine/types.ts";
import { ScannerBook } from "../engine/scanner.ts";
import { fetchBinanceKlines, fetchBinanceUniverse, BinanceStream } from "./binance.ts";
import { fetchBybitKlines, fetchBybitUniverse, BybitStream } from "./bybit.ts";
import { mapPool } from "./heartbeat.ts";
import type { ConnectionStatus, MarketSymbol } from "./types.ts";

export interface PipelineOptions {
  timeframe: Timeframe;
  pairLimit: number;
  exchanges: ExchangeId[];
  config: ScannerConfig;
  includeAggTrade: boolean;
}

export const DEFAULT_PIPELINE: PipelineOptions = {
  timeframe: "1h",
  pairLimit: 36,
  exchanges: ["binance", "bybit"],
  config: DEFAULT_SCANNER,
  includeAggTrade: false,
};

export interface PipelineSnapshot {
  signals: ScannerSignal[];
  candles: Record<string, Candle[]>;
  statuses: ConnectionStatus[];
  universe: MarketSymbol[];
}

export class IngestionPipeline {
  readonly book = new ScannerBook();
  private binance: BinanceStream | null = null;
  private bybit: BybitStream | null = null;
  private statuses = new Map<ExchangeId, ConnectionStatus>();
  private universe: MarketSymbol[] = [];
  private options: PipelineOptions = DEFAULT_PIPELINE;
  private emitTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly onUpdate?: (snapshot: PipelineSnapshot) => void) {}

  async start(options: Partial<PipelineOptions> = {}): Promise<PipelineSnapshot> {
    this.stop();
    this.options = { ...DEFAULT_PIPELINE, ...options, config: { ...DEFAULT_SCANNER, ...options.config } };
    const { timeframe, pairLimit, exchanges, config, includeAggTrade } = this.options;

    const worlds = await Promise.all(
      exchanges.map(async (exchange) => {
        try {
          return exchange === "binance" ? await fetchBinanceUniverse() : await fetchBybitUniverse();
        } catch (error) {
          this.onError(exchange, error);
          return [] as MarketSymbol[];
        }
      }),
    );

    this.universe = worlds.flat().sort((a, b) => b.quoteVolume - a.quoteVolume);
    const selected = pickUniverse(this.universe, pairLimit);

    await mapPool(selected, 6, async (market) => {
      try {
        const klines =
          market.exchange === "binance"
            ? await fetchBinanceKlines(market.symbol, timeframe)
            : await fetchBybitKlines(market.symbol, timeframe);
        this.book.getOrCreate(market.exchange, market.symbol, timeframe, config).seed(klines);
      } catch (error) {
        this.onError(market.exchange, error);
      }
    });

    const handlers = {
      onKline: (exchange: ExchangeId, symbol: string, tf: Timeframe, candle: Candle) => {
        const scanner = this.book.getOrCreate(exchange, symbol, tf, config);
        if (candle.closed) scanner.onClosedKline(candle);
        else scanner.onFormingKline(candle);
        this.emit();
      },
      onTick: undefined,
      onStatus: (status: ConnectionStatus) => {
        this.statuses.set(status.exchange, status);
        this.emit();
      },
      onError: (error: Error) => this.onError("binance", error),
    };

    if (exchanges.includes("binance")) {
      const symbols = selected.filter((m) => m.exchange === "binance").map((m) => m.symbol);
      this.binance = new BinanceStream(handlers);
      this.binance.connect(symbols, timeframe, includeAggTrade);
    }
    if (exchanges.includes("bybit")) {
      const symbols = selected.filter((m) => m.exchange === "bybit").map((m) => m.symbol);
      this.bybit = new BybitStream(handlers);
      this.bybit.connect(symbols, timeframe);
    }

    return this.snapshot();
  }

  stop(): void {
    this.binance?.disconnect();
    this.bybit?.disconnect();
    this.binance = null;
    this.bybit = null;
    if (this.emitTimer) clearTimeout(this.emitTimer);
    this.emitTimer = null;
  }

  snapshot(): PipelineSnapshot {
    const candles: Record<string, Candle[]> = {};
    for (const scanner of this.book.all()) {
      candles[this.book.key(scanner.exchange, scanner.symbol, scanner.timeframe)] = scanner.candles();
    }
    return {
      signals: this.book.signals(),
      candles,
      statuses: [...this.statuses.values()],
      universe: this.universe,
    };
  }

  private emit(): void {
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.onUpdate?.(this.snapshot());
    }, 200);
  }

  private onError(exchange: ExchangeId, error: unknown): void {
    const err = error instanceof Error ? error : new Error(String(error));
    this.statuses.set(exchange, {
      exchange,
      connected: false,
      streams: 0,
      lastHeartbeat: Date.now(),
      reconnects: (this.statuses.get(exchange)?.reconnects ?? 0) + 1,
    });
    void err;
  }
}

export function pickUniverse(markets: MarketSymbol[], limit: number): MarketSymbol[] {
  const seen = new Set<string>();
  const out: MarketSymbol[] = [];
  for (const market of markets) {
    if (seen.has(market.symbol)) continue;
    seen.add(market.symbol);
    out.push(market);
    if (out.length >= limit) break;
  }
  return out;
}

export function serializeSnapshot(snapshot: PipelineSnapshot) {
  return {
    ...snapshot,
    signals: snapshot.signals.map((signal) => ({
      ...signal,
      lastPrice: signal.lastPrice.toString(),
      candidate: signal.candidate
        ? { ...signal.candidate, price: signal.candidate.price.toString() }
        : null,
      confirmed: signal.confirmed.map((p) => ({ ...p, price: p.price.toString() })),
      execution: signal.execution
        ? {
            ...signal.execution,
            entry: signal.execution.entry.toString(),
            stopLoss: signal.execution.stopLoss.toString(),
            takeProfit1: signal.execution.takeProfit1.toString(),
            takeProfit2: signal.execution.takeProfit2.toString(),
            atr: signal.execution.atr.toString(),
          }
        : null,
    })),
    candles: Object.fromEntries(
      Object.entries(snapshot.candles).map(([key, bars]) => [
        key,
        bars.map((c) => ({
          ...c,
          open: c.open.toString(),
          high: c.high.toString(),
          low: c.low.toString(),
          close: c.close.toString(),
          volume: c.volume.toString(),
        })),
      ]),
    ),
  };
}
