import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";

function readArg(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

const port = Number(readArg("--port") ?? process.env.PORT ?? 8787);
const host = readArg("--host") ?? process.env.HOST ?? "127.0.0.1";
const dirArg = readArg("--dir") ?? "fixtures/dev-release";
const rootDir = path.resolve(process.cwd(), dirArg);
const throttleBps = Number(readArg("--throttle-bps") ?? process.env.THROTTLE_BPS ?? 0);

if (!Number.isInteger(port) || port <= 0) {
  throw new Error(`Invalid --port: ${port}`);
}

const mimeTypes: Record<string, string> = {
  ".json": "application/json; charset=utf-8",
  ".zip": "application/zip",
  ".tar": "application/x-tar",
  ".gz": "application/gzip",
  ".tgz": "application/gzip",
  ".txt": "text/plain; charset=utf-8",
  ".sig": "application/octet-stream",
};

const server = http.createServer((req, res) => {
  try {
    const requestUrl = new URL(req.url ?? "/", `http://${host}:${port}`);
    const pathname = decodeURIComponent(requestUrl.pathname);
    const safePath = path.normalize(pathname).replace(/^([/\\])+/, "");
    const filePath = path.resolve(rootDir, safePath);

    if (!filePath.startsWith(rootDir)) {
      res.writeHead(403).end("Forbidden");
      return;
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404).end("Not found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = mimeTypes[ext] ?? "application/octet-stream";
    const stat = fs.statSync(filePath);
    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": stat.size,
      "Cache-Control": "no-store",
    });

    if (!Number.isFinite(throttleBps) || throttleBps <= 0) {
      fs.createReadStream(filePath).pipe(res);
      console.log(`${req.method ?? "GET"} ${pathname} -> 200`);
      return;
    }

    const stream = fs.createReadStream(filePath, { highWaterMark: 64 * 1024 });
    let bytesSent = 0;
    const startedAt = Date.now();

    stream.on("data", (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytesSent += buf.length;
      res.write(buf);

      const elapsedMs = Date.now() - startedAt;
      const expectedMs = (bytesSent / throttleBps) * 1000;
      const sleepMs = expectedMs - elapsedMs;
      if (sleepMs > 10) {
        stream.pause();
        setTimeout(() => stream.resume(), sleepMs);
      }
    });

    stream.on("end", () => {
      res.end();
      console.log(`${req.method ?? "GET"} ${pathname} -> 200 (throttled ${throttleBps} B/s)`);
    });

    stream.on("error", (err) => {
      res.destroy(err);
      console.error(`${req.method ?? "GET"} ${pathname} -> stream error`, err.message);
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.writeHead(500).end(message);
    console.error(`${req.method ?? "GET"} ${req.url ?? "/"} -> 500`, message);
  }
});

server.listen(port, host, () => {
  console.log(`Dev update server serving ${rootDir}`);
  console.log(`Listening on http://${host}:${port}`);
  console.log(`Manifest URL: http://${host}:${port}/manifest.json`);
});

// Allow direct execution via tsx.
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (!isMain) {
  // no-op when imported
}
