import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ReadableStream } from "node:stream/web";
import { downloadAsset, type DownloadProgress } from "../../src/update/download.js";

describe("downloadAsset", () => {
  let tempDir: string;
  let dest: string;
  let originalFetch: typeof globalThis.fetch;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "nametag-download-"));
    dest = path.join(tempDir, "nested", "asset.bin");
    originalFetch = globalThis.fetch;
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    await fs.rm(tempDir, { recursive: true, force: true });
    jest.restoreAllMocks();
  });

  it("downloads an asset to dest and removes the .part file", async () => {
    const payload = Buffer.from("hello world");
    mockFetchOk(payload);

    await downloadAsset("https://example.test/asset.bin", dest, {
      expectedSize: payload.length,
    });

    await expect(fs.readFile(dest)).resolves.toEqual(payload);
    await expect(fs.stat(`${dest}.part`)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("reports progress including final completion", async () => {
    const payload = Buffer.alloc(300_000, 1);
    mockFetchOk(payload, { chunkSize: 64 * 1024 });
    const events: DownloadProgress[] = [];

    await downloadAsset("https://example.test/asset.bin", dest, {
      expectedSize: payload.length,
      onProgress: (progress) => events.push({ ...progress }),
    });

    expect(events.length).toBeGreaterThan(1);
    expect(events[0]).toEqual({ bytesWritten: 0, expectedSize: payload.length });
    expect(events[events.length - 1]).toEqual({
      bytesWritten: payload.length,
      expectedSize: payload.length,
    });
    for (const event of events) {
      expect(event.bytesWritten).toBeGreaterThanOrEqual(0);
      expect(event.bytesWritten).toBeLessThanOrEqual(payload.length);
    }
  });

  it("throws on non-ok HTTP responses and leaves no files behind", async () => {
    globalThis.fetch = jest.fn(async () => new Response("nope", { status: 404, statusText: "Not Found" })) as unknown as typeof fetch;

    await expect(downloadAsset("https://example.test/missing.bin", dest)).rejects.toThrow(
      "Download failed: 404 Not Found",
    );

    await expect(fs.stat(dest)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(fs.stat(`${dest}.part`)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("throws when Content-Length mismatches expectedSize before transfer", async () => {
    const payload = Buffer.from("short");
    globalThis.fetch = jest.fn(async () =>
      new Response(toWebStream(payload), {
        status: 200,
        headers: { "content-length": String(payload.length) },
      }),
    ) as unknown as typeof fetch;

    await expect(
      downloadAsset("https://example.test/asset.bin", dest, { expectedSize: payload.length + 10 }),
    ).rejects.toThrow("Download size mismatch before transfer");

    await expect(fs.stat(dest)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(fs.stat(`${dest}.part`)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("throws when actual bytes exceed expectedSize during transfer", async () => {
    const payload = Buffer.from("this is longer than expected");
    mockFetchOk(payload);

    await expect(
      downloadAsset("https://example.test/asset.bin", dest, { expectedSize: 4 }),
    ).rejects.toThrow("Download exceeded expected size");

    await expect(fs.stat(dest)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(fs.stat(`${dest}.part`)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("throws when actual bytes are fewer than expectedSize after transfer", async () => {
    const payload = Buffer.from("short");
    mockFetchOk(payload);

    await expect(
      downloadAsset("https://example.test/asset.bin", dest, { expectedSize: 999 }),
    ).rejects.toThrow("Download size mismatch after transfer");

    await expect(fs.stat(dest)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(fs.stat(`${dest}.part`)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("throws when response body is missing", async () => {
    globalThis.fetch = jest.fn(async () => new Response(null, { status: 200 })) as unknown as typeof fetch;
    // Force body to null for the test; Response(null) gives an empty body in some runtimes.
    (globalThis.fetch as jest.Mock).mockImplementationOnce(async () => ({ ok: true, status: 200, statusText: "OK", headers: new Headers(), body: null }));

    await expect(downloadAsset("https://example.test/asset.bin", dest)).rejects.toThrow(
      "response body missing",
    );
  });
});

function mockFetchOk(payload: Buffer, options?: { chunkSize?: number }): void {
  globalThis.fetch = jest.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    expect(init?.redirect).toBe("follow");
    const headers = new Headers(init?.headers);
    expect(headers.get("User-Agent")).toBe("nametag-hello-updater");
    return new Response(toWebStream(payload, options?.chunkSize), { status: 200 });
  }) as unknown as typeof fetch;
}

function toWebStream(payload: Buffer, chunkSize = 16 * 1024): ReadableStream<Uint8Array> {
  let offset = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= payload.length) {
        controller.close();
        return;
      }
      const end = Math.min(offset + chunkSize, payload.length);
      controller.enqueue(new Uint8Array(payload.subarray(offset, end)));
      offset = end;
    },
  });
}
