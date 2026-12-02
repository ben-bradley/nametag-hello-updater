import { APP_VERSION } from "../shared/version.js";
import { logger } from "../shared/logger.js";
import { checkForUpdate } from "./check.js";
import { promptToInstallUpdate } from "./prompt.js";
import { loadUpdateState, saveUpdateState } from "./state.js";
// Full implementation sequence (see stubs in this directory):
// import { downloadAsset } from "./download.js";
// import { verifySha256 } from "./verify.js";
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

    // Full implementation sequence:
    // 1. downloadAsset(result.asset.url, stagingPath)
    // 2. verifySha256(stagingPath, result.asset.sha256) + verify manifest signature
    // 3. stagedPath = await stageVersion(stagingPath, targetVersion)
    // 4. await saveUpdateState({ ..., status: "pending-switch", ... })
    // 5. await applyStagedUpdate(targetVersion)  // spawns helper and exits
    logger.info("update approved; install flow would start here", {
      targetVersion,
      url: result.asset.url,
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
