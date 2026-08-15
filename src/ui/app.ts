import type { SignalStatus, Timeframe } from "../engine/types.ts";
import { GlassChart, type ChartModel } from "./chart.ts";
import { flipReorder } from "./flip.ts";
import { formatSymbol, formatUsd, pairKey, statusClass, statusLabel } from "./format.ts";

export interface HydratedSignal {
  exchange: string;
  symbol: string;
  timeframe: string;
  score: number;
  breakdown: { structure: number; rsi: number; volume: number; ema: number; total: number };
  status: SignalStatus;
  lastPrice: string;
  candidate: { index: number; price: string; kind: "high" | "low"; confirmed: boolean } | null;
  confirmed: Array<{ index: number; price: string; kind: "high" | "low"; confirmed: boolean }>;
  execution: {
    entry: string;
    stopLoss: string;
    takeProfit1: string;
    takeProfit2: string;
    atr: string;
    riskReward1: number;
    riskReward2: number;
  } | null;
  updatedAt: number;
}

export interface HydratedSnapshot {
  signals: HydratedSignal[];
  candles: Record<string, ChartModel["candles"]>;
  statuses: Array<{
    exchange: string;
    connected: boolean;
    streams: number;
    lastHeartbeat: number;
    reconnects: number;
  }>;
  universe: Array<{ symbol: string; exchange: string }>;
}

const STATUS_PRIORITY: Record<SignalStatus, number> = {
  bullish_breakout_confirmed: 0,
  wait_for_breakout: 1,
  swing_low_forming: 2,
  scanning: 3,
};

export class ScannerApp {
  private search = "";
  private timeframe: Timeframe = "1h";
  private deviation = 0.03;
  private scoreFilter = 80;
  private selected: string | null = null;
  private snapshot: HydratedSnapshot | null = null;
  private readonly charts = new Map<string, GlassChart>();
  private readonly worker: Worker;
  private pairLimit = 28;

  constructor(private readonly root: HTMLElement) {
    this.worker = new Worker(new URL("../workers/scanner.worker.ts", import.meta.url), {
      type: "module",
    });
    this.worker.onmessage = (event: MessageEvent<{ type: string; payload?: HydratedSnapshot }>) => {
      if (event.data.type === "snapshot" && event.data.payload) {
        this.snapshot = event.data.payload;
        this.render();
      }
    };
    this.mountShell();
    this.start();
  }

  private start(): void {
    this.worker.postMessage({
      type: "start",
      timeframe: this.timeframe,
      deviation: this.deviation,
      pairLimit: this.pairLimit,
    });
  }

  private restart(): void {
    this.worker.postMessage({ type: "stop" });
    this.start();
  }

  private mountShell(): void {
    this.root.innerHTML = `
      <div class="app-container">
        <div class="brand-bar">
          <a class="brand" href="https://zigzagscan.com/">
            <span class="brand-mark" aria-hidden="true"></span>
            <span>ZigZag Scan</span>
            <small>zigzagscan.com</small>
          </a>
          <p>Non-repainting swing scanner for live crypto markets.</p>
        </div>
        <header class="control-header neumorphic-card">
          <input class="search-input" type="search" placeholder="Search Crypto (e.g., BTC, ETH)..." />
          <div class="timeframe-selector" data-role="timeframes"></div>
          <div class="stepper" data-role="deviation">
            <span>Deviation</span>
            <button data-delta="-0.005" type="button">−</button>
            <strong>3.0%</strong>
            <button data-delta="0.005" type="button">+</button>
          </div>
          <button class="filter-chip active" data-role="filter" type="button">Filter: S ≥ 80</button>
        </header>
        <div class="layout">
          <main class="scanner-feed" data-role="feed"></main>
          <aside class="side-panel">
            <h3>Pipeline</h3>
            <div class="stat-grid" data-role="stats"></div>
            <p class="footer-note">
              Confirmed ZigZag nodes are locked after a D% reversal and a 3-bar close break.
              Candidates may migrate; locked pivots never repaint.
            </p>
          </aside>
        </div>
      </div>
    `;

    const search = this.root.querySelector<HTMLInputElement>(".search-input");
    search?.addEventListener("input", () => {
      this.search = search.value.trim().toUpperCase();
      this.render();
    });

    this.root.querySelector('[data-role="deviation"]')?.addEventListener("click", (event) => {
      const target = event.target as HTMLElement;
      const delta = Number(target.dataset.delta);
      if (!delta) return;
      this.deviation = Math.min(0.12, Math.max(0.01, this.deviation + delta));
      this.restart();
      this.render();
    });

    this.root.querySelector('[data-role="filter"]')?.addEventListener("click", (event) => {
      const button = event.currentTarget as HTMLButtonElement;
      this.scoreFilter = this.scoreFilter === 80 ? 0 : 80;
      button.classList.toggle("active", this.scoreFilter === 80);
      button.textContent = this.scoreFilter === 80 ? "Filter: S ≥ 80" : "Filter: All scores";
      this.render();
    });
  }

  private visibleSignals(): HydratedSignal[] {
    const rows = this.snapshot?.signals ?? [];
    return rows
      .filter((row) => row.score >= this.scoreFilter)
      .filter((row) => !this.search || row.symbol.includes(this.search))
      .sort((a, b) => {
        const status = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
        if (status !== 0) return status;
        return b.score - a.score;
      });
  }

  private render(): void {
    this.renderTimeframes();
    this.renderStats();
    const deviation = this.root.querySelector('[data-role="deviation"] strong');
    if (deviation) deviation.textContent = `${(this.deviation * 100).toFixed(1)}%`;

    const feed = this.root.querySelector<HTMLElement>('[data-role="feed"]');
    if (!feed) return;
    const rows = this.visibleSignals();
    if (rows.length === 0) {
      feed.innerHTML = `<article class="signal-card empty-state">No pairs match the current confluence filter.</article>`;
      return;
    }

    if (!this.selected) this.selected = pairKey(rows[0]!.exchange, rows[0]!.symbol, rows[0]!.timeframe);
    const existing = new Set([...feed.children].map((node) => (node as HTMLElement).dataset.flipId));
    for (const signal of rows) {
      const id = pairKey(signal.exchange, signal.symbol, signal.timeframe);
      if (!existing.has(id)) feed.appendChild(this.createCard(signal));
      this.updateCard(feed, signal);
    }
    for (const node of [...feed.children] as HTMLElement[]) {
      if (node.dataset.flipId && !rows.some((row) => pairKey(row.exchange, row.symbol, row.timeframe) === node.dataset.flipId)) {
        this.charts.get(node.dataset.flipId)?.destroy();
        this.charts.delete(node.dataset.flipId);
        node.remove();
      }
    }
    flipReorder(
      feed,
      rows.map((row) => pairKey(row.exchange, row.symbol, row.timeframe)),
    );
  }

  private renderTimeframes(): void {
    const host = this.root.querySelector('[data-role="timeframes"]');
    if (!host) return;
    const frames: Timeframe[] = ["15m", "1h", "4h"];
    host.innerHTML = frames
      .map(
        (tf) =>
          `<button class="tf-btn${tf === this.timeframe ? " active" : ""}" data-tf="${tf}" type="button">${tf === "1h" ? "1H" : tf === "4h" ? "4H" : tf}</button>`,
      )
      .join("");
    host.querySelectorAll<HTMLButtonElement>("[data-tf]").forEach((button) => {
      button.addEventListener("click", () => {
        this.timeframe = button.dataset.tf as Timeframe;
        this.selected = null;
        this.restart();
      });
    });
  }

  private renderStats(): void {
    const host = this.root.querySelector('[data-role="stats"]');
    if (!host || !this.snapshot) {
      if (host) host.innerHTML = `<div class="stat">Status <strong>connecting…</strong></div>`;
      return;
    }
    const live = this.snapshot.statuses.some((s) => s.connected);
    const confirmed = this.snapshot.signals.filter((s) => s.status === "bullish_breakout_confirmed").length;
    host.innerHTML = `
      <div class="stat">Feed <strong><i class="live-dot ${live ? "on" : ""}"></i> ${live ? "Live multiplex" : "Demo replay"}</strong></div>
      <div class="stat">Universe <strong>${this.snapshot.signals.length} pairs</strong></div>
      <div class="stat">Breakouts S≥80 <strong>${confirmed}</strong></div>
      <div class="stat">Timeframe <strong>${this.timeframe}</strong></div>
      <div class="stat">Deviation D <strong>${(this.deviation * 100).toFixed(1)}%</strong></div>
    `;
  }

  private createCard(signal: HydratedSignal): HTMLElement {
    const id = pairKey(signal.exchange, signal.symbol, signal.timeframe);
    const article = document.createElement("article");
    article.className = "signal-card";
    article.dataset.flipId = id;
    article.innerHTML = `
      <header class="card-header">
        <div class="symbol-info">
          <h2></h2>
          <small class="exchange-label"></small>
          <span class="status-tag"></span>
        </div>
        <div class="score-badge">
          <svg class="score-ring" viewBox="0 0 36 36">
            <path class="ring-bg" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
            <path class="ring-stroke" stroke-dasharray="0, 100" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
          </svg>
          <span class="score-text">0%</span>
        </div>
      </header>
      <div class="vector-row">
        <div class="entry"><span>BUY ENTRY</span><strong></strong></div>
        <div class="sl"><span>SL</span><strong></strong></div>
        <div class="tp"><span>TP1</span><strong></strong></div>
        <div class="tp"><span>TP2</span><strong></strong></div>
      </div>
      <div class="chart-host"></div>
      <div class="breakdown"></div>
    `;
    article.addEventListener("click", () => {
      this.selected = id;
      this.render();
    });
    return article;
  }

  private updateCard(feed: HTMLElement, signal: HydratedSignal): void {
    const id = pairKey(signal.exchange, signal.symbol, signal.timeframe);
    const card = feed.querySelector<HTMLElement>(`[data-flip-id="${id}"]`);
    if (!card) return;
    card.classList.toggle("glass-panel-active", this.selected === id || signal.status === "bullish_breakout_confirmed");
    card.querySelector("h2")!.textContent = formatSymbol(signal.symbol);
    card.querySelector(".exchange-label")!.textContent = signal.exchange;
    const tag = card.querySelector(".status-tag")!;
    tag.className = `status-tag ${statusClass(signal.status)}`;
    tag.textContent = statusLabel(signal.status);
    card.querySelector(".score-text")!.textContent = `${signal.score}%`;
    card.querySelector(".ring-stroke")!.setAttribute("stroke-dasharray", `${signal.score}, 100`);
    const exec = signal.execution;
    const values = card.querySelectorAll(".vector-row strong");
    values[0]!.textContent = exec ? `$${formatUsd(exec.entry)}` : "—";
    values[1]!.textContent = exec ? `$${formatUsd(exec.stopLoss)}` : "—";
    values[2]!.textContent = exec ? `$${formatUsd(exec.takeProfit1)}` : "—";
    values[3]!.textContent = exec ? `$${formatUsd(exec.takeProfit2)}` : "—";
    card.querySelector(".breakdown")!.innerHTML = `
      <div><b>Structure 35%</b>${Math.round(signal.breakdown.structure)}</div>
      <div><b>RSI Div 25%</b>${Math.round(signal.breakdown.rsi)}</div>
      <div><b>Volume 20%</b>${Math.round(signal.breakdown.volume)}</div>
      <div><b>EMA 20%</b>${Math.round(signal.breakdown.ema)}</div>
    `;

    const host = card.querySelector<HTMLElement>(".chart-host");
    if (!host) return;
    let chart = this.charts.get(id);
    if (!chart) {
      chart = new GlassChart();
      this.charts.set(id, chart);
      void chart.mount(host);
    }
    const candles = this.snapshot?.candles[id] ?? [];
    chart.setModel({
      candles,
      confirmed: signal.confirmed,
      candidate: signal.candidate,
    });
  }
}
