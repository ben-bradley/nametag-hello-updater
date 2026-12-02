import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function readArg(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

function readArgs(name: string): string[] {
  const values: string[] = [];
  for (let i = 0; i < process.argv.length; i++) {
    if (process.argv[i] === name && process.argv[i + 1]) values.push(process.argv[i + 1]);
  }
  return values;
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

type AssetEntry = { file: string; os: "win32" | "darwin" | "linux"; arch: "x64" | "arm64" };

function parseAsset(spec: string): AssetEntry {
  // Format: <file>:<os>:<arch>
  const parts = spec.split(":");
  if (parts.length < 3) {
    throw new Error(`Invalid --asset spec "${spec}". Expected <file>:<os>:<arch>`);
  }
  const arch = parts.pop() as AssetEntry["arch"];
  const os = parts.pop() as AssetEntry["os"];
  const file = parts.join(":"); // allow Windows drive letters like C:\...
  if (!["win32", "darwin", "linux"].includes(os)) throw new Error(`Invalid os in --asset: ${os}`);
  if (!["x64", "arm64"].includes(arch)) throw new Error(`Invalid arch in --asset: ${arch}`);
  return { file, os, arch };
}

const version = requireArg("--version");
const outDir = path.resolve(process.cwd(), readArg("--out") ?? "dist-release");
const baseUrl = (readArg("--base-url") ?? "").replace(/\/$/, "");
const channel = readArg("--channel") ?? "stable";
const notes = readArg("--notes") ?? `Release ${version}`;
const keyId = readArg("--key-id") ?? "dev-2026-12";
const privateKeyArg = readArg("--private-key") ?? "fixtures/dev-manifest-private-key.pem";
const privateKeyPath = path.resolve(process.cwd(), privateKeyArg);
const assetSpecs = readArgs("--asset");

if (assetSpecs.length === 0) throw new Error("At least one --asset <file>:<os>:<arch> is required");
if (!baseUrl) throw new Error("Missing required argument --base-url");

fs.mkdirSync(outDir, { recursive: true });

const assets = assetSpecs.map(parseAsset).map(({ file, os, arch }) => {
  const assetPath = path.resolve(process.cwd(), file);
  if (!fs.existsSync(assetPath)) throw new Error(`Asset not found: ${assetPath}`);
  const assetName = path.basename(assetPath);
  const outAssetPath = path.resolve(outDir, assetName);
  if (assetPath !== outAssetPath) fs.copyFileSync(assetPath, outAssetPath);
  const stat = fs.statSync(outAssetPath);
  return {
    os,
    arch,
    url: `${baseUrl}/${encodeURIComponent(assetName)}`,
    sha256: sha256File(outAssetPath),
    size: stat.size,
  };
});

const manifest = {
  schemaVersion: 1,
  keyId,
  version,
  channel,
  releasedAt: new Date().toISOString(),
  notes,
  assets,
};

const manifestPath = path.join(outDir, "manifest.json");
const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2) + "\n", "utf8");
fs.writeFileSync(manifestPath, manifestBytes);

if (!fs.existsSync(privateKeyPath)) {
  throw new Error(`Private key not found: ${privateKeyPath}. Provide --private-key`);
}

const privateKeyPem = fs.readFileSync(privateKeyPath, "utf8");
const signature = crypto.sign(null, manifestBytes, crypto.createPrivateKey(privateKeyPem));
fs.writeFileSync(path.join(outDir, "manifest.json.sig"), signature.toString("base64") + "\n", "utf8");

console.log(`Wrote manifest: ${manifestPath}`);
console.log(`Assets: ${assets.length}`);
for (const asset of assets) console.log(` - ${asset.os}/${asset.arch}: ${asset.url}`);
