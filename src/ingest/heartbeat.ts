import { DEFAULT_RECONNECT, type ReconnectOptions } from "./types.ts";

export function nextBackoff(attempt: number, options: ReconnectOptions = DEFAULT_RECONNECT): number {
  const raw = options.initialMs * options.factor ** attempt;
  const capped = Math.min(options.maxMs, raw);
  const jitter = capped * (0.2 * Math.random());
  return Math.round(capped - jitter);
}

export class Heartbeat {
  private timer: ReturnType<typeof setInterval> | null = null;
  lastPong = Date.now();

  constructor(
    private readonly ping: () => void,
    private readonly intervalMs = 20_000,
    private readonly timeoutMs = 60_000,
    private readonly onTimeout?: () => void,
  ) {}

  start(): void {
    this.stop();
    this.lastPong = Date.now();
    this.timer = setInterval(() => {
      if (Date.now() - this.lastPong > this.timeoutMs) {
        this.onTimeout?.();
        return;
      }
      this.ping();
    }, this.intervalMs);
  }

  pong(): void {
    this.lastPong = Date.now();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

export async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index]!, index);
    }
  });
  await Promise.all(runners);
  return results;
}
