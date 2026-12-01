import { readFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import type { ContextBundle } from "../schemas/bundle.js";
import type { IslDocument } from "../schemas/isl.js";
import { parseAndValidateIsl } from "../parser/index.js";
import { islToVcir } from "../compile/isl-to-vcir.js";
import { verifyVcir } from "../verify/verifier.js";
import { buildSbpSeal } from "../seal/build.js";
import type { SealedModuleImport } from "./types.js";

export interface ResolveImportsResult {
  imports: SealedModuleImport[];
  issues: { code: string; message: string }[];
}

function defaultAlias(islPath: string): string {
  const base = basename(islPath).replace(/\.isl$/i, "");
  return base.replace(/[^a-zA-Z0-9_]/g, "_");
}

export function resolveSealedImports(
  composeIslPath: string,
  document: IslDocument,
  bundle?: ContextBundle,
): ResolveImportsResult {
  const issues: { code: string; message: string }[] = [];
  const imports: SealedModuleImport[] = [];
  const composeDir = dirname(resolve(composeIslPath));

  for (const imp of document.moduleImports) {
    const fullPath = resolve(composeDir, imp.path);
    let source: string;
    try {
      source = readFileSync(fullPath, "utf8");
    } catch {
    issues.push({
      code: "compose.import_missing",
      message: `IMPORT_MODULE ${imp.path} not found at ${fullPath}`,
    });
    continue;
  }

    const { document: subDoc, errors } = parseAndValidateIsl(source);
    if (errors.length > 0) {
      for (const e of errors) {
        issues.push({ code: "compose.import_parse", message: `${imp.path}: ${e}` });
      }
      continue;
    }

    const subVcir = islToVcir(subDoc);
    const subVerify = verifyVcir(subVcir, subDoc, bundle);
    if (!subVerify.ok) {
      for (const v of subVerify.issues) {
        issues.push({
          code: v.code,
          message: `${imp.path}: ${v.message}`,
        });
      }
      continue;
    }

    const seal = buildSbpSeal(imp.path, source, subVcir, bundle);
    const expectedSeal = imp.seal.startsWith("seal@") ? imp.seal.slice("seal@".length) : imp.seal;
    if (seal.seal !== expectedSeal) {
      issues.push({
        code: "compose.seal_mismatch",
        message: `IMPORT_MODULE ${imp.path}: expected seal ${expectedSeal}, got ${seal.seal}`,
      });
      continue;
    }

    if (imp.expectedInterface) {
      const interfaces = subDoc.modules
        .map((m) => m.interfaceName)
        .filter((n): n is string => Boolean(n));
      if (!interfaces.includes(imp.expectedInterface)) {
        issues.push({
          code: "compose.interface_mismatch",
          message: `${imp.path}: expected INTERFACE ${imp.expectedInterface}, found ${interfaces.join(", ") || "(none)"}`,
        });
        continue;
      }
    }

    const alias = imp.alias ?? defaultAlias(imp.path);
    imports.push({
      islPath: imp.path,
      alias,
      seal,
      vcir: subVcir,
      source,
      expectedInterface: imp.expectedInterface,
    });
  }

  return { imports, issues };
}