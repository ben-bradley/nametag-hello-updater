import { runApp } from "./app/run-app.js";
import { runApplyUpdateHelper } from "./update/helper.js";
import { maybeRunUpdater } from "./update/index.js";
import { beginStartupRecovery, confirmUpdateOnStartup } from "./update/recovery.js";
import { logger } from "./shared/logger.js";

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));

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

  const recovery = await beginStartupRecovery();
  if (recovery === "rolling-back") return;

  // Normal program behavior.
  await runApp();

  // Mark a newly launched staged version as confirmed only after startup succeeds.
  await confirmUpdateOnStartup();

  // Background/self-update check. In a real app this would be scheduled with
  // jitter/backoff; here we run one check after startup.
  if (!args.has("--no-update")) {
    await maybeRunUpdater();
  }
}

function readArgValue(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

main().catch((err) => {
  logger.error("fatal error", err);
  process.exitCode = 1;
});
