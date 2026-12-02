type Fields = Record<string, unknown>;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeFields(fields?: unknown): Record<string, unknown> {
  if (fields === undefined) return {};
  if (fields instanceof Error) {
    return { error: fields.message, stack: fields.stack };
  }
  if (isPlainObject(fields)) return fields;
  return { detail: fields };
}

function log(level: "info" | "warn" | "error", msg: string, fields?: unknown) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg,
    ...normalizeFields(fields),
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else console.log(line);
}

export const logger = {
  info: (msg: string, fields?: unknown) => log("info", msg, fields),
  warn: (msg: string, fields?: unknown) => log("warn", msg, fields),
  error: (msg: string, fields?: unknown) => log("error", msg, fields),
};
