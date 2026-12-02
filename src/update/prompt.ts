import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

export async function promptToInstallUpdate(targetVersion: string): Promise<boolean> {
  // Simple CLI approval. A GUI app would show a dialog instead.
  const rl = createInterface({ input, output });
  try {
    const answer = await rl.question(
      `Update ${targetVersion} is available. Install now? [y/N] `,
    );
    return answer.trim().toLowerCase() === "y";
  } finally {
    rl.close();
  }
}
