/** Bundle and emit paths aligned with README / package.json chains. */
const BUNDLE_BY_EXAMPLE: Record<string, string> = {
  "hello-module.isl": "examples/bundle.json",
  "order-cancel.isl": "examples/bundle-order.json",
  "context-closure.isl": "examples/closure-bundle.json",
  "context-ingest.isl": "examples/ingested-bundle.json",
};

const EMIT_OUT_BY_EXAMPLE: Record<string, string> = {
  "hello-module.isl": "examples/generated",
  "order-cancel.isl": "examples/generated-order",
};

export const LEDGER_HELLO_PATH = "examples/refinement/hello.ledger.json";

export function bundlePathForExample(exampleName: string): string | undefined {
  return BUNDLE_BY_EXAMPLE[exampleName];
}

export function emitOutDirForExample(exampleName: string): string {
  return EMIT_OUT_BY_EXAMPLE[exampleName] ?? "examples/generated";
}

export type ExampleMeta = {
  name: string;
  bundlePath?: string;
  emitOutDir: string;
  supportsLedger: boolean;
  supportsClosure: boolean;
};

export function exampleMeta(exampleName: string): ExampleMeta {
  return {
    name: exampleName,
    bundlePath: bundlePathForExample(exampleName),
    emitOutDir: emitOutDirForExample(exampleName),
    supportsLedger: exampleName === "hello-module.isl",
    supportsClosure: exampleName === "context-closure.isl",
  };
}