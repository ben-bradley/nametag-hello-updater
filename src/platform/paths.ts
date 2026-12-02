import os from "node:os";
import path from "node:path";

export function getInstallDir(): string {
  // For development, keep everything local. In production, this would be the
  // app's installed location (or a platform-appropriate data dir).
  return process.env.NAMETAG_HOME ?? path.join(os.homedir(), ".nametag-hello");
}

export function getAppBinaryName(): string {
  return process.platform === "win32" ? "nametag.exe" : "nametag";
}

export function getLauncherDir(): string {
  return path.join(getInstallDir(), "bin");
}

export function getLauncherBinaryPath(): string {
  return path.join(getLauncherDir(), getAppBinaryName());
}

export function getVersionsDir(): string {
  return path.join(getInstallDir(), "versions");
}

export function getStagingDir(): string {
  return path.join(getInstallDir(), "staging");
}

export function getStateDir(): string {
  return path.join(getInstallDir(), "state");
}

export function getCurrentPointerFile(): string {
  return path.join(getInstallDir(), "current.json");
}
