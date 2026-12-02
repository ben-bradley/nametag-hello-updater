import semver from "semver";
import { parseManifest, type Manifest, type ReleaseAsset } from "../release/manifest.js";
import { verifyManifestSignature } from "../release/signature.js";
import { getTrustedManifestPublicKeyPem } from "../release/trusted-keys.js";
import { getManifestUrlOverride, getUpdateRepo } from "./config.js";
import { logger } from "../shared/logger.js";

export interface CheckResult {
  updateAvailable: boolean;
  manifest?: Manifest;
  asset?: ReleaseAsset;
}

export async function checkForUpdate(currentVersion: string): Promise<CheckResult> {
  const manifest = await fetchLatestManifest();
  const asset = selectAsset(manifest, process.platform, process.arch);

  if (!asset) {
    logger.warn("no release asset for platform", {
      platform: process.platform,
      arch: process.arch,
    });
    return { updateAvailable: false, manifest };
  }

  return {
    updateAvailable: semver.gt(manifest.version, currentVersion),
    manifest,
    asset,
  };
}

async function fetchLatestManifest(): Promise<Manifest> {
  const manifestUrlOverride = getManifestUrlOverride();
  if (manifestUrlOverride) {
    logger.info("using manifest URL override", { manifestUrl: manifestUrlOverride });
    const manifestBytes = await fetchBytes(manifestUrlOverride);
    const signature = await fetchText(`${manifestUrlOverride}.sig`);
    return verifyAndParseManifest(manifestBytes, signature);
  }

  const repo = getUpdateRepo();
  const url = `https://api.github.com/repos/${repo}/releases/latest`;

  const res = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "nametag-hello-updater",
    },
  });
  if (!res.ok) throw new Error(`GitHub releases check failed: ${res.status}`);

  const release = (await res.json()) as {
    assets?: Array<{ name: string; browser_download_url: string }>;
  };

  const manifestAsset = release.assets?.find((a) => a.name === "manifest.json");
  if (!manifestAsset) throw new Error("Latest release missing manifest.json");
  const signatureAsset = release.assets?.find((a) => a.name === "manifest.json.sig");
  if (!signatureAsset) throw new Error("Latest release missing manifest.json.sig");

  const manifestBytes = await fetchBytes(manifestAsset.browser_download_url);
  const signature = await fetchText(signatureAsset.browser_download_url);
  return verifyAndParseManifest(manifestBytes, signature);
}

function verifyAndParseManifest(manifestBytes: Buffer, signature: string): Manifest {
  const keyId = readManifestKeyIdHint(manifestBytes);
  const publicKeyPem = getTrustedManifestPublicKeyPem(keyId);
  verifyManifestSignature(manifestBytes, signature, publicKeyPem);
  return parseManifest(JSON.parse(manifestBytes.toString("utf8")));
}

function readManifestKeyIdHint(manifestBytes: Buffer): string | undefined {
  try {
    const parsed = JSON.parse(manifestBytes.toString("utf8")) as { keyId?: unknown };
    return typeof parsed.keyId === "string" && parsed.keyId.length > 0 ? parsed.keyId : undefined;
  } catch {
    return undefined;
  }
}

async function fetchBytes(url: string): Promise<Buffer> {
  const res = await fetch(url, {
    headers: { "User-Agent": "nametag-hello-updater" },
  });
  if (!res.ok) throw new Error(`Download failed: ${res.status} (${url})`);
  return Buffer.from(await res.arrayBuffer());
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": "nametag-hello-updater" },
  });
  if (!res.ok) throw new Error(`Download failed: ${res.status} (${url})`);
  return await res.text();
}

function selectAsset(
  manifest: Manifest,
  platform: NodeJS.Platform,
  arch: string,
): ReleaseAsset | undefined {
  return manifest.assets.find((a) => a.os === platform && a.arch === arch);
}
