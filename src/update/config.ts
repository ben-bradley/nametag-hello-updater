export const UPDATE_CONFIG = {
  // Explicit build-time config: set these for your release repo.
  owner: "ben-bradley",
  repo: "nametag-hello-updater",
  channel: "stable",

  // Optional dev/test overrides. In production builds, these can be ignored/removed.
  repoOverrideEnv: "NAMETAG_UPDATE_REPO",
  // Full URL to a manifest.json. Useful for local fixture servers/tests.
  manifestUrlEnv: "NAMETAG_UPDATE_MANIFEST_URL",
} as const;

export function getUpdateRepo(): string {
  const override = process.env[UPDATE_CONFIG.repoOverrideEnv];
  if (override && override.trim().length > 0) return override.trim();
  return `${UPDATE_CONFIG.owner}/${UPDATE_CONFIG.repo}`;
}

export function getManifestUrlOverride(): string | undefined {
  const override = process.env[UPDATE_CONFIG.manifestUrlEnv];
  if (override && override.trim().length > 0) return override.trim();
  return undefined;
}
