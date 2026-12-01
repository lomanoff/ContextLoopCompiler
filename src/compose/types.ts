import type { Vcir } from "../schemas/vcir.js";
import type { SbpSeal } from "../seal/build.js";

export interface SealedModuleImport {
  /** Relative or absolute path from compose file */
  islPath: string;
  alias: string;
  seal: SbpSeal;
  vcir: Vcir;
  source: string;
  expectedInterface?: string;
}

export interface ModuleInterfaceExport {
  symbol: string;
  effect?: string;
  typeSig?: string;
}

export interface ModuleInterfaceSummary {
  moduleName: string;
  interfaceName: string;
  exports: ModuleInterfaceExport[];
  effects: string[];
}