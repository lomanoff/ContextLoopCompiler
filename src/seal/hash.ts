import { createHash } from "node:crypto";

export function sha256Tagged(data: string | Buffer): string {
  const hex = createHash("sha256").update(data).digest("hex");
  return `sha256:${hex}`;
}

/** JSON with sorted object keys (arrays keep order) for stable content hashes. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(",")}}`;
}