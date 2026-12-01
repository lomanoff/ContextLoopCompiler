import { z } from "zod";

/** Context Bundle — frozen world snapshot for verification and slot fill.
 *  Closure loop: `version` + `symbols` required; optional `meta.ingest` tracks file slices; `hash` set after ingest. */
export const BundleSymbolSchema = z.object({
  kind: z.enum(["type", "fn", "module", "policy", "const"]),
  path: z.string().optional(),
  signature: z.string().optional(),
});

export const BundleIngestRecordSchema = z.object({
  ref: z.string(),
  contentHash: z.string(),
});

export const BundleMetaSchema = z.object({
  ingest: z.array(BundleIngestRecordSchema).optional(),
});

export const ContextBundleSchema = z.object({
  version: z.string().min(1),
  hash: z.string().optional(),
  symbols: z.record(z.string(), BundleSymbolSchema),
  types: z.record(z.string(), z.string()).optional(),
  policies: z.record(z.string(), z.unknown()).optional(),
  meta: BundleMetaSchema.optional(),
});

export type ContextBundle = z.infer<typeof ContextBundleSchema>;

export function parseBundle(json: unknown): ContextBundle {
  return ContextBundleSchema.parse(json);
}

/** Closure baseline: required fields for ingest + verification (hash may be filled after ingest). */
export function assertBundleClosureReady(bundle: ContextBundle): void {
  if (!bundle.version?.length) {
    throw new Error("bundle closure: missing version");
  }
  if (!bundle.symbols || typeof bundle.symbols !== "object") {
    throw new Error("bundle closure: missing symbols map");
  }
}