import type { ContextBundle } from "../schemas/bundle.js";
import type { IslDocument } from "../schemas/isl.js";
import { resolveRefInBundle } from "../verify/verifier.js";
import { collectBundleRefs, contextPlanRefs } from "./plan.js";
import { ingestContextPlan, type IngestResult } from "./ingest.js";

export interface ClosureOptions {
  rootDir: string;
  bundle: ContextBundle;
  maxRounds: number;
}

export interface ClosureResult {
  closed: boolean;
  rounds: number;
  remainingNeeds: string[];
  bundle: ContextBundle;
  bundleHash?: string;
  lastIngest?: Pick<IngestResult, "ingested" | "skipped" | "warnings">;
}

function unresolvedContextNeeds(document: IslDocument, bundle: ContextBundle): string[] {
  return contextPlanRefs(document).filter((ref) => !resolveRefInBundle(ref, bundle));
}

function unresolvedBundleRefs(document: IslDocument, bundle: ContextBundle): string[] {
  return collectBundleRefs(document).filter((ref) => !resolveRefInBundle(ref, bundle));
}

/**
 * Loop plan → ingest for `CONTEXT need` until no new file slices land or `maxRounds`.
 * `closed` when every bundle ref used in the ISL resolves in the bundle.
 */
export function runContextClosure(
  document: IslDocument,
  options: ClosureOptions,
): ClosureResult {
  let bundle = structuredClone(options.bundle);
  let rounds = 0;
  let lastIngest: ClosureResult["lastIngest"];

  while (rounds < options.maxRounds) {
    rounds++;
    const ingestResult = ingestContextPlan(document, { bundle, rootDir: options.rootDir });
    bundle = ingestResult.bundle;
    lastIngest = {
      ingested: ingestResult.ingested,
      skipped: ingestResult.skipped,
      warnings: ingestResult.warnings,
    };

    const remaining = unresolvedBundleRefs(document, bundle);
    if (remaining.length === 0) {
      return {
        closed: true,
        rounds,
        remainingNeeds: [],
        bundle,
        bundleHash: bundle.hash,
        lastIngest,
      };
    }

    if (ingestResult.ingested.length === 0) {
      const needGaps = unresolvedContextNeeds(document, bundle);
      return {
        closed: false,
        rounds,
        remainingNeeds: [...new Set([...needGaps, ...remaining])],
        bundle,
        bundleHash: bundle.hash,
        lastIngest,
      };
    }
  }

  const remaining = unresolvedBundleRefs(document, bundle);
  return {
    closed: remaining.length === 0,
    rounds,
    remainingNeeds: remaining,
    bundle,
    bundleHash: bundle.hash,
    lastIngest,
  };
}