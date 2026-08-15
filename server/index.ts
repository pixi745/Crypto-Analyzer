import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { WebSocketServer } from "ws";
import { DEFAULT_SCANNER } from "../src/engine/types.ts";
import { IngestionPipeline, serializeSnapshot } from "../src/ingest/pipeline.ts";

const PORT = Number(process.env.PORT ?? 8787);
const TIMEFRAME = (process.env.TIMEFRAME ?? "1h") as "1m" | "5m" | "15m" | "1h" | "4h";
const PAIR_LIMIT = Number(process.env.PAIR_LIMIT ?? 36);
const DIST = join(process.cwd(), "dist");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

const pipeline = new IngestionPipeline();
const httpServer = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
  if (url.pathname === "/api/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, signals: pipeline.snapshot().signals.length }));
    return;
  }
  if (url.pathname === "/api/snapshot") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(serializeSnapshot(pipeline.snapshot())));
    return;
  }

  const filePath = url.pathname === "/" ? join(DIST, "index.html") : join(DIST, url.pathname);
  try {
    const body = await readFile(filePath);
    res.writeHead(200, { "content-type": MIME[extname(filePath)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    try {
      const fallback = await readFile(join(DIST, "index.html"));
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(fallback);
    } catch {
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
      res.end("Crypto Analyzer API is running. Build the UI with `npm run build` or use `npm run dev`.");
    }
  }
});

const wss = new WebSocketServer({ server: httpServer, path: "/ws" });
const broadcast = () => {
  const payload = JSON.stringify({ type: "snapshot", payload: serializeSnapshot(pipeline.snapshot()) });
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(payload);
  }
};

wss.on("connection", (socket) => {
  socket.send(JSON.stringify({ type: "snapshot", payload: serializeSnapshot(pipeline.snapshot()) }));
});

httpServer.listen(PORT, "0.0.0.0", async () => {
  console.log(`Crypto Analyzer listening on http://0.0.0.0:${PORT}`);
  try {
    await pipeline.start({
      timeframe: TIMEFRAME,
      pairLimit: PAIR_LIMIT,
      config: DEFAULT_SCANNER,
      exchanges: ["binance", "bybit"],
    });
    setInterval(broadcast, 1000);
    console.log(`Ingestion pipeline live · ${pipeline.snapshot().signals.length} pairs`);
  } catch (error) {
    console.error("Pipeline failed to start", error);
  }
});
