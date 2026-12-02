import { z } from "zod";

export const RefinementLevelSchema = z.enum([
  "L0_nl",
  "L1_cases",
  "L2_sketch",
  "L3_isl",
]);

export type RefinementLevel = z.infer<typeof RefinementLevelSchema>;

export const LedgerEntryContentSchema = z.union([
  z.string(),
  z.record(z.string(), z.unknown()),
]);

export const LedgerEntrySchema = z.object({
  id: z.string().min(1),
  level: RefinementLevelSchema,
  content: LedgerEntryContentSchema,
  parentId: z.string().nullable(),
  hash: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  createdAt: z.string().datetime().optional(),
});

export type LedgerEntry = z.infer<typeof LedgerEntrySchema>;

export const RefinementLedgerSchema = z.object({
  version: z.literal("refinement-ledger/0.1"),
  anchor: z
    .object({
      islPath: z.string().optional(),
      entryId: z.string(),
    })
    .optional(),
  chainHash: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  entries: z.array(LedgerEntrySchema).min(1),
});

export type RefinementLedger = z.infer<typeof RefinementLedgerSchema>;

export function parseRefinementLedger(raw: unknown): RefinementLedger {
  return RefinementLedgerSchema.parse(raw);
}