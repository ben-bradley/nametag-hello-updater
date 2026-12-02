import path from "node:path";
import { getStagingDir } from "../platform/paths.js";
import { renderDownloadProgress } from "../shared/progress.js";
import { APP_VERSION } from "../shared/version.js";
import { logger } from "../shared/logger.js";
import { checkForUpdate } from "./check.js";
import { downloadAsset } from "./download.js";
import { promptToInstallUpdate } from "./prompt.js";
import { loadUpdateState, saveUpdateState } from "./state.js";
import { verifySha256 } from "./verify.js";
// Remaining implementation sequence (see stubs in this directory):
// import { stageVersion } from "./stage.js";
// import { applyStagedUpdate } from "./apply.js";

export async function maybeRunUpdater(): Promise<void> {
  const state = await loadUpdateState(APP_VERSION);

  try {
    logger.info("checking for updates", { currentVersion: APP_VERSION });
    const result = await checkForUpdate(APP_VERSION);

    if (!result.updateAvailable || !result.asset || !result.manifest) {
      await saveUpdateState({
        ...state,
        status: "idle",
        currentVersion: APP_VERSION,
        lastCheckedAt: new Date().toISOString(),
        lastError: undefined,
      });
      logger.info("no update available");
      return;
    }

    const targetVersion = result.manifest.version;
    logger.info("update available", { currentVersion: APP_VERSION, targetVersion });

    const approved = await promptToInstallUpdate(targetVersion);
    if (!approved) {
      await saveUpdateState({
        ...state,
        status: "available",
        currentVersion: APP_VERSION,
        targetVersion,
        targetUrl: result.asset.url,
        targetSha256: result.asset.sha256,
        lastCheckedAt: new Date().toISOString(),
      });
      logger.info("user declined update", { targetVersion });
      return;
    }

    const stagingDir = getStagingDir();
    const assetName =
      path.basename(new URL(result.asset.url).pathname) || `update-${targetVersion}.bin`;
    const stagingPath = path.join(stagingDir, `${targetVersion}-${assetName}`);

    await downloadAsset(result.asset.url, stagingPath, {
      expectedSize: result.asset.size,
      onProgress: ({ bytesWritten, expectedSize }) => {
        renderDownloadProgress(bytesWritten, expectedSize, {
          label: `Downloading ${targetVersion}`,
        });
      },
    });

    await verifySha256(stagingPath, result.asset.sha256);
    logger.info("update asset verified", { targetVersion, stagingPath });

    await saveUpdateState({
      ...state,
      status: "downloaded",
      currentVersion: APP_VERSION,
      targetVersion,
      targetUrl: result.asset.url,
      targetSha256: result.asset.sha256,
      stagedPath: stagingPath,
      lastCheckedAt: new Date().toISOString(),
      lastError: undefined,
    });

    // Remaining implementation sequence:
    // 1. Verify manifest signature (manifest.json.sig) before trusting manifest
    // 2. stagedPath = await stageVersion(stagingPath, targetVersion)
    // 3. await saveUpdateState({ ..., status: "pending-switch", ... })
    // 4. await applyStagedUpdate(targetVersion)  // spawns helper and exits
    logger.info("update downloaded and verified; stage/apply not yet implemented", {
      targetVersion,
      stagingPath,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await saveUpdateState({
      ...state,
      status: "failed",
      currentVersion: APP_VERSION,
      lastError: message,
      lastCheckedAt: new Date().toISOString(),
    });
    logger.warn("update failed; continuing with current version", { error: message });
  }
}
