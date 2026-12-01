import { readFileSync } from "node:fs";
import type { ContextBundle } from "../schemas/bundle.js";
import { islToVcir } from "../compile/isl-to-vcir.js";
import { parseAndValidateIsl } from "../parser/index.js";
import { mergeComposedVcir } from "./merge.js";
import { resolveSealedImports } from "./resolve.js";
import { checkImportBoundaries } from "./boundary.js";
import { verifyComposedVcir } from "../verify/verifier.js";
import type { Vcir } from "../schemas/vcir.js";
import type { VerifyIssue, VerifyResult } from "../verify/verifier.js";

export interface ComposeResult {
  ok: boolean;
  vcir?: Vcir;
  issues: VerifyIssue[];
}

export function composeIslToVcir(
  composeIslPath: string,
  bundle?: ContextBundle,
): ComposeResult {
  const source = readFileSync(composeIslPath, "utf8");
  const { document, errors } = parseAndValidateIsl(source);
  const issues: VerifyIssue[] = errors.map((e) => ({
    code: "parse",
    message: e,
  }));
  if (issues.length > 0) return { ok: false, issues };

  const rootVcir = islToVcir(document);
  const { imports, issues: resolveIssues } = resolveSealedImports(composeIslPath, document, bundle);
  for (const i of resolveIssues) {
    issues.push({ code: i.code, message: i.message });
  }
  if (issues.length > 0) return { ok: false, issues };

  const boundaryIssues = checkImportBoundaries(
    mergeComposedVcir(document, rootVcir, imports),
    document,
    imports,
  );
  for (const i of boundaryIssues) {
    issues.push({ code: i.code, message: i.message });
  }
  if (issues.length > 0) return { ok: false, issues };

  const merged = mergeComposedVcir(document, rootVcir, imports);
  const verify = verifyComposedVcir(merged, document, bundle, imports);
  issues.push(...verify.issues);

  return {
    ok: issues.length === 0,
    vcir: merged,
    issues,
  };
}

export { resolveSealedImports } from "./resolve.js";
export { mergeComposedVcir } from "./merge.js";
export { checkImportBoundaries } from "./boundary.js";
export type { SealedModuleImport } from "./types.js";