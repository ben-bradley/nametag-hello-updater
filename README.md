# Nametag Hello Updater

A small Node.js/TypeScript scaffold for the Nametag coding challenge: **a program that updates itself**.

The current app behavior is intentionally simple:

```text
Hello, World! (version X.Y.Z)
```

On startup, the app can check GitHub Releases for a newer signed manifest, prompt the user for approval, download and verify the update, stage it locally, and hand off to a helper process to switch versions.

## Status

This is a working scaffold with core update primitives implemented and tested. Some deployment/packaging pieces are still intentionally lightweight (see [Known limitations](#known-limitations)).

## Quick start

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

## How updates work

Update stages in `src/update/index.ts`:

1. **Check** - fetch latest release manifest (`manifest.json`) and signature (`manifest.json.sig`), verify Ed25519 signature against trusted keys in `src/release/trusted-keys.ts`, then select the asset for the current OS/arch.
2. **Approve** - prompt the user: `Install now? [y/N]`.
3. **Download** - stream asset to staging with progress, size checks, fsync, atomic rename.
4. **Verify** - SHA-256 verification against manifest.
5. **Stage** - copy single-file asset into `versions/<version>/` and write `.complete`.
6. **Apply/handoff** - spawn detached helper (`--apply-update --version --pid`), helper waits for old process exit, verifies staged marker, switches `current.json`, relaunches staged binary.
7. **Startup recovery** - on next startup, `beginStartupRecovery()` tracks boot attempts/rollback; after successful startup `confirmUpdateOnStartup()` marks update confirmed.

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
  update/     - check/download/verify/stage/apply/helper/recovery/state
scripts/      - local fixture server and manifest generator
test/         - Jest unit tests
.github/      - CI/release workflows
```

## Known limitations

- **Single-file assets only.** `stageVersion` does not yet extract `.zip`/`.tar.gz`.
- **Dev/tsx apply handoff is best-effort.** Packaged binaries are the clean target for self-replacement.
- **Launcher/install layout is scaffolded.** `current.json` and versioned dirs are written, but a full production launcher/bootstrap flow needs to be finalized for installed deployments.
- **No post-confirmation cleanup.** Old versions/staging artifacts are not pruned yet.
- **No lint/format config.** Typecheck and Jest tests are configured.
- **Manifest key rotation policy is minimal.** `keyId` is supported; rotation/revocation process should be defined for production.
