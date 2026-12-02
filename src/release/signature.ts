import { createPublicKey, verify } from "node:crypto";

export function verifyManifestSignature(
  manifestBytes: Uint8Array,
  signatureBase64: string,
  publicKeyPem: string,
): void {
  const normalizedSignature = signatureBase64.trim();
  if (!normalizedSignature) {
    throw new Error("Invalid manifest signature: empty");
  }

  const signature = Buffer.from(normalizedSignature, "base64");
  if (signature.length !== 64) {
    throw new Error(`Invalid manifest signature: expected 64 bytes, got ${signature.length}`);
  }

  const key = createPublicKey(publicKeyPem);
  const ok = verify(null, manifestBytes, key, signature);
  if (!ok) {
    throw new Error("Manifest signature verification failed");
  }
}
