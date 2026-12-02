export async function verifySha256(_file: string, _expectedHex: string): Promise<void> {
  // TODO: stream file through crypto.createHash("sha256") and constant-time compare.
  throw new Error("Not implemented");
}
