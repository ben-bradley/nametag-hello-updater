import path from "node:path";
import { getVersionsDir } from "../platform/paths.js";
import { spawnDetached } from "../platform/process.js";
import { logger } from "../shared/logger.js";

export async function applyStagedUpdate(version: string): Promise<void> {
  const stagedBinary = getStagedBinaryPath(version);
  const { command, args } = buildHelperCommand(stagedBinary, version, process.pid);

  logger.info("spawning update helper", {
    version,
    pid: process.pid,
    command,
    args,
  });

  spawnDetached(command, args);

  // Give the detached helper time to start before this process exits.
  // The helper waits for this PID, switches current pointer, and relaunches.
  setTimeout(() => process.exit(0), 250);
}

function getStagedBinaryPath(version: string): string {
  const appName = process.platform === "win32" ? "nametag.exe" : "nametag";
  return path.join(getVersionsDir(), version, appName);
}

function buildHelperCommand(
  stagedBinary: string,
  version: string,
  pid: number,
): { command: string; args: string[] } {
  const helperArgs = ["--apply-update", "--version", version, "--pid", String(pid)];
  const script = process.argv[1];

  // Packaged binary: run the staged new binary as helper.
  if (!script || !/\.(?:[cm]?[jt]sx?)$/i.test(script)) {
    return { command: stagedBinary, args: helperArgs };
  }

  // Dev/script mode: re-run current runtime + script. Best-effort for tsx/node;
  // packaged binaries are the primary target for this flow.
  return { command: process.execPath, args: [script, ...helperArgs] };
}
