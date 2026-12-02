import semver from "semver";
import { parseManifest, type Manifest, type ReleaseAsset } from "../release/manifest.js";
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
    const res = await fetch(manifestUrlOverride, {
      headers: { "User-Agent": "nametag-hello-updater" },
    });
    if (!res.ok) throw new Error(`Manifest download failed: ${res.status}`);
    // Production: also fetch/verify manifest signature before parsing.
    return parseManifest(await res.json());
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

  const manifestRes = await fetch(manifestAsset.browser_download_url);
  if (!manifestRes.ok) throw new Error(`Manifest download failed: ${manifestRes.status}`);

  // Production: also download manifest.json.sig and verify before parsing.
  return parseManifest(await manifestRes.json());
}

function selectAsset(
  manifest: Manifest,
  platform: NodeJS.Platform,
  arch: string,
): ReleaseAsset | undefined {
  return manifest.assets.find((a) => a.os === platform && a.arch === arch);
}
