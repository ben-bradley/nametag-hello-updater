import { spawnDetached, waitForProcessExit } from "../platform/process.js";
import { writeJsonAtomic } from "../platform/fs.js";
import { getCurrentPointerFile } from "../platform/paths.js";
import { logger } from "../shared/logger.js";

export interface ApplyUpdateArgs {
  targetVersion: string;
  previousPid: number;
}

export async function runApplyUpdateHelper(args: ApplyUpdateArgs): Promise<void> {
  logger.info("apply-update helper started", args);

  // 1) Wait for the old app to exit so Windows can replace/move files safely.
  await waitForProcessExit(args.previousPid, 30_000);

  // 2) Atomically switch the current pointer. In a full implementation, verify the
  // staged version has a .complete marker before switching.
  await writeJsonAtomic(getCurrentPointerFile(), { version: args.targetVersion });

  // 3) Relaunch the new current version. Path resolution omitted in scaffold.
  const newBinary = process.env.NAMETAG_LAUNCH_TARGET ?? process.execPath;
  spawnDetached(newBinary, []);

  logger.info("update applied", { targetVersion: args.targetVersion });
}
