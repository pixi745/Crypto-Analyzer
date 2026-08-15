import { toFixed } from "../engine/fixed-point.ts";
import type { Candle, Timeframe } from "../engine/types.ts";
import { TIMEFRAME_BYBIT, TIMEFRAME_MS } from "../engine/types.ts";
import { isSpotUsdt } from "./binance.ts";
import { Heartbeat, nextBackoff } from "./heartbeat.ts";
import type { MarketSymbol, StreamHandlers } from "./types.ts";

const REST = "https://api.bybit.com";
const WS = "wss://stream.bybit.com/v5/public/spot";

export async function fetchBybitUniverse(quote = "USDT"): Promise<MarketSymbol[]> {
  const response = await fetch(`${REST}/v5/market/tickers?category=spot`);
  if (!response.ok) throw new Error(`Bybit ticker HTTP ${response.status}`);
  const body = (await response.json()) as {
    result?: { list?: Array<{ symbol: string; turnover24h: string }> };
  };
  const rows = body.result?.list ?? [];
  return rows
    .filter((row) => isSpotUsdt(row.symbol, quote))
    .map((row) => ({
      exchange: "bybit" as const,
      symbol: row.symbol,
      base: row.symbol.slice(0, -quote.length),
      quote,
      quoteVolume: Number(row.turnover24h),
    }))
    .sort((a, b) => b.quoteVolume - a.quoteVolume);
}

export async function fetchBybitKlines(
  symbol: string,
  timeframe: Timeframe,
  limit = 500,
): Promise<Candle[]> {
  const interval = TIMEFRAME_BYBIT[timeframe];
  const url = `${REST}/v5/market/kline?category=spot&symbol=${symbol}&interval=${interval}&limit=${limit}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Bybit klines HTTP ${response.status} for ${symbol}`);
  const body = (await response.json()) as {
    result?: { list?: Array<[string, string, string, string, string, string, string]> };
  };
  const rows = [...(body.result?.list ?? [])].reverse();
  return rows.map((row, index) => {
    const openTime = Number(row[0]);
    return {
      openTime,
      closeTime: openTime + TIMEFRAME_MS[timeframe] - 1,
      open: toFixed(row[1]),
      high: toFixed(row[2]),
      low: toFixed(row[3]),
      close: toFixed(row[4]),
      volume: toFixed(row[5]),
      closed: index < rows.length - 1,
    };
  });
}

interface BybitKlineMsg {
  topic?: string;
  data?: Array<{
    start: number;
    end: number;
    open: string;
    high: string;
    low: string;
    close: string;
    volume: string;
    confirm: boolean;
  }>;
}

export class BybitStream {
  private socket: WebSocket | null = null;
  private heartbeat: Heartbeat | null = null;
  private reconnects = 0;
  private closed = false;
  private args: string[] = [];

  constructor(private readonly handlers: StreamHandlers) {}

  connect(symbols: string[], timeframe: Timeframe): void {
    this.disconnect();
    this.closed = false;
    const interval = TIMEFRAME_BYBIT[timeframe];
    this.args = symbols.map((symbol) => `kline.${interval}.${symbol}`);
    this.open(timeframe);
  }

  disconnect(): void {
    this.closed = true;
    this.heartbeat?.stop();
    this.socket?.close();
    this.socket = null;
  }

  private open(timeframe: Timeframe, attempt = 0): void {
    if (this.closed) return;
    const socket = new WebSocket(WS);
    this.socket = socket;
    this.heartbeat = new Heartbeat(
      () => {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ op: "ping" }));
      },
      20_000,
      70_000,
      () => socket.close(),
    );

    socket.addEventListener("open", () => {
      this.heartbeat?.start();
      for (let i = 0; i < this.args.length; i += 10) {
        socket.send(JSON.stringify({ op: "subscribe", args: this.args.slice(i, i + 10) }));
      }
      this.handlers.onStatus?.({
        exchange: "bybit",
        connected: true,
        streams: this.args.length,
        lastHeartbeat: Date.now(),
        reconnects: this.reconnects,
      });
    });

    socket.addEventListener("message", (event) => {
      this.heartbeat?.pong();
      this.dispatch(String(event.data), timeframe);
    });

    socket.addEventListener("close", () => {
      this.heartbeat?.stop();
      this.handlers.onStatus?.({
        exchange: "bybit",
        connected: false,
        streams: this.args.length,
        lastHeartbeat: this.heartbeat?.lastPong ?? 0,
        reconnects: this.reconnects,
      });
      if (this.closed) return;
      this.reconnects += 1;
      setTimeout(() => this.open(timeframe, attempt + 1), nextBackoff(attempt));
    });

    socket.addEventListener("error", () => {
      this.handlers.onError?.(new Error("Bybit socket error"));
    });
  }

  private dispatch(raw: string, timeframe: Timeframe): void {
    let msg: BybitKlineMsg;
    try {
      msg = JSON.parse(raw) as BybitKlineMsg;
    } catch {
      return;
    }
    if (!msg.topic?.startsWith("kline") || !msg.data) return;
    const symbol = msg.topic.split(".")[2];
    if (!symbol) return;
    for (const row of msg.data) {
      const candle: Candle = {
        openTime: row.start,
        closeTime: row.end,
        open: toFixed(row.open),
        high: toFixed(row.high),
        low: toFixed(row.low),
        close: toFixed(row.close),
        volume: toFixed(row.volume),
        closed: row.confirm,
      };
      this.handlers.onKline?.("bybit", symbol, timeframe, candle);
    }
  }
}
