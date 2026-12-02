export interface TrustedManifestKey {
  id: string;
  algorithm: "ed25519";
  publicKeyPem: string;
}

/**
 * Embedded trust roots for manifest signature verification.
 * Public keys only; private keys must never be committed.
 */
export const TRUSTED_MANIFEST_KEYS: readonly TrustedManifestKey[] = [
  {
    id: "dev-2026-12",
    algorithm: "ed25519",
    publicKeyPem: `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAp6rNPl0SWlaBMs9IedTxP+/sAP44cBF3PmCYx2LnCdU=
-----END PUBLIC KEY-----
`,
  },
  {
    id: "release-1",
    algorithm: "ed25519",
    publicKeyPem: `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAe34f1OBhETd3Wf1gCk21jCM3xr2tqlk1/uduscjZdCY=
-----END PUBLIC KEY-----
`,
  },
] as const;

// Optional dev/test override. Production builds should rely on embedded keys.
export const MANIFEST_PUBLIC_KEY_ENV = "NAMETAG_MANIFEST_PUBLIC_KEY_PEM";

export function getTrustedManifestPublicKeyPem(keyId?: string): string {
  const override = process.env[MANIFEST_PUBLIC_KEY_ENV];
  if (override && override.trim().length > 0) return override.trim();

  if (keyId) {
    const key = TRUSTED_MANIFEST_KEYS.find((candidate) => candidate.id === keyId);
    if (!key) throw new Error(`Unknown manifest signing key id: ${keyId}`);
    return key.publicKeyPem;
  }

  const key = TRUSTED_MANIFEST_KEYS[0];
  if (!key) throw new Error("No trusted manifest signing keys configured");
  return key.publicKeyPem;
}
