import fs from "node:fs/promises";
import path from "node:path";
import { getVersionsDir } from "../platform/paths.js";

const COMPLETE_MARKER = ".complete";

export async function stageVersion(archivePath: string, version: string): Promise<string> {
  const versionsDir = getVersionsDir();
  const finalDir = path.join(versionsDir, version);
  const tmpDir = path.join(versionsDir, `${version}.tmp-${process.pid}-${Date.now()}`);

  await fs.mkdir(versionsDir, { recursive: true });
  await fs.rm(tmpDir, { recursive: true, force: true });

  try {
    await fs.mkdir(tmpDir, { recursive: true });
    await extractOrCopyAsset(archivePath, tmpDir);

    await writeCompleteMarker(tmpDir, version);
    await fs.rm(finalDir, { recursive: true, force: true });
    await fs.rename(tmpDir, finalDir);
    return finalDir;
  } catch (err) {
    await fs.rm(tmpDir, { recursive: true, force: true });
    throw err;
  }
}

async function extractOrCopyAsset(archivePath: string, targetDir: string): Promise<void> {
  const lower = archivePath.toLowerCase();

  if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz") || lower.endsWith(".zip")) {
    throw new Error(
      `Archive extraction not yet implemented for ${path.basename(archivePath)}. ` +
        "Current scaffold supports single-file assets; add tar/zip extraction for packaged releases.",
    );
  }

  // Single-file asset: copy into the staged version directory as the app binary.
  const appName = getAppBinaryName();
  const dest = path.join(targetDir, appName);
  await fs.copyFile(archivePath, dest);
  await setExecutableBit(dest);
}

function getAppBinaryName(): string {
  return process.platform === "win32" ? "nametag.exe" : "nametag";
}

async function setExecutableBit(filePath: string): Promise<void> {
  if (process.platform === "win32") return;
  await fs.chmod(filePath, 0o755);
}

async function writeCompleteMarker(dir: string, version: string): Promise<void> {
  const markerPath = path.join(dir, COMPLETE_MARKER);
  await fs.writeFile(markerPath, JSON.stringify({ version, stagedAt: new Date().toISOString() }) + "\n", "utf8");
}
