import { z } from "zod";

export const VcirCfgNodeSchema = z.object({
  id: z.string(),
  kind: z.enum(["start", "step", "choice", "merge", "end", "fallback"]),
});

export const VcirCfgEdgeSchema = z.object({
  from: z.string(),
  to: z.string(),
  when: z.string().optional(),
  effect: z.string().optional(),
});

export const VcirSlotSchema = z.object({
  id: z.string(),
  typeSig: z.string(),
  fillStrategy: z.string().optional(),
  allowImports: z.array(z.string()).optional(),
});

export const VcirModuleSchema = z.object({
  name: z.string(),
  interfaceName: z.string().optional(),
  imports: z.array(
    z.object({
      ref: z.string(),
      alias: z.string().optional(),
      moduleSeal: z.string().optional(),
      vcirHash: z.string().optional(),
    }),
  ),
  exports: z.array(z.string()),
  cfg: z.object({
    nodes: z.array(VcirCfgNodeSchema),
    edges: z.array(VcirCfgEdgeSchema),
  }),
  steps: z.array(
    z.object({
      id: z.string(),
      effect: z.string(),
      ref: z.string(),
    }),
  ),
  pre: z.record(z.string(), z.string()).optional(),
  post: z.record(z.string(), z.string()).optional(),
  slots: z.array(VcirSlotSchema),
});

export const VcirSchema = z.object({
  schemaVersion: z.literal("vcir/0.1"),
  manifest: z
    .object({
      id: z.string(),
      version: z.string(),
    })
    .optional(),
  target: z
    .object({
      lang: z.string(),
      backend: z.string().optional(),
    })
    .optional(),
  capabilities: z.array(z.string()),
  deny: z.array(z.string()),
  goals: z.array(z.object({ id: z.string(), predicate: z.string() })),
  invariants: z.array(z.object({ id: z.string(), predicate: z.string() })),
  modules: z.array(VcirModuleSchema),
  composedFrom: z
    .array(
      z.object({
        islPath: z.string(),
        alias: z.string(),
        seal: z.string(),
        vcirHash: z.string(),
        interfaceName: z.string().optional(),
      }),
    )
    .optional(),
});

export type Vcir = z.infer<typeof VcirSchema>;

export function validateVcir(v: unknown): Vcir {
  return VcirSchema.parse(v);
}