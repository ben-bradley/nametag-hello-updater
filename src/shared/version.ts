import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// Keep version in one place. In a packaged build, inject/replace this as needed.
const pkg = require("../../package.json") as { version: string };

export const APP_VERSION: string = pkg.version;
export const UPDATE_CHANNEL = "stable" as const;
