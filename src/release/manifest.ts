import { z } from "zod";

export const ReleaseAssetSchema = z.object({
  os: z.enum(["win32", "darwin", "linux"]),
  arch: z.enum(["x64", "arm64"]),
  url: z.string().url(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i),
  size: z.number().int().positive(),
});

export const ManifestSchema = z.object({
  schemaVersion: z.literal(1),
  keyId: z.string().min(1).optional(),
  version: z.string().min(1),
  channel: z.string().default("stable"),
  releasedAt: z.string().datetime(),
  notes: z.string().optional(),
  minimumCurrentVersion: z.string().optional(),
  assets: z.array(ReleaseAssetSchema).min(1),
});

export type ReleaseAsset = z.infer<typeof ReleaseAssetSchema>;
export type Manifest = z.infer<typeof ManifestSchema>;

export function parseManifest(input: unknown): Manifest {
  return ManifestSchema.parse(input);
}
