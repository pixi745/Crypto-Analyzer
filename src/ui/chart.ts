import * as PIXI from "pixi.js";
import { fromFixed } from "../engine/fixed-point.ts";
import type { Candle, Pivot } from "../engine/types.ts";

export interface ChartModel {
  candles: Array<{
    openTime: number;
    open: string;
    high: string;
    low: string;
    close: string;
    volume: string;
    closed: boolean;
  }>;
  confirmed: Array<{ index: number; price: string; kind: "high" | "low"; confirmed: boolean }>;
  candidate: { index: number; price: string; kind: "high" | "low"; confirmed: boolean } | null;
}

const EMERALD = 0x10d99a;
const CRIMSON = 0xff4d6d;
const WICK = 0x8b93a7;
const UP = 0x2ee6a6;
const DOWN = 0xff5d7a;

export class GlassChart {
  private app: PIXI.Application | null = null;
  private candlesGfx = new PIXI.Graphics();
  private zigzagGfx = new PIXI.Graphics();
  private nodes = new PIXI.Container();
  private model: ChartModel | null = null;
  private pulse = 0;

  async mount(host: HTMLElement): Promise<void> {
    this.destroy();
    const app = new PIXI.Application({
      resizeTo: host,
      backgroundAlpha: 0,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });
    host.appendChild(app.view as HTMLCanvasElement);
    app.stage.addChild(this.candlesGfx, this.zigzagGfx, this.nodes);
    app.ticker.maxFPS = 60;
    app.ticker.add((delta) => {
      this.pulse += delta * 0.08;
      this.drawNodes();
    });
    this.app = app;
    if (this.model) this.draw();
  }

  setModel(model: ChartModel): void {
    this.model = model;
    this.draw();
  }

  destroy(): void {
    this.app?.destroy(true, { children: true });
    this.app = null;
    this.candlesGfx = new PIXI.Graphics();
    this.zigzagGfx = new PIXI.Graphics();
    this.nodes = new PIXI.Container();
  }

  private draw(): void {
    if (!this.app || !this.model) return;
    const width = this.app.renderer.width / this.app.renderer.resolution;
    const height = this.app.renderer.height / this.app.renderer.resolution;
    const bars = this.model.candles.slice(-120).map((c) => ({
      open: Number(c.open) / 1e8,
      high: Number(c.high) / 1e8,
      low: Number(c.low) / 1e8,
      close: Number(c.close) / 1e8,
    }));
    if (bars.length === 0) return;

    const pad = 18;
    const min = Math.min(...bars.map((b) => b.low));
    const max = Math.max(...bars.map((b) => b.high));
    const span = Math.max(max - min, 1e-9);
    const slot = (width - pad * 2) / bars.length;
    const xOf = (i: number) => pad + i * slot + slot / 2;
    const yOf = (price: number) => pad + (1 - (price - min) / span) * (height - pad * 2);

    this.candlesGfx.clear();
    for (let i = 0; i < bars.length; i += 1) {
      const bar = bars[i]!;
      const x = xOf(i);
      const color = bar.close >= bar.open ? UP : DOWN;
      this.candlesGfx.lineStyle(1.2, WICK, 0.7);
      this.candlesGfx.moveTo(x, yOf(bar.high));
      this.candlesGfx.lineTo(x, yOf(bar.low));
      const top = yOf(Math.max(bar.open, bar.close));
      const bottom = yOf(Math.min(bar.open, bar.close));
      const bodyH = Math.max(2, bottom - top);
      this.candlesGfx.beginFill(color, 0.85);
      this.candlesGfx.drawRoundedRect(x - Math.max(1.5, slot * 0.28), top, Math.max(3, slot * 0.56), bodyH, 2);
      this.candlesGfx.endFill();
    }

    const offset = Math.max(0, this.model.candles.length - bars.length);
    const points: Array<{ x: number; y: number; kind: "high" | "low"; pending?: boolean }> = [];
    for (const pivot of this.model.confirmed) {
      const i = pivot.index - offset;
      if (i < 0 || i >= bars.length) continue;
      points.push({ x: xOf(i), y: yOf(Number(pivot.price) / 1e8), kind: pivot.kind });
    }
    if (this.model.candidate) {
      const i = this.model.candidate.index - offset;
      if (i >= 0 && i < bars.length) {
        points.push({
          x: xOf(i),
          y: yOf(Number(this.model.candidate.price) / 1e8),
          kind: this.model.candidate.kind,
          pending: true,
        });
      }
    }

    this.zigzagGfx.clear();
    if (points.length >= 2) {
      const glowPasses = [
        { width: 10, alpha: 0.08 },
        { width: 5, alpha: 0.22 },
        { width: 2, alpha: 0.95 },
      ];
      for (const pass of glowPasses) {
        for (let i = 1; i < points.length; i += 1) {
          const from = points[i - 1]!;
          const to = points[i]!;
          const color = to.kind === "low" ? EMERALD : CRIMSON;
          this.zigzagGfx.lineStyle(pass.width, color, pass.alpha);
          this.zigzagGfx.moveTo(from.x, from.y);
          this.zigzagGfx.lineTo(to.x, to.y);
        }
      }
    }
    this.nodes.removeChildren();
    for (const point of points) {
      const node = new PIXI.Graphics();
      node.position.set(point.x, point.y);
      (node as PIXI.Graphics & { kind: string; pending?: boolean }).kind = point.kind;
      (node as PIXI.Graphics & { pending?: boolean }).pending = point.pending;
      this.nodes.addChild(node);
    }
    this.drawNodes();
    void fromFixed;
  }

  private drawNodes(): void {
    const scale = 1 + Math.sin(this.pulse) * 0.18;
    for (const child of this.nodes.children) {
      const node = child as PIXI.Graphics & { kind?: string; pending?: boolean };
      node.clear();
      const color = node.kind === "low" ? EMERALD : CRIMSON;
      const alpha = node.pending ? 0.45 : 0.28;
      node.beginFill(color, alpha);
      node.drawCircle(0, 0, 10 * scale);
      node.endFill();
      node.beginFill(color, 0.95);
      node.drawCircle(0, 0, 3.4);
      node.endFill();
    }
  }
}
