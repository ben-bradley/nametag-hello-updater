import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { stageVersion } from "../../src/update/stage.js";

describe("stageVersion", () => {
  let tempHome: string;
  let stagingDir: string;
  let originalNametagHome: string | undefined;

  beforeEach(async () => {
    tempHome = await fs.mkdtemp(path.join(os.tmpdir(), "nametag-stage-home-"));
    stagingDir = await fs.mkdtemp(path.join(os.tmpdir(), "nametag-stage-src-"));
    originalNametagHome = process.env.NAMETAG_HOME;
    process.env.NAMETAG_HOME = tempHome;
  });

  afterEach(async () => {
    restoreEnv("NAMETAG_HOME", originalNametagHome);
    await fs.rm(tempHome, { recursive: true, force: true });
    await fs.rm(stagingDir, { recursive: true, force: true });
  });

  it("stages a single-file asset into versions/<version> with a .complete marker", async () => {
    const assetPath = path.join(stagingDir, "nametag-linux-x64-v1.1.0.bin");
    await fs.writeFile(assetPath, Buffer.from("fake-binary-content"));

    const stagedDir = await stageVersion(assetPath, "1.1.0");

    expect(stagedDir).toBe(path.join(tempHome, "versions", "1.1.0"));
    const appName = process.platform === "win32" ? "nametag.exe" : "nametag";
    const stagedApp = path.join(stagedDir, appName);
    await expect(fs.readFile(stagedApp, "utf8")).resolves.toBe("fake-binary-content");

    const marker = JSON.parse(
      await fs.readFile(path.join(stagedDir, ".complete"), "utf8"),
    ) as { version: string; stagedAt: string };
    expect(marker.version).toBe("1.1.0");
    expect(typeof marker.stagedAt).toBe("string");

    if (process.platform !== "win32") {
      const stat = await fs.stat(stagedApp);
      expect(stat.mode & 0o755).toBe(0o755);
    }
  });

  it("replaces an existing staged version directory", async () => {
    const versionsDir = path.join(tempHome, "versions", "1.1.0");
    await fs.mkdir(versionsDir, { recursive: true });
    await fs.writeFile(path.join(versionsDir, "old.txt"), "old");

    const assetPath = path.join(stagingDir, "asset.bin");
    await fs.writeFile(assetPath, Buffer.from("new-binary"));

    const stagedDir = await stageVersion(assetPath, "1.1.0");

    await expect(fs.stat(path.join(stagedDir, "old.txt"))).rejects.toMatchObject({ code: "ENOENT" });
    const appName = process.platform === "win32" ? "nametag.exe" : "nametag";
    await expect(fs.readFile(path.join(stagedDir, appName), "utf8")).resolves.toBe("new-binary");
  });

  it("rejects unsupported archive formats with a clear error", async () => {
    const assetPath = path.join(stagingDir, "app.tar.gz");
    await fs.writeFile(assetPath, "not really an archive");

    await expect(stageVersion(assetPath, "1.1.0")).rejects.toThrow(
      "Archive extraction not yet implemented for app.tar.gz",
    );

    await expect(fs.stat(path.join(tempHome, "versions", "1.1.0"))).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
});

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
