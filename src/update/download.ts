import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";

export interface DownloadProgress {
  bytesWritten: number;
  expectedSize?: number;
}

export interface DownloadAssetOptions {
  /** Expected final size in bytes; verified before and after transfer. */
  expectedSize?: number;
  /** Extra request headers (User-Agent is always set). */
  headers?: Record<string, string>;
  /** Optional abort signal for cancellation/timeouts. */
  signal?: AbortSignal;
  /** Called periodically as bytes are written. */
  onProgress?: (progress: DownloadProgress) => void;
}

/**
 * Downloads an asset to `dest` atomically: stream to `dest.part`, fsync, rename.
 * On any failure, the partial file is removed and the error is rethrown.
 */
export async function downloadAsset(
  url: string,
  dest: string,
  options: DownloadAssetOptions = {},
): Promise<void> {
  await fs.mkdir(path.dirname(dest), { recursive: true });

  const partPath = `${dest}.part`;
  await fs.rm(partPath, { force: true });
  await fs.rm(dest, { force: true });

  const res = await fetch(url, {
    headers: {
      "User-Agent": "nametag-hello-updater",
      ...options.headers,
    },
    redirect: "follow",
    signal: options.signal,
  });

  if (!res.ok) {
    throw new Error(`Download failed: ${res.status} ${res.statusText} (${url})`);
  }
  if (!res.body) {
    throw new Error(`Download failed: response body missing (${url})`);
  }

  const contentLength = parseContentLength(res.headers.get("content-length"));
  if (
    options.expectedSize !== undefined &&
    contentLength !== undefined &&
    contentLength !== options.expectedSize
  ) {
    throw new Error(
      `Download size mismatch before transfer: expected ${options.expectedSize}, got ${contentLength} (${url})`,
    );
  }

  let bytesWritten = 0;
  let lastProgressAt = 0;
  const emitProgress = (force = false) => {
    if (!options.onProgress) return;
    const now = Date.now();
    if (force || now - lastProgressAt >= 100) {
      lastProgressAt = now;
      options.onProgress({ bytesWritten, expectedSize: options.expectedSize });
    }
  };

  emitProgress(true);

  const byteCounter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytesWritten += chunk.length;
      if (options.expectedSize !== undefined && bytesWritten > options.expectedSize) {
        callback(
          new Error(
            `Download exceeded expected size: expected ${options.expectedSize}, got more than ${bytesWritten} (${url})`,
          ),
        );
        return;
      }
      emitProgress();
      callback(null, chunk);
    },
  });

  try {
    const body = Readable.fromWeb(res.body as NodeReadableStream<Uint8Array>);
    const out = createWriteStream(partPath, { flags: "wx" });

    await pipeline(body, byteCounter, out);
    await fsyncFile(partPath);

    if (options.expectedSize !== undefined && bytesWritten !== options.expectedSize) {
      throw new Error(
        `Download size mismatch after transfer: expected ${options.expectedSize}, got ${bytesWritten} (${url})`,
      );
    }

    emitProgress(true);
    await fs.rename(partPath, dest);
  } catch (err) {
    await fs.rm(partPath, { force: true });
    throw err;
  }
}

async function fsyncFile(filePath: string): Promise<void> {
  const handle = await fs.open(filePath, "r+");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

function parseContentLength(value: string | null): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : undefined;
}
