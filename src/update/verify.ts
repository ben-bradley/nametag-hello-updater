import { createHash, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";

export async function verifySha256(file: string, expectedHex: string): Promise<void> {
  const expected = normalizeSha256Hex(expectedHex);
  const actual = await sha256File(file);

  if (!timingSafeEqual(actual, expected)) {
    throw new Error(
      `SHA-256 mismatch for ${file}: expected ${expected.toString("hex")}, got ${actual.toString("hex")}`,
    );
  }
}

export async function sha256File(file: string): Promise<Buffer> {
  const hash = createHash("sha256");

  for await (const chunk of createReadStream(file)) {
    hash.update(chunk as Uint8Array);
  }

  return hash.digest();
}

function normalizeSha256Hex(hex: string): Buffer {
  const normalized = hex.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalized)) {
    throw new Error("Invalid SHA-256 hex: expected 64 hex characters");
  }
  return Buffer.from(normalized, "hex");
}
