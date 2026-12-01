export { fillTypeScriptModules, fillSlotStubsInSource, resolveSlotBody } from "./typescript.js";
export type { FillTsOptions } from "./typescript.js";
export { placeholderCallArgs, placeholderSlotBody } from "./placeholder.js";
export {
  createLlmSlotFiller,
  defaultLlmProviderFromEnv,
  parseLlmProviderId,
  DryRunLlmSlotFiller,
  OpenAiLlmSlotFiller,
} from "./llm-provider.js";
export type {
  LlmProviderId,
  LlmSlotFiller,
  LlmSlotFillContext,
  LlmSlotFillResult,
} from "./llm-provider.js";
export { ensureFillTsconfig, runTscOracle } from "./tsc-oracle.js";
export type { TscOracleResult } from "./tsc-oracle.js";