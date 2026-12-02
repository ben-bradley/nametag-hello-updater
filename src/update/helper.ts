import fs from "node:fs/promises";
import path from "node:path";
import { readJsonIfExists, writeJsonAtomic } from "../platform/fs.js";
import { getCurrentPointerFile, getVersionsDir } from "../platform/paths.js";
import { spawnDetachedVisible, waitForProcessExit } from "../platform/process.js";
import { logger } from "../shared/logger.js";

export interface ApplyUpdateArgs {
  targetVersion: string;
  previousPid: number;
}

export async function runApplyUpdateHelper(args: ApplyUpdateArgs): Promise<void> {
  logger.info("apply-update helper started", args);

  const versionDir = path.join(getVersionsDir(), args.targetVersion);
  const appName = process.platform === "win32" ? "nametag.exe" : "nametag";
  const newBinary = path.join(versionDir, appName);
  const completeMarker = path.join(versionDir, ".complete");

  await waitForProcessExit(args.previousPid, 30_000);

  const marker = await readJsonIfExists<{ version?: string }>(completeMarker);
  if (marker?.version !== args.targetVersion) {
    throw new Error(`Staged version ${args.targetVersion} is missing or incomplete`);
  }
  await fs.access(newBinary);

  await writeJsonAtomic(getCurrentPointerFile(), { version: args.targetVersion });

  if (process.env.NAMETAG_LAUNCHER === "1") {
    logger.info("update applied; launcher will relaunch", { targetVersion: args.targetVersion });
    return;
  }

  spawnDetachedVisible(newBinary, []);
  logger.info("update applied", { targetVersion: args.targetVersion });
}
