import type { Vcir } from "../schemas/vcir.js";
import type { IslDocument } from "../schemas/isl.js";
import type { SealedModuleImport } from "./types.js";
import { validateVcir } from "../schemas/vcir.js";

type VcirModule = Vcir["modules"][number];

function qualifyModuleName(alias: string, moduleName: string): string {
  return `${alias}.${moduleName}`;
}

function qualifyModule(mod: VcirModule, alias: string): VcirModule {
  const prefix = `${alias}.`;
  const renameId = (id: string) => `${prefix}${id}`;
  return {
    ...mod,
    name: qualifyModuleName(alias, mod.name),
    imports: mod.imports.map((i) => ({ ...i })),
    exports: mod.exports.map((e) => `${prefix}${e}`),
    cfg: {
      nodes: mod.cfg.nodes.map((n) => ({ ...n, id: renameId(n.id) })),
      edges: mod.cfg.edges.map((e) => ({
        from: renameId(e.from),
        to: renameId(e.to),
        when: e.when,
        effect: e.effect,
      })),
    },
    steps: mod.steps.map((s) => ({
      id: renameId(s.id),
      effect: s.effect,
      ref: s.ref,
    })),
    pre: mod.pre
      ? Object.fromEntries(Object.entries(mod.pre).map(([k, v]) => [renameId(k), v]))
      : undefined,
    post: mod.post
      ? Object.fromEntries(Object.entries(mod.post).map(([k, v]) => [renameId(k), v]))
      : undefined,
    slots: mod.slots.map((s) => ({
      ...s,
      id: `${prefix}${s.id}`,
    })),
  };
}

export function mergeComposedVcir(
  rootDoc: IslDocument,
  rootVcir: Vcir,
  sealedImports: SealedModuleImport[],
): Vcir {
  const importedModules: VcirModule[] = [];
  for (const imp of sealedImports) {
    for (const mod of imp.vcir.modules) {
      importedModules.push(qualifyModule(mod, imp.alias));
    }
  }

  const merged: Vcir = {
    ...rootVcir,
    capabilities: unionCapabilities(rootVcir, sealedImports),
    composedFrom: [
      ...sealedImports.map((imp) => ({
        islPath: imp.islPath,
        alias: imp.alias,
        seal: imp.seal.seal,
        vcirHash: imp.seal.vcirHash,
        interfaceName: imp.vcir.modules.find((m) => m.interfaceName)?.interfaceName,
      })),
    ],
    modules: [...importedModules, ...rootVcir.modules],
  };

  return validateVcir(merged);
}

function unionCapabilities(rootVcir: Vcir, sealedImports: SealedModuleImport[]): string[] {
  const set = new Set(rootVcir.capabilities);
  for (const imp of sealedImports) {
    for (const c of imp.vcir.capabilities) set.add(c);
  }
  return [...set];
}