import type { RefinementLedger } from "../schemas/ledger.js";
import {
  effectsFromIslSource,
  effectsFromLedgerContent,
  setDiff,
} from "./extract.js";

export interface NarrowIssue {
  entryId: string;
  level: string;
  message: string;
  widenedEffects: string[];
}

export interface NarrowResult {
  ok: boolean;
  anchorEntryId: string;
  anchorEffects: string[];
  issues: NarrowIssue[];
}

function resolveAnchorEffects(
  ledger: RefinementLedger,
): { anchorId: string; effects: Set<string> } | { error: string } {
  const anchorId = ledger.anchor?.entryId;
  const anchorEntry = anchorId
    ? ledger.entries.find((e) => e.id === anchorId)
    : ledger.entries.find((e) => e.level === "L3_isl");
  if (!anchorEntry) {
    return { error: "narrow: no L3_isl anchor entry (set anchor.entryId or add L3)" };
  }
  if (anchorEntry.level !== "L3_isl") {
    return { error: `narrow: anchor ${anchorEntry.id} is not L3_isl` };
  }
  const content =
    typeof anchorEntry.content === "string"
      ? anchorEntry.content
      : JSON.stringify(anchorEntry.content);
  const effects = effectsFromIslSource(content);
  return { anchorId: anchorEntry.id, effects };
}

export function validateMonotonicNarrowing(ledger: RefinementLedger): NarrowResult {
  const resolved = resolveAnchorEffects(ledger);
  if ("error" in resolved) {
    return {
      ok: false,
      anchorEntryId: ledger.anchor?.entryId ?? "",
      anchorEffects: [],
      issues: [{ entryId: "", level: "", message: resolved.error, widenedEffects: [] }],
    };
  }
  const { anchorId, effects: anchorEffects } = resolved;
  const issues: NarrowIssue[] = [];

  for (const entry of ledger.entries) {
    if (entry.id === anchorId) continue;
    const entryEffects = effectsFromLedgerContent(entry.content);
    const widened = setDiff(entryEffects, anchorEffects);
    if (widened.length > 0) {
      issues.push({
        entryId: entry.id,
        level: entry.level,
        message: `entry widens capabilities/effects vs L3 anchor (${widened.join(", ")})`,
        widenedEffects: widened,
      });
    }
  }

  return {
    ok: issues.length === 0,
    anchorEntryId: anchorId,
    anchorEffects: [...anchorEffects].sort(),
    issues,
  };
}