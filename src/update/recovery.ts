import fs from "node:fs/promises";
import path from "node:path";
import { writeJsonAtomic } from "../platform/fs.js";
import { getCurrentPointerFile, getVersionsDir } from "../platform/paths.js";
import { spawnDetachedVisible } from "../platform/process.js";
import { APP_VERSION } from "../shared/version.js";
import { logger } from "../shared/logger.js";
import { loadUpdateState, saveUpdateState } from "./state.js";

const MAX_BOOT_ATTEMPTS = 3;

export type StartupRecoveryResult = "continue" | "rolling-back";

export async function beginStartupRecovery(): Promise<StartupRecoveryResult> {
  const state = await loadUpdateState(APP_VERSION);

  if (state.status !== "staged" || state.targetVersion !== APP_VERSION) {
    if (state.status === "staged" && state.targetVersion && state.targetVersion !== APP_VERSION) {
      logger.info("staged update pending", {
        currentVersion: APP_VERSION,
        targetVersion: state.targetVersion,
      });
    }
    return "continue";
  }

  const bootAttempts = (state.bootAttempts ?? 0) + 1;
  const previousVersion = state.previousVersion ?? state.currentVersion;

  if (bootAttempts >= MAX_BOOT_ATTEMPTS) {
    logger.warn("new version failed startup too many times; rolling back", {
      version: APP_VERSION,
      bootAttempts,
      previousVersion,
    });

    await saveUpdateState({
      ...state,
      status: "failed",
      currentVersion: previousVersion,
      lastError: `Version ${APP_VERSION} failed ${bootAttempts} startup attempts; rolled back to ${previousVersion}`,
      bootAttempts,
      previousVersion,
    });

    await rollbackToVersion(previousVersion);
    return "rolling-back";
  }

  await saveUpdateState({
    ...state,
    bootAttempts,
    previousVersion,
  });
  logger.info("starting newly updated version", {
    version: APP_VERSION,
    bootAttempts,
    maxBootAttempts: MAX_BOOT_ATTEMPTS,
  });
  return "continue";
}

export async function confirmUpdateOnStartup(): Promise<void> {
  const state = await loadUpdateState(APP_VERSION);

  if (state.status !== "staged" || state.targetVersion !== APP_VERSION) {
    return;
  }

  await saveUpdateState({
    ...state,
    status: "confirmed",
    currentVersion: APP_VERSION,
    lastError: undefined,
    bootAttempts: 0,
  });
  logger.info("update confirmed on startup", { version: APP_VERSION });
}

async function rollbackToVersion(version: string): Promise<void> {
  const appName = process.platform === "win32" ? "nametag.exe" : "nametag";
  const binary = path.join(getVersionsDir(), version, appName);

  try {
    await fs.access(binary);
  } catch {
    logger.error("rollback target missing; cannot relaunch previous version", {
      version,
      binary,
    });
    return;
  }

  await writeJsonAtomic(getCurrentPointerFile(), { version });
  spawnDetachedVisible(binary, []);
  setTimeout(() => process.exit(1), 250);
}
