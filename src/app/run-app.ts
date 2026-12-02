import { APP_VERSION } from "../shared/version.js";
import { logger } from "../shared/logger.js";

export async function runApp(): Promise<void> {
  // Normal program behavior for the scaffold.
  const message = `Hello, World! (version ${APP_VERSION})`;
  console.log(message);
  logger.info("app started", {
    version: APP_VERSION,
    platform: process.platform,
    arch: process.arch,
    pid: process.pid,
  });
}
