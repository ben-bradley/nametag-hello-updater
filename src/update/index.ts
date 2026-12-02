import path from "node:path";
import { getStagingDir } from "../platform/paths.js";
import { renderDownloadProgress } from "../shared/progress.js";
import { APP_VERSION } from "../shared/version.js";
import { logger } from "../shared/logger.js";
import { applyStagedUpdate } from "./apply.js";
import { checkForUpdate } from "./check.js";
import { downloadAsset } from "./download.js";
import { promptToInstallUpdate } from "./prompt.js";
import { loadUpdateState, saveUpdateState } from "./state.js";
import { stageVersion } from "./stage.js";
import { verifySha256 } from "./verify.js";

/**
 * Runs the updater state machine before normal app behavior.
 *
 * Returns true when a handoff has been initiated and the process will exit.
 *
 * Stage progression:
 *   idle/available -> check manifest/signature (with timeout)
 *   available      -> user approves install
 *   downloaded     -> asset downloaded to staging (transient; we verify immediately)
 *   verified       -> SHA-256 matches manifest
 *   staged         -> version extracted/copied into versions/<target> with .complete
 *   handoff        -> applyStagedUpdate spawns helper and exits this process
 *
 * Startup recovery (separate module) handles post-handoff states:
 *   staged + target == APP_VERSION -> confirm after successful startup
 *   too many failed boots          -> roll back to previous version
 */
export async function maybeRunUpdater(): Promise<boolean> {
  const state = await loadUpdateState(APP_VERSION);

  try {
    // Stage 1: Check - fetch and verify signed manifest, select platform asset.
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
      return false;
    }

    // Stage 2: Approval - require explicit user consent before mutating install state.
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
      return false;
    }

    // Stage 3: Download - stream artifact to staging/<version>-<asset>.part, then rename.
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

    // Stage 4: Verify - confirm downloaded bytes match the manifest SHA-256.
    await verifySha256(stagingPath, result.asset.sha256);
    logger.info("update asset verified", { targetVersion, stagingPath });

    // Stage 5: Stage - place verified artifact into versions/<target> with .complete marker.
    const stagedDir = await stageVersion(stagingPath, targetVersion);
    logger.info("update staged", { targetVersion, stagedDir });

    // Persist staged state before handoff so startup recovery can confirm or roll back.
    await saveUpdateState({
      ...state,
      status: "staged",
      currentVersion: APP_VERSION,
      previousVersion: APP_VERSION,
      targetVersion,
      targetUrl: result.asset.url,
      targetSha256: result.asset.sha256,
      stagedPath: stagedDir,
      lastCheckedAt: new Date().toISOString(),
      lastError: undefined,
      bootAttempts: 0,
    });

    // Stage 6: Apply/handoff - spawn helper, wait for old process exit, switch current, relaunch.
    // The helper exits this process; startup recovery confirms after the new version boots.
    await applyStagedUpdate(targetVersion);
    return true;
  } catch (err) {
    // Any failure keeps the current version running and records the error for diagnostics.
    const message = err instanceof Error ? err.message : String(err);
    await saveUpdateState({
      ...state,
      status: "failed",
      currentVersion: APP_VERSION,
      lastError: message,
      lastCheckedAt: new Date().toISOString(),
    });
    logger.warn("update failed; continuing with current version", { error: message });
    return false;
  }
}
