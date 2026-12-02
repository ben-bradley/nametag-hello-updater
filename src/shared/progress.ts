export interface ProgressBarOptions {
  width?: number;
  label?: string;
}

export function renderDownloadProgress(
  bytesWritten: number,
  expectedSize: number | undefined,
  options: ProgressBarOptions = {},
): void {
  const width = options.width ?? 24;
  const label = options.label ?? "Downloading";

  if (!process.stdout.isTTY) {
    if (!expectedSize || expectedSize <= 0) return;
    const ratio = Math.min(bytesWritten / expectedSize, 1);
    if (bytesWritten >= expectedSize) {
      console.log(`${label}: 100% ${formatBytes(bytesWritten)}/${formatBytes(expectedSize)}`);
    }
    return;
  }

  if (!expectedSize || expectedSize <= 0) {
    process.stdout.write(`\r${label}: ${formatBytes(bytesWritten)}   `);
    return;
  }

  const ratio = Math.min(bytesWritten / expectedSize, 1);
  const filled = Math.round(ratio * width);
  const bar = `${"=".repeat(filled)}${" ".repeat(width - filled)}`;
  const percent = `${Math.floor(ratio * 100)}`.padStart(3, " ");
  process.stdout.write(
    `\r${label}: [${bar}] ${percent}% ${formatBytes(bytesWritten)}/${formatBytes(expectedSize)}`,
  );

  if (bytesWritten >= expectedSize) process.stdout.write("\n");
}

function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value >= 10 || unit === 0 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[unit]}`;
}
