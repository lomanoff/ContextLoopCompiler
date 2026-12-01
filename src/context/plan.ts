import type { IslDocument } from "../schemas/isl.js";

function pushRef(seen: Set<string>, refs: string[], ref: string) {
  if (ref.startsWith("slot:") || ref.startsWith("module:")) return;
  if (seen.has(ref)) return;
  seen.add(ref);
  refs.push(ref);
}

/** Bundle-oriented refs declared in ISL (CONTEXT need, IMPORT, STEP, ALLOW_IMPORT, ASSERT_CTX has). */
export function collectBundleRefs(document: IslDocument): string[] {
  const seen = new Set<string>();
  const refs: string[] = [];
  for (const need of document.contextNeeds) {
    for (const ref of need.refs) pushRef(seen, refs, ref);
  }
  for (const mod of document.modules) {
    for (const imp of mod.imports) pushRef(seen, refs, imp.ref);
    for (const step of mod.steps) pushRef(seen, refs, step.ref);
    for (const slot of mod.slots) {
      for (const r of slot.allowImports ?? []) pushRef(seen, refs, r);
    }
  }
  for (const pred of document.assertCtx) {
    const m = pred.match(/has\(([^)]+)\)/);
    if (m?.[1]) pushRef(seen, refs, m[1]!.trim());
  }
  return refs;
}

/** Flatten all `CONTEXT need` refs in source order (deduped). */
export function contextPlanRefs(document: IslDocument): string[] {
  const seen = new Set<string>();
  const refs: string[] = [];
  for (const need of document.contextNeeds) {
    for (const ref of need.refs) {
      if (seen.has(ref)) continue;
      seen.add(ref);
      refs.push(ref);
    }
  }
  return refs;
}