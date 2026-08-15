import { toFixed } from "../engine/fixed-point.ts";
import type { Candle, Tick, Timeframe } from "../engine/types.ts";
import { TIMEFRAME_BINANCE } from "../engine/types.ts";
import { Heartbeat, nextBackoff } from "./heartbeat.ts";
import type { MarketSymbol, StreamHandlers } from "./types.ts";

const REST_HOSTS = [
  "https://data-api.binance.vision",
  "https://api.binance.com",
  "https://api1.binance.com",
];
const WS_HOSTS = [
  "wss://data-stream.binance.vision/stream",
  "wss://stream.binance.com:9443/stream",
];
const MAX_STREAMS_PER_SOCKET = 180;

const STABLE_BASES = new Set([
  "USDC",
  "FDUSD",
  "TUSD",
  "BUSD",
  "DAI",
  "USD1",
  "USDE",
  "USDP",
  "EUR",
  "AEUR",
  "USDT",
]);

export function isSpotUsdt(symbol: string, quote = "USDT"): boolean {
  if (!symbol.endsWith(quote)) return false;
  const base = symbol.slice(0, -quote.length);
  if (STABLE_BASES.has(base)) return false;
  if (/(UP|DOWN|BULL|BEAR)$/.test(base)) return false;
  return true;
}

async function binanceGet(path: string): Promise<Response> {
  let last: Error | null = null;
  for (const host of REST_HOSTS) {
    try {
      const response = await fetch(`${host}${path}`);
      if (response.ok) return response;
      last = new Error(`Binance ${path} HTTP ${response.status} via ${host}`);
    } catch (error) {
      last = error instanceof Error ? error : new Error(String(error));
    }
  }
  throw last ?? new Error(`Binance ${path} failed`);
}

export async function fetchBinanceUniverse(quote = "USDT"): Promise<MarketSymbol[]> {
  const response = await binanceGet("/api/v3/ticker/24hr");
  const rows = (await response.json()) as Array<{
    symbol: string;
    quoteVolume: string;
  }>;
  return rows
    .filter((row) => isSpotUsdt(row.symbol, quote))
    .map((row) => ({
      exchange: "binance" as const,
      symbol: row.symbol,
      base: row.symbol.slice(0, -quote.length),
      quote,
      quoteVolume: Number(row.quoteVolume),
    }))
    .sort((a, b) => b.quoteVolume - a.quoteVolume);
}

export async function fetchBinanceKlines(
  symbol: string,
  timeframe: Timeframe,
  limit = 500,
): Promise<Candle[]> {
  const interval = TIMEFRAME_BINANCE[timeframe];
  const response = await binanceGet(`/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`);
  const rows = (await response.json()) as Array<
    [number, string, string, string, string, string, number, string, number, string, string, string]
  >;
  return rows.map((row, index) => ({
    openTime: row[0],
    closeTime: row[6],
    open: toFixed(row[1]),
    high: toFixed(row[2]),
    low: toFixed(row[3]),
    close: toFixed(row[4]),
    volume: toFixed(row[5]),
    closed: index < rows.length - 1,
  }));
}

interface BinanceKlinePayload {
  stream: string;
  data: {
    e: string;
    s: string;
    k: {
      t: number;
      T: number;
      i: string;
      o: string;
      h: string;
      l: string;
      c: string;
      v: string;
      x: boolean;
    };
    p?: string;
    q?: string;
    T?: number;
    a?: number;
  };
}

export class BinanceStream {
  private sockets: WebSocket[] = [];
  private heartbeats: Heartbeat[] = [];
  private reconnects = 0;
  private closed = false;

  constructor(private readonly handlers: StreamHandlers) {}

  connect(symbols: string[], timeframe: Timeframe, includeAggTrade = false): void {
    this.disconnect();
    this.closed = false;
    const streams: string[] = [];
    const interval = TIMEFRAME_BINANCE[timeframe];
    for (const symbol of symbols) {
      const lower = symbol.toLowerCase();
      streams.push(`${lower}@kline_${interval}`);
      if (includeAggTrade) streams.push(`${lower}@aggTrade`);
    }
    for (let i = 0; i < streams.length; i += MAX_STREAMS_PER_SOCKET) {
      this.openSocket(streams.slice(i, i + MAX_STREAMS_PER_SOCKET), timeframe);
    }
  }

  disconnect(): void {
    this.closed = true;
    for (const beat of this.heartbeats) beat.stop();
    this.heartbeats = [];
    for (const socket of this.sockets) socket.close();
    this.sockets = [];
  }

  private openSocket(streams: string[], timeframe: Timeframe, attempt = 0): void {
    if (this.closed) return;
    const url = `${WS_HOSTS[attempt % WS_HOSTS.length]}?streams=${streams.join("/")}`;
    const socket = new WebSocket(url);
    this.sockets.push(socket);

    const heartbeat = new Heartbeat(
      () => {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ method: "PING" }));
      },
      20_000,
      70_000,
      () => socket.close(),
    );
    this.heartbeats.push(heartbeat);

    socket.addEventListener("open", () => {
      heartbeat.start();
      this.handlers.onStatus?.({
        exchange: "binance",
        connected: true,
        streams: streams.length,
        lastHeartbeat: Date.now(),
        reconnects: this.reconnects,
      });
    });

    socket.addEventListener("message", (event) => {
      heartbeat.pong();
      this.dispatch(String(event.data), timeframe);
    });

    socket.addEventListener("close", () => {
      heartbeat.stop();
      this.handlers.onStatus?.({
        exchange: "binance",
        connected: false,
        streams: streams.length,
        lastHeartbeat: heartbeat.lastPong,
        reconnects: this.reconnects,
      });
      if (this.closed) return;
      this.reconnects += 1;
      const wait = nextBackoff(attempt);
      setTimeout(() => this.openSocket(streams, timeframe, attempt + 1), wait);
    });

    socket.addEventListener("error", () => {
      this.handlers.onError?.(new Error("Binance socket error"));
    });
  }

  private dispatch(raw: string, timeframe: Timeframe): void {
    let payload: BinanceKlinePayload;
    try {
      payload = JSON.parse(raw) as BinanceKlinePayload;
    } catch {
      return;
    }
    if (!payload?.data) return;
    if (payload.data.e === "aggTrade" && payload.data.p && payload.data.q) {
      const tick: Tick = {
        exchange: "binance",
        symbol: payload.data.s,
        price: toFixed(payload.data.p),
        qty: toFixed(payload.data.q),
        timestamp: payload.data.T ?? Date.now(),
        tradeId: payload.data.a ?? 0,
      };
      this.handlers.onTick?.(tick);
      return;
    }
    const k = payload.data.k;
    if (!k) return;
    const candle: Candle = {
      openTime: k.t,
      closeTime: k.T,
      open: toFixed(k.o),
      high: toFixed(k.h),
      low: toFixed(k.l),
      close: toFixed(k.c),
      volume: toFixed(k.v),
      closed: k.x,
    };
    this.handlers.onKline?.("binance", payload.data.s, timeframe, candle);
  }
}
