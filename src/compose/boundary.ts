import type { Vcir } from "../schemas/vcir.js";
import type { IslDocument } from "../schemas/isl.js";
import type { SealedModuleImport, ModuleInterfaceSummary } from "./types.js";

export interface BoundaryIssue {
  code: string;
  message: string;
}

function summarizeModule(mod: Vcir["modules"][0]): ModuleInterfaceSummary | null {
  if (!mod.interfaceName) return null;
  const exports: ModuleInterfaceSummary["exports"] = [];
  for (const sym of mod.exports) {
    const short = sym.includes(".") ? sym.split(".").pop()! : sym;
    const step = mod.steps.find((s) => s.id.endsWith(`.${short}`) || s.id === short);
    const slot = mod.slots.find((s) => s.id.endsWith(`.${short}`) || s.id === short);
    exports.push({
      symbol: sym,
      effect: step?.effect,
      typeSig: slot?.typeSig,
    });
  }
  const effects = [...new Set(mod.steps.map((s) => s.effect))];
  return {
    moduleName: mod.name,
    interfaceName: mod.interfaceName,
    exports,
    effects,
  };
}

function effectAllowed(effect: string, capabilities: string[], deny: string[]): boolean {
  if (deny.includes(effect)) return false;
  if (effect === "pure") return capabilities.includes("pure");
  if (capabilities.includes(effect)) return true;
  const domain = effect.split(":")[0];
  return capabilities.some((c) => c === effect || c.startsWith(`${domain}:`));
}

export function checkImportBoundaries(
  merged: Vcir,
  rootDoc: IslDocument,
  sealedImports: SealedModuleImport[],
): BoundaryIssue[] {
  const issues: BoundaryIssue[] = [];
  const caps = merged.capabilities;
  const deny = merged.deny;

  const summaries: ModuleInterfaceSummary[] = [];
  for (const imp of sealedImports) {
    for (const mod of imp.vcir.modules) {
      const summary = summarizeModule(mod);
      if (!summary) {
        issues.push({
          code: "compose.boundary.interface",
          message: `sealed import ${imp.islPath} module ${mod.name} missing INTERFACE`,
        });
        continue;
      }
      if (imp.expectedInterface && summary.interfaceName !== imp.expectedInterface) {
        issues.push({
          code: "compose.boundary.interface",
          message: `import ${imp.alias}: INTERFACE ${summary.interfaceName} != expected ${imp.expectedInterface}`,
        });
      }
      for (const effect of summary.effects) {
        if (!effectAllowed(effect, caps, deny)) {
          issues.push({
            code: "compose.boundary.effect",
            message: `import ${imp.alias} effect ${effect} not allowed by composed CAPABILITY/DENY`,
          });
        }
      }
      summaries.push(summary);
    }
  }

  const exportNames = new Set<string>();
  for (const s of summaries) {
    for (const ex of s.exports) {
      const key = `${s.interfaceName}:${ex.symbol}`;
      if (exportNames.has(key)) {
        issues.push({
          code: "compose.boundary.duplicate_export",
          message: `duplicate interface export ${key} across sealed imports`,
        });
      }
      exportNames.add(key);
    }
  }

  for (const bind of rootDoc.interfaceBinds) {
    const imp = sealedImports.find((i) => i.alias === bind.importAlias);
    if (!imp) {
      issues.push({
        code: "compose.boundary.bind",
        message: `INTERFACE_BIND unknown import alias ${bind.importAlias}`,
      });
      continue;
    }
    const mod = imp.vcir.modules.find((m) => m.interfaceName === bind.interfaceName);
    if (!mod) {
      issues.push({
        code: "compose.boundary.bind",
        message: `INTERFACE_BIND ${bind.importAlias}.${bind.interfaceName} not found in sealed VCIR`,
      });
      continue;
    }
    const summary = summarizeModule(mod);
    if (!summary) continue;
    for (const expected of bind.effects) {
      if (!summary.effects.includes(expected)) {
        issues.push({
          code: "compose.boundary.effect",
          message: `INTERFACE_BIND ${bind.importAlias}.${bind.interfaceName}: missing effect ${expected} (has ${summary.effects.join(", ")})`,
        });
      }
    }
    for (const expectedExport of bind.exports) {
      const has = summary.exports.some((e) => {
        const short = e.symbol.includes(".") ? e.symbol.split(".").pop() : e.symbol;
        return short === expectedExport || e.symbol === expectedExport;
      });
      if (!has) {
        issues.push({
          code: "compose.boundary.export",
          message: `INTERFACE_BIND ${bind.importAlias}.${bind.interfaceName}: export ${expectedExport} missing`,
        });
      }
    }
  }

  return issues;
}