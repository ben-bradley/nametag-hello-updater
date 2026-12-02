import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { defaultState, loadUpdateState, saveUpdateState } from "../../src/update/state.js";

describe("update state", () => {
  let tempHome: string;
  let originalNametagHome: string | undefined;

  beforeEach(async () => {
    tempHome = await fs.mkdtemp(path.join(os.tmpdir(), "nametag-state-"));
    originalNametagHome = process.env.NAMETAG_HOME;
    process.env.NAMETAG_HOME = tempHome;
  });

  afterEach(async () => {
    restoreEnv("NAMETAG_HOME", originalNametagHome);
    await fs.rm(tempHome, { recursive: true, force: true });
  });

  it("defaultState returns an idle state for the current version", () => {
    expect(defaultState("1.2.3")).toEqual({ status: "idle", currentVersion: "1.2.3" });
  });

  it("loadUpdateState returns default state when no state file exists", async () => {
    await expect(loadUpdateState("1.0.0")).resolves.toEqual({
      status: "idle",
      currentVersion: "1.0.0",
    });
  });

  it("saveUpdateState persists state that loadUpdateState can read", async () => {
    await saveUpdateState({
      status: "staged",
      currentVersion: "1.0.0",
      targetVersion: "1.1.0",
      targetUrl: "https://example.test/app.bin",
      targetSha256: "a".repeat(64),
      stagedPath: path.join(tempHome, "versions", "1.1.0"),
      lastCheckedAt: "2026-12-02T00:00:00.000Z",
    });

    await expect(loadUpdateState("9.9.9")).resolves.toEqual({
      status: "staged",
      currentVersion: "1.0.0",
      targetVersion: "1.1.0",
      targetUrl: "https://example.test/app.bin",
      targetSha256: "a".repeat(64),
      stagedPath: path.join(tempHome, "versions", "1.1.0"),
      lastCheckedAt: "2026-12-02T00:00:00.000Z",
    });
  });
});

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
