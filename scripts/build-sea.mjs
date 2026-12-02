import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import { inject } from "postject";

process.on("uncaughtException", (err) => {
  console.error(err);
  process.exit(1);
});
process.on("unhandledRejection", (err) => {
  console.error(err);
  process.exit(1);
});

function arg(name, fallback) {
  const idx = process.argv.indexOf(name);
  return idx >= 0 ? process.argv[idx + 1] : fallback;
}

const outName = arg("--out", process.platform === "win32" ? "nametag.exe" : "nametag");
const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const distDir = path.join(root, "dist", "sea");
const bundlePath = path.join(distDir, "main.cjs");
const blobPath = path.join(distDir, "sea-prep.blob");
const configPath = path.join(distDir, "sea-config.json");
const outPath = path.resolve(root, outName);

fs.mkdirSync(distDir, { recursive: true });

await build({
  entryPoints: [path.join(root, "src", "main.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: bundlePath,
  target: "node22",
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  logLevel: "warning",
});

fs.writeFileSync(
  configPath,
  JSON.stringify({ main: bundlePath, output: blobPath, disableExperimentalSEAWarning: true }, null, 2),
);

run(process.execPath, ["--experimental-sea-config", configPath]);

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.copyFileSync(process.execPath, outPath);
if (process.platform !== "win32") fs.chmodSync(outPath, 0o755);

if (process.platform === "darwin") {
  try {
    run("codesign", ["--remove-signature", outPath]);
  } catch {
    // best effort; binary may not be signed in all environments
  }
}

await inject(outPath, "NODE_SEA_BLOB", fs.readFileSync(blobPath), {
  sentinelFuse: "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2",
  ...(process.platform === "darwin" ? { machoSegmentName: "NODE_SEA" } : {}),
});

if (process.platform === "darwin") {
  try {
    run("codesign", ["--sign", "-", outPath]);
  } catch {
    // best effort for local dev
  }
}

console.log(`Built SEA binary: ${outPath}`);

function run(cmd, args) {
  console.log(`> ${cmd} ${args.join(" ")}`);
  execFileSync(cmd, args, { stdio: "inherit" });
}
