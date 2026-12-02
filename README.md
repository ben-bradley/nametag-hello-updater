# Nametag Hello Updater

A small Node.js/TypeScript scaffold for the Nametag coding challenge: **a program that updates itself**.

The current app behavior is intentionally simple:

```text
Hello, World! (version X.Y.Z)
```

On startup, the app checks GitHub Releases for a newer signed manifest (with a timeout so network issues don't block startup), prompts the user for approval, downloads and verifies the update, stages it locally, and hands off to a helper process to switch versions before running normal app behavior.

## Status

This is a working scaffold with core update primitives implemented and tested. Some deployment/packaging pieces are still intentionally lightweight (see [Known limitations](#known-limitations)).

## Quick start

### Run from source

```powershell
npm install
npm run dev -- --no-update
```

Useful commands:

```powershell
npm run typecheck
npm test -- --runInBand
npm run build
npm start
```

### See the self-update in action (GitHub Releases)

1. Download a release asset for your platform from [GitHub Releases](https://github.com/ben-bradley/nametag-hello-updater/releases) - pick an older release (for example `v1.0.1`) so there is a newer version to update to.
2. Run it from a clean test directory. Optionally set `NAMETAG_HOME` to keep the test isolated:

   ```powershell
   $env:NAMETAG_HOME = "$PWD\.nametag-test"
   .\nametag-win32-x64.exe
   ```

3. The packaged binary bootstraps a stable install under `NAMETAG_HOME` (`bin/nametag(.exe)`, `versions/`, `current.json`) and then checks GitHub Releases.
4. When prompted, choose `y` to install the update. The app downloads, verifies, stages, and hands off; the stable launcher relaunches the newly active version in the same terminal.
5. Run the stable launcher again to confirm it starts the updated version:

   ```powershell
   & "$env:NAMETAG_HOME\bin\nametag.exe" --no-update
   ```

> Note: this launcher/bootstrap flow requires binaries built with the stable-launcher code. Older published release binaries may update into `versions/` without the `bin/` launcher bootstrap.

## How updates work

Update stages in `src/update/index.ts`:

1. **Check** - fetch latest release manifest (`manifest.json`) and signature (`manifest.json.sig`), verify Ed25519 signature against trusted keys in `src/release/trusted-keys.ts`, then select the asset for the current OS/arch.
2. **Approve** - prompt the user: `Install now? [y/N]`.
3. **Download** - stream asset to staging with progress, size checks, fsync, atomic rename.
4. **Verify** - SHA-256 verification against manifest.
5. **Stage** - copy single-file asset into `versions/<version>/` and write `.complete`.
6. **Apply/handoff** - spawn detached helper (`--apply-update --version --pid`), helper waits for old process exit, verifies staged marker, switches `current.json`, relaunches staged binary. If running through the stable launcher, the helper skips relaunch and the launcher restarts the active version in the same terminal.
7. **Startup recovery** - on next startup, `beginStartupRecovery()` tracks boot attempts/rollback; after successful startup `confirmUpdateOnStartup()` marks update confirmed.

## Stable launcher

When a packaged release binary is run outside the install layout, it bootstraps:

1. Copies itself to `NAMETAG_HOME/versions/<version>/nametag(.exe)` and marks it complete.
2. Copies itself to the stable launcher at `NAMETAG_HOME/bin/nametag(.exe)`.
3. Sets `current.json` to that version if no newer/equal active version is set.
4. Runs through the stable launcher.

The stable launcher always reads `current.json` and runs the active versioned binary in the same terminal. After an update handoff, the launcher detects the `current.json` change and relaunches the new active version.

`NAMETAG_HOME` defaults to `%USERPROFILE%\.nametag-hello` (Windows) / `~/.nametag-hello`.

## Local update testing (no GitHub required)

The updater supports a manifest URL override for local fixture testing.

### 1. Create a fixture asset + signed manifest

```powershell
# Example dummy asset (replace with a real build artifact when needed)
node -e "require('fs').mkdirSync('fixtures/dev-release',{recursive:true}); require('fs').writeFileSync('fixtures/dev-release/nametag-win32-x64-v1.1.0.bin', Buffer.alloc(5*1024*1024, 0x61))"

npm run dev:generate-fixture-manifest -- --version 1.1.0 --asset fixtures/dev-release/nametag-win32-x64-v1.1.0.bin --out fixtures/dev-release --base-url http://127.0.0.1:8787
```

This writes `manifest.json` and `manifest.json.sig` using the dev private key at `fixtures/dev-manifest-private-key.pem` (gitignored).

### 2. Start the local fixture server

```powershell
npm run dev:update-server -- --dir fixtures/dev-release --port 8787 --throttle-bps 524288
```

### 3. Run the app against the fixture

In another terminal:

```powershell
$env:NAMETAG_HOME = "$PWD\.tmp-install"
$env:NAMETAG_UPDATE_MANIFEST_URL = "http://127.0.0.1:8787/manifest.json"
npm run dev
```

Answer `y` when prompted. You should see download progress, then logs indicating the update was downloaded/verified/staged and handoff was initiated. Inspect `.tmp-install\state\update-state.json` and `.tmp-install\versions\1.1.0\` for local state.

Reset local test state:

```powershell
Remove-Item -Recurse -Force .\.tmp-install
```

## GitHub Releases deployment

The intended production source is GitHub Releases. A release should contain:

- `manifest.json`
- `manifest.json.sig`
- platform-specific assets referenced by the manifest

Configure the release target in `src/update/config.ts`:

```ts
export const UPDATE_CONFIG = {
  owner: "ben-bradley",
  repo: "nametag-hello-updater",
  channel: "stable",
  ...
};
```

### Signing

- **Public key** is embedded in `src/release/trusted-keys.ts` (trust root). Changes should be security-reviewed.
- **Private key** must not be committed. Store it in a GitHub Actions secret (e.g. `MANIFEST_SIGNING_PRIVATE_KEY_PEM`) and use it only in the release workflow.
- The dev fixture keypair is for local testing only.

## GitHub Actions

- `.github/workflows/ci.yml` - typecheck + tests on push/PR.
- `.github/workflows/release.yml` - tag-driven release workflow: builds Node SEA single-file binaries on a platform matrix (Linux x64, macOS arm64, Windows x64), generates a signed multi-asset `manifest.json`, and publishes assets to the GitHub Release. Requires `MANIFEST_SIGNING_PRIVATE_KEY_PEM` secret.

## Project layout

```text
src/
  app/        - normal app behavior (Hello World + version)
  platform/   - fs/process/path helpers
  release/    - manifest schema, signature verification, trusted keys
  shared/     - version/logger/progress helpers
  update/     - check/download/verify/stage/apply/helper/recovery/state/launcher
scripts/      - local fixture server and manifest generator
test/         - Jest unit tests
.github/      - CI/release workflows
```

## Known limitations

- **Single-file assets only.** `stageVersion` does not yet extract `.zip`/`.tar.gz`.
- **Dev/tsx apply handoff is best-effort.** Packaged binaries are the clean target for self-replacement.
- **Launcher is a scaffold.** Packaged binaries bootstrap to `NAMETAG_HOME/bin/nametag(.exe)`, install versioned binaries under `versions/`, and delegate via `current.json`. The launcher binary itself is not auto-updated after bootstrap; a production installer/updater should handle launcher upgrades and OS integration (PATH, shortcuts, code signing).
- **No post-confirmation cleanup.** Old versions/staging artifacts are not pruned yet.
- **No lint/format config.** Typecheck and Jest tests are configured.
- **Manifest key rotation policy is minimal.** `keyId` is supported; rotation/revocation process should be defined for production.
