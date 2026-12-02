import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function readArg(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

function requireArg(name: string): string {
  const value = readArg(name);
  if (!value) throw new Error(`Missing required argument ${name}`);
  return value;
}

function sha256File(filePath: string): string {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

const version = requireArg("--version");
const assetPath = path.resolve(process.cwd(), requireArg("--asset"));
const outDir = path.resolve(process.cwd(), readArg("--out") ?? "fixtures/dev-release");
const baseUrl = (readArg("--base-url") ?? "http://127.0.0.1:8787").replace(/\/$/, "");
const osName = (readArg("--os") ?? process.platform) as "win32" | "darwin" | "linux";
const arch = (readArg("--arch") ?? process.arch) as "x64" | "arm64";
const channel = readArg("--channel") ?? "stable";
const notes = readArg("--notes") ?? "Local fixture release";

if (!fs.existsSync(assetPath)) {
  throw new Error(`Asset not found: ${assetPath}`);
}

fs.mkdirSync(outDir, { recursive: true });

const assetName = path.basename(assetPath);
const outAssetPath = path.resolve(outDir, assetName);
if (path.resolve(assetPath) !== outAssetPath) {
  fs.copyFileSync(assetPath, outAssetPath);
}

const stat = fs.statSync(outAssetPath);
const manifest = {
  schemaVersion: 1,
  version,
  channel,
  releasedAt: new Date().toISOString(),
  notes,
  assets: [
    {
      os: osName,
      arch,
      url: `${baseUrl}/${encodeURIComponent(assetName)}`,
      sha256: sha256File(outAssetPath),
      size: stat.size,
    },
  ],
};

const manifestPath = path.join(outDir, "manifest.json");
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");

console.log(`Wrote manifest: ${manifestPath}`);
console.log(`Asset: ${outAssetPath}`);
console.log(`Version: ${version}`);
console.log(`SHA256: ${manifest.assets[0].sha256}`);
