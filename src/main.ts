import { runApp } from "./app/run-app.js";
import { runApplyUpdateHelper } from "./update/helper.js";
import { maybeRunUpdater } from "./update/index.js";
import {
  bootstrapInstall,
  isPackagedBinary,
  isRunningAsLauncher,
  isRunningFromInstallVersions,
  runLauncher,
} from "./update/launcher.js";
import { beginStartupRecovery, confirmUpdateOnStartup } from "./update/recovery.js";
import { logger } from "./shared/logger.js";

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const args = new Set(argv);

  // Helper mode: invoked by a staged new version to finish the swap after the old
  // process exits. This keeps Windows/macOS/Linux behavior uniform.
  if (args.has("--apply-update")) {
    const version = readArgValue("--version");
    const pid = Number(readArgValue("--pid"));
    if (!version || !Number.isInteger(pid)) {
      throw new Error("--apply-update requires --version <v> and --pid <pid>");
    }
    await runApplyUpdateHelper({ targetVersion: version, previousPid: pid });
    return;
  }

  // Stable launcher: always delegate to the active version from current.json.
  if (isRunningAsLauncher()) {
    const code = await runLauncher(argv);
    process.exitCode = code;
    return;
  }

  // A packaged binary run outside the install layout bootstraps the stable
  // install, then continues through the launcher so future updates work.
  if (isPackagedBinary() && !isRunningFromInstallVersions()) {
    await bootstrapInstall();
    const code = await runLauncher(argv);
    process.exitCode = code;
    return;
  }

  const recovery = await beginStartupRecovery();
  if (recovery === "rolling-back") return;

  // Check for updates before running app behavior so old code doesn't execute
  // when a user accepts an available update. Check has a timeout to avoid
  // blocking startup when the network is unavailable.
  if (!args.has("--no-update")) {
    const handingOff = await maybeRunUpdater();
    if (handingOff) return;
  }

  // Normal program behavior.
  await runApp();

  // Mark a newly launched staged version as confirmed only after startup succeeds.
  await confirmUpdateOnStartup();
}

function readArgValue(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

main().catch((err) => {
  logger.error("fatal error", err);
  process.exitCode = 1;
});
