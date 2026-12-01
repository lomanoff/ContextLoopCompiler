import type { IslDocument } from "../schemas/isl.js";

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