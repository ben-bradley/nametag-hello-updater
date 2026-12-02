import { describe, expect, it } from "@jest/globals";
import { generateKeyPairSync, sign } from "node:crypto";
import { verifyManifestSignature } from "../../src/release/signature.js";

describe("verifyManifestSignature", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const publicKeyPem = publicKey.export({ type: "spki", format: "pem" }).toString();
  const manifestBytes = Buffer.from(JSON.stringify({ schemaVersion: 1, version: "1.2.3" }) + "\n", "utf8");
  const signature = sign(null, manifestBytes, privateKey).toString("base64");

  it("accepts a valid signature", () => {
    expect(() => verifyManifestSignature(manifestBytes, signature, publicKeyPem)).not.toThrow();
  });

  it("rejects a tampered manifest", () => {
    const tampered = Buffer.from(JSON.stringify({ schemaVersion: 1, version: "9.9.9" }) + "\n", "utf8");
    expect(() => verifyManifestSignature(tampered, signature, publicKeyPem)).toThrow(
      "Manifest signature verification failed",
    );
  });

  it("rejects a signature from a different key", () => {
    const other = generateKeyPairSync("ed25519");
    const otherSig = sign(null, manifestBytes, other.privateKey).toString("base64");
    expect(() => verifyManifestSignature(manifestBytes, otherSig, publicKeyPem)).toThrow(
      "Manifest signature verification failed",
    );
  });

  it("rejects empty or malformed signatures", () => {
    expect(() => verifyManifestSignature(manifestBytes, "", publicKeyPem)).toThrow(
      "Invalid manifest signature: empty",
    );
    expect(() => verifyManifestSignature(manifestBytes, "not-base64-signature", publicKeyPem)).toThrow(
      "Invalid manifest signature: expected 64 bytes",
    );
  });
});
