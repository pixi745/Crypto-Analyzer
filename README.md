# Crypto Analyzer

Production-ready, non-repainting ZigZag scanner for live crypto markets. The process is a five-stage pipeline: multi-exchange ingestion, a lock-on-confirm pivot engine, weighted confluence scoring, ATR/Fibonacci execution vectors, and a 60 FPS neumorphic-glass UI.

```
[ Binance + Bybit WebSockets ]
              │
              ▼
   1. Ring-buffer ingestion & OHLCV aggregation
              │
              ▼
   2. Non-repainting ZigZag (candidate vs confirmed)
              │
              ▼
   3. Confluence score S  (structure / RSI / volume / EMA)
              │
              ▼
   4. Entry · ATR stop · Fib extension targets
              │
              ▼
   5. Pixi.js glassmorphic canvas @ 60 FPS
```

## Quick start

```bash
npm install
npm test
npm run dev
```

The Vite app opens on **http://localhost:3000**. A worker bootstraps historical klines, then multiplexes Binance and Bybit streams. If the exchanges are unreachable, the worker falls back to a deterministic demo book so the UI still renders.

The production site is **https://zigzagscan.com**. Register that domain (it is currently available), then point DNS at GitHub Pages:

```
A      @    185.199.108.153
A      @    185.199.109.153
A      @    185.199.110.153
A      @    185.199.111.153
CNAME  www  pixi745.github.io
```

Enable **Settings → Pages → GitHub Actions** after merging to `main`. The workflow publishes `dist/` and the `CNAME` file binds the custom domain.

```bash
npm run build
npm start          # Node ingestion server + static UI on :8787
```

## Stage notes

1. **Ingestion** — persistent WebSocket heartbeats, exponential reconnect, and connection sharding (Binance caps streams per socket). Ticks are stored as scaled int64 prices (`1e8`) in a power-of-two ring buffer and rolled into 1m / 5m / 15m / 1h / 4h OHLCV.
2. **ZigZag** — a candle is only a *candidate* while it is the window extreme. It becomes a *confirmed* node after a `D%` reversal **and** a close through the prior 3-bar high/low. Confirmed nodes are append-only and never rewritten.
3. **Confluence** — `S = 0.35·structure + 0.25·RSI + 0.20·volume + 0.20·EMA`, clamped to 0–100.
4. **Execution** — `S ≥ 80` plus a locked low emits `P_entry` (3-bar high), `SL = L_conf − 1.5·ATR₁₄`, `TP1` at the prior swing high, and `TP2` at the 1.618 extension.
5. **UI** — frosted cards, SVG score rings, FLIP re-sort, and a WebGL candlestick/ZigZag overlay with pulsing pivot nodes.

This repository generates scan targets. It does not place exchange orders.
