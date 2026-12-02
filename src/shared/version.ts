import { createRequire } from "node:module";

declare const __APP_VERSION__: string | undefined;
declare const __filename: string | undefined;

function readPackageVersion(): string {
  if (typeof __filename !== "undefined") {
    const require = createRequire(__filename);
    const pkg = require("../../package.json") as { version: string };
    return pkg.version;
  }

  // ESM/dev fallback. esbuild CJS bundles should use __APP_VERSION__ define instead.
  const importMetaUrl = (import.meta as ImportMeta).url;
  const require = createRequire(importMetaUrl);
  const pkg = require("../../package.json") as { version: string };
  return pkg.version;
}

export const APP_VERSION: string =
  typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : readPackageVersion();

export const UPDATE_CHANNEL = "stable" as const;
