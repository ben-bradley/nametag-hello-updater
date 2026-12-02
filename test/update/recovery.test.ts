import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { APP_VERSION } from "../../src/shared/version.js";
import { loadUpdateState, saveUpdateState } from "../../src/update/state.js";

const spawnDetached = jest.fn();
const spawnDetachedVisible = jest.fn();

jest.unstable_mockModule("../../src/platform/process.js", () => ({
  spawnDetached,
  spawnDetachedVisible,
  waitForProcessExit: jest.fn(),
}));

const { beginStartupRecovery, confirmUpdateOnStartup } = await import("../../src/update/recovery.js");

describe("startup recovery", () => {
  let tempHome: string;
  let originalNametagHome: string | undefined;
  let exitSpy: jest.SpiedFunction<typeof process.exit>;

  beforeEach(async () => {
    tempHome = await fs.mkdtemp(path.join(os.tmpdir(), "nametag-recovery-"));
    originalNametagHome = process.env.NAMETAG_HOME;
    process.env.NAMETAG_HOME = tempHome;
    spawnDetached.mockReset();
    spawnDetachedVisible.mockReset();
    exitSpy = jest.spyOn(process, "exit").mockImplementation((() => undefined) as never);
    jest.useFakeTimers();
  });

  afterEach(async () => {
    jest.useRealTimers();
    exitSpy.mockRestore();
    restoreEnv("NAMETAG_HOME", originalNametagHome);
    await fs.rm(tempHome, { recursive: true, force: true });
  });

  it("increments boot attempts when a newly staged version starts", async () => {
    await saveUpdateState({
      status: "staged",
      currentVersion: "0.9.0",
      previousVersion: "0.9.0",
      targetVersion: APP_VERSION,
      bootAttempts: 0,
    });

    const result = await beginStartupRecovery();

    expect(result).toBe("continue");
    await expect(loadUpdateState(APP_VERSION)).resolves.toMatchObject({
      status: "staged",
      targetVersion: APP_VERSION,
      bootAttempts: 1,
      previousVersion: "0.9.0",
    });
    expect(spawnDetached).not.toHaveBeenCalled();
  });

  it("confirms a staged update after successful startup", async () => {
    await saveUpdateState({
      status: "staged",
      currentVersion: "0.9.0",
      previousVersion: "0.9.0",
      targetVersion: APP_VERSION,
      bootAttempts: 1,
    });

    await confirmUpdateOnStartup();

    await expect(loadUpdateState(APP_VERSION)).resolves.toMatchObject({
      status: "confirmed",
      currentVersion: APP_VERSION,
      targetVersion: APP_VERSION,
      bootAttempts: 0,
    });
  });

  it("rolls back when boot attempts reach the limit", async () => {
    const previousVersion = "0.9.0";
    const appName = process.platform === "win32" ? "nametag.exe" : "nametag";
    const previousBinary = path.join(tempHome, "versions", previousVersion, appName);
    await fs.mkdir(path.dirname(previousBinary), { recursive: true });
    await fs.writeFile(previousBinary, "old-binary");

    await saveUpdateState({
      status: "staged",
      currentVersion: previousVersion,
      previousVersion,
      targetVersion: APP_VERSION,
      bootAttempts: 2, // next attempt becomes 3
    });

    const result = await beginStartupRecovery();

    expect(result).toBe("rolling-back");
    await expect(loadUpdateState(APP_VERSION)).resolves.toMatchObject({
      status: "failed",
      currentVersion: previousVersion,
      previousVersion,
      bootAttempts: 3,
    });

    const currentPointer = JSON.parse(
      await fs.readFile(path.join(tempHome, "current.json"), "utf8"),
    ) as { version: string };
    expect(currentPointer.version).toBe(previousVersion);

    expect(spawnDetachedVisible).toHaveBeenCalledWith(previousBinary, []);
    jest.advanceTimersByTime(250);
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it("ignores staged updates that target a different version", async () => {
    await saveUpdateState({
      status: "staged",
      currentVersion: "0.9.0",
      previousVersion: "0.9.0",
      targetVersion: "9.9.9",
      bootAttempts: 0,
    });

    const result = await beginStartupRecovery();
    await confirmUpdateOnStartup();

    expect(result).toBe("continue");
    await expect(loadUpdateState(APP_VERSION)).resolves.toMatchObject({
      status: "staged",
      targetVersion: "9.9.9",
      bootAttempts: 0,
    });
    expect(spawnDetached).not.toHaveBeenCalled();
    expect(spawnDetachedVisible).not.toHaveBeenCalled();
  });
});

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
