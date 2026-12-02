import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { readJsonIfExists, writeJsonAtomic } from "../platform/fs.js";
import {
  getAppBinaryName,
  getCurrentPointerFile,
  getInstallDir,
  getLauncherBinaryPath,
  getLauncherDir,
  getVersionsDir,
} from "../platform/paths.js";
import { logger } from "../shared/logger.js";
import { APP_VERSION } from "../shared/version.js";
import { loadUpdateState } from "./state.js";

interface CurrentPointer {
  version?: string;
}

export function isPackagedBinary(): boolean {
  const script = process.argv[1];
  return !script || !/\.(?:[cm]?[jt]sx?)$/i.test(script);
}

export function isRunningAsLauncher(): boolean {
  if (!isPackagedBinary()) return false;
  return samePath(process.execPath, getLauncherBinaryPath());
}

export function isRunningFromInstallVersions(): boolean {
  if (!isPackagedBinary()) return false;
  const versionsDir = path.resolve(getVersionsDir());
  const execPath = path.resolve(process.execPath);
  const rel = path.relative(versionsDir, execPath);
  return rel.length > 0 && !rel.startsWith("..") && !path.isAbsolute(rel);
}

export async function bootstrapInstall(): Promise<void> {
  const launcherPath = getLauncherBinaryPath();
  const versionDir = path.join(getVersionsDir(), APP_VERSION);
  const versionBinary = path.join(versionDir, getAppBinaryName());
  const completeMarker = path.join(versionDir, ".complete");

  await fs.mkdir(getInstallDir(), { recursive: true });
  await fs.mkdir(getLauncherDir(), { recursive: true });
  await fs.mkdir(versionDir, { recursive: true });

  await copySelfTo(versionBinary);
  await writeJsonAtomic(completeMarker, {
    version: APP_VERSION,
    completedAt: new Date().toISOString(),
  });

  const current = await readJsonIfExists<CurrentPointer>(getCurrentPointerFile());
  const currentVersion = current?.version;
  const shouldSetCurrent =
    !currentVersion || isNewerOrEqualVersion(APP_VERSION, currentVersion);
  if (shouldSetCurrent) {
    await writeJsonAtomic(getCurrentPointerFile(), { version: APP_VERSION });
  }

  try {
    await copySelfTo(launcherPath);
  } catch (err) {
    // The launcher may be locked if currently running; non-fatal.
    logger.warn("could not update launcher binary", {
      launcherPath,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  logger.info("installed stable launcher", {
    launcherPath,
    version: APP_VERSION,
    installDir: getInstallDir(),
  });

  console.log(`Installed Nametag launcher: ${launcherPath}`);
  console.log(`Active version: ${(await readCurrentVersion()) ?? APP_VERSION}`);
  console.log("Run the launcher from that path for future updates.");
}

export async function runLauncher(args: string[]): Promise<number> {
  for (;;) {
    const version = await readCurrentVersion();
    if (!version) {
      console.error("No current version installed. Run a Nametag release binary to bootstrap.");
      return 1;
    }

    const binary = path.join(getVersionsDir(), version, getAppBinaryName());
    try {
      await fs.access(binary);
    } catch {
      console.error(`Active version ${version} is missing: ${binary}`);
      console.error("Re-run a Nametag release binary to repair the install.");
      return 1;
    }

    const code = await spawnAndWait(binary, args);

    let nextVersion = await readCurrentVersion();
    // If an update handoff changed the active version, relaunch in the same console.
    if (code === 0 && nextVersion === version) {
      nextVersion = await waitForHandoffVersionChange(version);
    }

    if (code === 0 && nextVersion && nextVersion !== version) {
      logger.info("active version changed; relaunching through launcher", {
        from: version,
        to: nextVersion,
      });
      continue;
    }

    return code;
  }
}

export async function readCurrentVersion(): Promise<string | undefined> {
  const current = await readJsonIfExists<CurrentPointer>(getCurrentPointerFile());
  return current?.version;
}

async function copySelfTo(dest: string): Promise<void> {
  if (samePath(process.execPath, dest)) return;
  await fs.mkdir(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.${process.pid}.${Date.now()}.tmp`;
  await fs.copyFile(process.execPath, tmp);
  if (process.platform !== "win32") await fs.chmod(tmp, 0o755);
  try {
    await fs.rename(tmp, dest);
  } catch (err: unknown) {
    // Windows rename may fail if destination exists; replace explicitly.
    if (err && typeof err === "object" && "code" in err && (err.code === "EEXIST" || err.code === "EPERM")) {
      await fs.rm(dest, { force: true });
      await fs.rename(tmp, dest);
      return;
    }
    await fs.rm(tmp, { force: true });
    throw err;
  }
}

function samePath(a: string, b: string): boolean {
  const na = path.resolve(a);
  const nb = path.resolve(b);
  return process.platform === "win32" ? na.toLowerCase() === nb.toLowerCase() : na === nb;
}

function isNewerOrEqualVersion(candidate: string, current: string): boolean {
  const c = parseSemver(candidate);
  const cur = parseSemver(current);
  if (!c || !cur) return candidate === current;
  if (c.major !== cur.major) return c.major > cur.major;
  if (c.minor !== cur.minor) return c.minor > cur.minor;
  return c.patch >= cur.patch;
}

function parseSemver(v: string): { major: number; minor: number; patch: number } | undefined {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(v.trim());
  if (!m) return undefined;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) };
}

function spawnAndWait(command: string, args: string[]): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      windowsHide: false,
      env: { ...process.env, NAMETAG_LAUNCHER: "1" },
    });
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      if (signal) {
        resolve(1);
        return;
      }
      resolve(code ?? 1);
    });
  });
}

async function waitForHandoffVersionChange(currentVersion: string): Promise<string | undefined> {
  try {
    const state = await loadUpdateState(currentVersion);
    const target = state.targetVersion;
    if (state.status !== "staged" || !target || target === currentVersion) {
      return currentVersion;
    }

    const deadline = Date.now() + 45_000;
    while (Date.now() < deadline) {
      await sleep(250);
      const next = await readCurrentVersion();
      if (next && next !== currentVersion) return next;
    }
  } catch {
    // Best-effort; fall through to normal exit.
  }
  return readCurrentVersion();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
