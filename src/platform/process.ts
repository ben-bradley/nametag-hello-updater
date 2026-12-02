import { spawn } from "node:child_process";

export async function waitForProcessExit(pid: number, timeoutMs: number): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (!isProcessAlive(pid)) return;
    await sleep(250);
  }
  throw new Error(`Timed out waiting for pid ${pid} to exit`);
}

export function spawnDetached(command: string, args: string[]): void {
  const child = spawn(command, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();
}

/**
 * Relaunch a user-facing console app in a visible window. On Windows, a detached
 * process with ignored stdio has no console; use `start` to create one.
 */
export function spawnDetachedVisible(command: string, args: string[]): void {
  if (process.platform === "win32") {
    // "Nametag Update" contains a space so Node quotes it; start treats the
    // first quoted arg as the window title, avoiding the command-path-as-title trap.
    const child = spawn(
      process.env.ComSpec ?? "cmd.exe",
      ["/d", "/s", "/c", "start", "Nametag Update", command, ...args],
      {
        detached: true,
        stdio: "ignore",
        windowsHide: false,
      },
    );
    child.unref();
    return;
  }

  const child = spawn(command, args, {
    detached: true,
    stdio: "ignore",
  });
  child.unref();
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
