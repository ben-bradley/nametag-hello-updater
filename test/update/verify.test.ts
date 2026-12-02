import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sha256File, verifySha256 } from "../../src/update/verify.js";

describe("verifySha256", () => {
  let tempDir: string;
  let filePath: string;
  const content = Buffer.from("hello world");
  // sha256("hello world")
  const expectedHex = "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9";

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "nametag-verify-"));
    filePath = path.join(tempDir, "asset.bin");
    await fs.writeFile(filePath, content);
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("passes for matching content and hash", async () => {
    await expect(verifySha256(filePath, expectedHex)).resolves.toBeUndefined();
  });

  it("accepts uppercase and surrounding whitespace in expected hex", async () => {
    await expect(verifySha256(filePath, `  ${expectedHex.toUpperCase()}  `)).resolves.toBeUndefined();
  });

  it("throws on content mismatch", async () => {
    await fs.writeFile(filePath, Buffer.from("tampered content"));

    await expect(verifySha256(filePath, expectedHex)).rejects.toThrow("SHA-256 mismatch");
  });

  it("throws on invalid expected hex", async () => {
    await expect(verifySha256(filePath, "not-a-hash")).rejects.toThrow(
      "Invalid SHA-256 hex: expected 64 hex characters",
    );
    await expect(verifySha256(filePath, "abc123")).rejects.toThrow("Invalid SHA-256 hex");
  });

  it("surfaces a readable error for missing files", async () => {
    const missing = path.join(tempDir, "missing.bin");
    await expect(verifySha256(missing, expectedHex)).rejects.toMatchObject({ code: "ENOENT" });
  });
});

describe("sha256File", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "nametag-sha256-"));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("returns the SHA-256 digest buffer for file contents", async () => {
    const filePath = path.join(tempDir, "asset.bin");
    await fs.writeFile(filePath, Buffer.from("hello world"));
    const digest = await sha256File(filePath);
    expect(digest.toString("hex")).toBe(
      "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9",
    );
  });
});
