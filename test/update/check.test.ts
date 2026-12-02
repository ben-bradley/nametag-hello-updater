import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { generateKeyPairSync, sign } from "node:crypto";
import { checkForUpdate } from "../../src/update/check.js";

describe("checkForUpdate manifest signature verification", () => {
  const originalFetch = globalThis.fetch;
  const originalManifestUrl = process.env.NAMETAG_UPDATE_MANIFEST_URL;
  const originalRepo = process.env.NAMETAG_UPDATE_REPO;
  const originalPublicKey = process.env.NAMETAG_MANIFEST_PUBLIC_KEY_PEM;

  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const publicKeyPem = publicKey.export({ type: "spki", format: "pem" }).toString();

  const manifest = {
    schemaVersion: 1,
    version: "1.1.0",
    channel: "stable",
    releasedAt: "2026-12-01T00:00:00Z",
    notes: "Test release",
    assets: [
      {
        os: process.platform,
        arch: process.arch,
        url: "https://example.test/asset.bin",
        sha256: "a".repeat(64),
        size: 123,
      },
    ],
  };
  const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2) + "\n", "utf8");
  const signature = sign(null, manifestBytes, privateKey).toString("base64");

  beforeEach(() => {
    process.env.NAMETAG_MANIFEST_PUBLIC_KEY_PEM = publicKeyPem;
    delete process.env.NAMETAG_UPDATE_MANIFEST_URL;
    delete process.env.NAMETAG_UPDATE_REPO;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    restoreEnv("NAMETAG_UPDATE_MANIFEST_URL", originalManifestUrl);
    restoreEnv("NAMETAG_UPDATE_REPO", originalRepo);
    restoreEnv("NAMETAG_MANIFEST_PUBLIC_KEY_PEM", originalPublicKey);
    jest.restoreAllMocks();
  });

  it("accepts a valid signed manifest from manifest URL override", async () => {
    process.env.NAMETAG_UPDATE_MANIFEST_URL = "https://example.test/manifest.json";
    globalThis.fetch = jest.fn(async (url: string | URL | Request) => {
      const href = String(url);
      if (href === "https://example.test/manifest.json") {
        return new Response(manifestBytes, { status: 200 });
      }
      if (href === "https://example.test/manifest.json.sig") {
        return new Response(signature, { status: 200 });
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    const result = await checkForUpdate("1.0.0");

    expect(result.updateAvailable).toBe(true);
    expect(result.manifest?.version).toBe("1.1.0");
    expect(result.asset?.url).toBe("https://example.test/asset.bin");
  });

  it("rejects an override manifest with a bad signature", async () => {
    process.env.NAMETAG_UPDATE_MANIFEST_URL = "https://example.test/manifest.json";
    globalThis.fetch = jest.fn(async (url: string | URL | Request) => {
      const href = String(url);
      if (href === "https://example.test/manifest.json") {
        return new Response(manifestBytes, { status: 200 });
      }
      if (href === "https://example.test/manifest.json.sig") {
        return new Response(Buffer.alloc(64, 1).toString("base64"), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    await expect(checkForUpdate("1.0.0")).rejects.toThrow("Manifest signature verification failed");
  });

  it("rejects an override manifest when signature is missing", async () => {
    process.env.NAMETAG_UPDATE_MANIFEST_URL = "https://example.test/manifest.json";
    globalThis.fetch = jest.fn(async (url: string | URL | Request) => {
      const href = String(url);
      if (href === "https://example.test/manifest.json") {
        return new Response(manifestBytes, { status: 200 });
      }
      if (href === "https://example.test/manifest.json.sig") {
        return new Response("missing", { status: 404 });
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    await expect(checkForUpdate("1.0.0")).rejects.toThrow("Download failed: 404");
  });

  it("accepts a valid signed manifest from GitHub releases", async () => {
    process.env.NAMETAG_UPDATE_REPO = "owner/repo";
    globalThis.fetch = jest.fn(async (url: string | URL | Request) => {
      const href = String(url);
      if (href === "https://api.github.com/repos/owner/repo/releases/latest") {
        return new Response(
          JSON.stringify({
            assets: [
              { name: "manifest.json", browser_download_url: "https://example.test/manifest.json" },
              { name: "manifest.json.sig", browser_download_url: "https://example.test/manifest.json.sig" },
            ],
          }),
          { status: 200 },
        );
      }
      if (href === "https://example.test/manifest.json") {
        return new Response(manifestBytes, { status: 200 });
      }
      if (href === "https://example.test/manifest.json.sig") {
        return new Response(signature, { status: 200 });
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    const result = await checkForUpdate("1.0.0");

    expect(result.updateAvailable).toBe(true);
    expect(result.manifest?.version).toBe("1.1.0");
  });

  it("rejects GitHub releases missing manifest.json.sig", async () => {
    process.env.NAMETAG_UPDATE_REPO = "owner/repo";
    globalThis.fetch = jest.fn(async (url: string | URL | Request) => {
      const href = String(url);
      if (href === "https://api.github.com/repos/owner/repo/releases/latest") {
        return new Response(
          JSON.stringify({
            assets: [{ name: "manifest.json", browser_download_url: "https://example.test/manifest.json" }],
          }),
          { status: 200 },
        );
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    await expect(checkForUpdate("1.0.0")).rejects.toThrow("Latest release missing manifest.json.sig");
  });

  it("rejects manifests signed with an unknown keyId", async () => {
    delete process.env.NAMETAG_MANIFEST_PUBLIC_KEY_PEM;
    process.env.NAMETAG_UPDATE_MANIFEST_URL = "https://example.test/manifest.json";
    const unknownKeyManifest = { ...manifest, keyId: "unknown-key" };
    const unknownManifestBytes = Buffer.from(JSON.stringify(unknownKeyManifest, null, 2) + "\n", "utf8");
    const unknownSignature = sign(null, unknownManifestBytes, privateKey).toString("base64");

    globalThis.fetch = jest.fn(async (url: string | URL | Request) => {
      const href = String(url);
      if (href === "https://example.test/manifest.json") {
        return new Response(unknownManifestBytes, { status: 200 });
      }
      if (href === "https://example.test/manifest.json.sig") {
        return new Response(unknownSignature, { status: 200 });
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    await expect(checkForUpdate("1.0.0")).rejects.toThrow("Unknown manifest signing key id: unknown-key");
  });
});

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
