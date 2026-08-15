import { DEFAULT_SCANNER, type Candle, type ScannerConfig, type Timeframe } from "../engine/types.ts";
import { DEMO_UNIVERSE, synthesizeCandles } from "../engine/synthetic.ts";
import { ScannerBook } from "../engine/scanner.ts";
import { IngestionPipeline, serializeSnapshot, type PipelineOptions } from "../ingest/pipeline.ts";

export interface WorkerStart {
  type: "start";
  timeframe: Timeframe;
  deviation: number;
  pairLimit: number;
  demo?: boolean;
}

export interface WorkerStop {
  type: "stop";
}

export type WorkerInbound = WorkerStart | WorkerStop;

const pipeline = new IngestionPipeline((snapshot) => {
  postMessage({ type: "snapshot", payload: serializeSnapshot(snapshot) });
});

let demoTimer: ReturnType<typeof setInterval> | null = null;

self.onmessage = async (event: MessageEvent<WorkerInbound>) => {
  const msg = event.data;
  if (msg.type === "stop") {
    pipeline.stop();
    if (demoTimer) clearInterval(demoTimer);
    demoTimer = null;
    return;
  }

  const config: ScannerConfig = {
    ...DEFAULT_SCANNER,
    zigzag: { ...DEFAULT_SCANNER.zigzag, deviation: msg.deviation },
  };
  const options: Partial<PipelineOptions> = {
    timeframe: msg.timeframe,
    pairLimit: msg.pairLimit,
    config,
    exchanges: ["binance", "bybit"],
  };

  if (msg.demo) {
    postMessage({ type: "snapshot", payload: serializeSnapshot(runDemo(msg.timeframe, config)) });
    return;
  }

  try {
    const snapshot = await pipeline.start(options);
    postMessage({ type: "snapshot", payload: serializeSnapshot(snapshot) });
    if (snapshot.signals.length === 0) {
      postMessage({ type: "snapshot", payload: serializeSnapshot(runDemo(msg.timeframe, config)) });
    }
  } catch (error) {
    postMessage({
      type: "error",
      message: error instanceof Error ? error.message : String(error),
    });
    postMessage({ type: "snapshot", payload: serializeSnapshot(runDemo(msg.timeframe, config)) });
  }
};

function runDemo(timeframe: Timeframe, config: ScannerConfig) {
  pipeline.stop();
  const book = new ScannerBook();
  const start = Date.UTC(2024, 0, 1);
  for (const row of DEMO_UNIVERSE) {
    const candles = synthesizeCandles(
      { start, timeframe, seedPrice: row.seed, pattern: row.pattern },
      240,
    );
    book.getOrCreate("binance", row.symbol, timeframe, config).seed(candles);
  }
  const candles: Record<string, Candle[]> = {};
  for (const scanner of book.all()) {
    candles[book.key(scanner.exchange, scanner.symbol, scanner.timeframe)] = scanner.candles();
  }
  return {
    signals: book.signals(),
    candles,
    statuses: [
      {
        exchange: "binance" as const,
        connected: false,
        streams: 0,
        lastHeartbeat: Date.now(),
        reconnects: 0,
      },
    ],
    universe: DEMO_UNIVERSE.map((row) => ({
      exchange: "binance" as const,
      symbol: row.symbol,
      base: row.symbol.replace("USDT", ""),
      quote: "USDT",
      quoteVolume: 0,
    })),
  };
}
