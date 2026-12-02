import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import path from "node:path";

const spawnDetached = jest.fn();

jest.unstable_mockModule("../../src/platform/process.js", () => ({
  spawnDetached,
  waitForProcessExit: jest.fn(),
}));

const { applyStagedUpdate } = await import("../../src/update/apply.js");

describe("applyStagedUpdate", () => {
  const originalArgv = [...process.argv];
  const originalNametagHome = process.env.NAMETAG_HOME;
  let exitSpy: jest.SpiedFunction<typeof process.exit>;

  beforeEach(() => {
    jest.useFakeTimers();
    spawnDetached.mockReset();
    process.env.NAMETAG_HOME = path.join("C:\\", "nametag-home");
    exitSpy = jest.spyOn(process, "exit").mockImplementation((() => undefined) as never);
  });

  afterEach(() => {
    jest.useRealTimers();
    process.argv = [...originalArgv];
    restoreEnv("NAMETAG_HOME", originalNametagHome);
    exitSpy.mockRestore();
  });

  it("spawns the staged binary as helper in packaged mode and exits after delay", async () => {
    process.argv = [process.execPath, "C:\\app\\nametag.exe"];

    await applyStagedUpdate("1.1.0");

    const expectedBinary = path.join("C:\\", "nametag-home", "versions", "1.1.0", "nametag.exe");
    expect(spawnDetached).toHaveBeenCalledWith(expectedBinary, [
      "--apply-update",
      "--version",
      "1.1.0",
      "--pid",
      String(process.pid),
    ]);
    expect(exitSpy).not.toHaveBeenCalled();

    jest.advanceTimersByTime(250);
    expect(exitSpy).toHaveBeenCalledWith(0);
  });

  it("spawns current runtime with script in dev/script mode", async () => {
    process.argv = [process.execPath, "C:\\repo\\src\\main.ts"];

    await applyStagedUpdate("1.1.0");

    expect(spawnDetached).toHaveBeenCalledWith(process.execPath, [
      "C:\\repo\\src\\main.ts",
      "--apply-update",
      "--version",
      "1.1.0",
      "--pid",
      String(process.pid),
    ]);
  });
});

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
