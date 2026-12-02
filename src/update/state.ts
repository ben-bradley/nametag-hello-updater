import path from "node:path";
import { readJsonIfExists, writeJsonAtomic } from "../platform/fs.js";
import { getStateDir } from "../platform/paths.js";

export type UpdateStatus =
  | "idle"
  | "available"
  | "downloaded"
  | "staged"
  | "confirmed"
  | "failed";

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  targetVersion?: string;
  targetUrl?: string;
  targetSha256?: string;
  stagedPath?: string;
  lastCheckedAt?: string;
  lastError?: string;
  bootAttempts?: number;
  previousVersion?: string;
}

export function defaultState(currentVersion: string): UpdateState {
  return { status: "idle", currentVersion };
}

export async function loadUpdateState(currentVersion: string): Promise<UpdateState> {
  const file = stateFile();
  return (await readJsonIfExists<UpdateState>(file)) ?? defaultState(currentVersion);
}

export async function saveUpdateState(state: UpdateState): Promise<void> {
  await writeJsonAtomic(stateFile(), state);
}

function stateFile(): string {
  return path.join(getStateDir(), "update-state.json");
}
