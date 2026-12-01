import { z } from "zod";

export const PredicateMiniLangSchema = z.string();

export const IslManifestSchema = z.object({
  id: z.string(),
  version: z.string(),
});

export const IslModuleSchema = z.object({
  name: z.string(),
  interfaceName: z.string().optional(),
  imports: z.array(
    z.object({
      ref: z.string(),
      alias: z.string().optional(),
      moduleSeal: z.string().optional(),
    }),
  ),
  exports: z.array(z.string()),
  nodes: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(["start", "step", "choice", "merge", "end", "fallback"]),
    }),
  ),
  edges: z.array(
    z.object({
      from: z.string(),
      to: z.string(),
      when: z.string().optional(),
    }),
  ),
  steps: z.array(
    z.object({
      id: z.string(),
      effect: z.string(),
      ref: z.string(),
    }),
  ),
  pre: z.record(z.string(), z.string()).optional(),
  post: z.record(z.string(), z.string()).optional(),
  slots: z.array(
    z.object({
      id: z.string(),
      typeSig: z.string(),
      fill: z.enum(["llm", "template", "ref"]).or(z.string()).optional(),
      allowImports: z.array(z.string()).optional(),
    }),
  ),
});

/** Parsed ISL document (AST) after command reference validation. */
export const IslDocumentSchema = z.object({
  manifest: IslManifestSchema.optional(),
  requireBundle: z.string().optional(),
  target: z
    .object({
      lang: z.string(),
      backend: z.string().optional(),
    })
    .optional(),
  verify: z.boolean().default(true),
  goals: z.array(z.object({ id: z.string(), predicate: z.string() })),
  invariants: z.array(z.object({ id: z.string(), predicate: z.string() })),
  fallbacks: z.array(z.object({ id: z.string(), action: z.string() })),
  capabilities: z.array(z.string()),
  deny: z.array(z.string()),
  shields: z.array(z.string()),
  modules: z.array(IslModuleSchema),
  contextNeeds: z.array(z.object({ refs: z.array(z.string()) })),
  assertCtx: z.array(z.string()),
  emit: z.enum(["vcir", "skeleton", "sbp"]).optional(),
  seal: z.boolean().optional(),
  moduleImports: z
    .array(
      z.object({
        path: z.string(),
        seal: z.string(),
        alias: z.string().optional(),
        expectedInterface: z.string().optional(),
      }),
    )
    .default([]),
  interfaceBinds: z
    .array(
      z.object({
        importAlias: z.string(),
        interfaceName: z.string(),
        effects: z.array(z.string()).default([]),
        exports: z.array(z.string()).default([]),
      }),
    )
    .default([]),
});

export type IslDocument = z.infer<typeof IslDocumentSchema>;

export function validateIslDocument(doc: unknown): IslDocument {
  return IslDocumentSchema.parse(doc);
}